"""Public portfolio demo with isolated visitor databases and optional legacy private mode."""
import atexit
import hmac
import os
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from flask import jsonify, request, g

from app import create_app
from database import init_db
from demo import create_demo_database
from demo_sessions import DemoLimit, DemoSessions


def create_private_app(environment=None):
    """Initialize once per worker startup; never accept a database destination."""
    environment = os.environ if environment is None else environment
    username = environment.get("HOSTED_DEMO_USERNAME", "")
    password = environment.get("HOSTED_DEMO_PASSWORD", "")
    configured = bool(username.strip() and password.strip() and ":" not in username)
    seed = environment.get("HOSTED_DEMO_SEED", "false").lower()
    if seed not in ("true", "false"):
        raise ValueError("HOSTED_DEMO_SEED must be true or false.")

    directory = TemporaryDirectory(prefix="scarlettrack-hosted-")
    atexit.register(directory.cleanup)
    database = Path(directory.name) / "scarlettrack-demo.db"
    if seed == "true":
        create_demo_database(database)
    else:
        init_db(database)
    app = create_app({"DATABASE": str(database), "DEBUG": False, "HOSTED_DEMO": True})
    app.extensions["hosted_demo_directory"] = directory
    token = secrets.token_urlsafe(32)

    @app.before_request
    def protect_hosted_demo():
        if request.endpoint == "health":
            return None
        if not configured:
            return jsonify(error="Hosted demo credentials are not configured."), 503
        authentication = request.authorization
        if (authentication is None or authentication.type.lower() != "basic" or
                not hmac.compare_digest((authentication.username or "").encode(), username.encode()) or
                not hmac.compare_digest((authentication.password or "").encode(), password.encode())):
            return jsonify(error="Authentication required."), 401, {
                "WWW-Authenticate": 'Basic realm="ScarletTrack temporary demo", charset="UTF-8"'
            }
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            supplied = request.headers.get("X-CSRF-Token", "")
            if not hmac.compare_digest(supplied.encode(), token.encode()):
                return jsonify(error="Request protection failed. Reload the dashboard and try again."), 403
            # Token validation protects clients without Origin (e.g. curl). Browser
            # requests additionally reject cross-origin and opaque/null origins.
            origin = request.headers.get("Origin")
            try:
                same_origin = not origin or (urlsplit(origin).scheme in ("http", "https") and
                                             urlsplit(origin).netloc == request.host)
            except ValueError:
                same_origin = False
            if not same_origin or request.headers.get("Sec-Fetch-Site") == "cross-site":
                return jsonify(error="Cross-site requests are not allowed."), 403

    @app.context_processor
    def hosted_template_values():
        return {"hosted_csrf_token": token}

    @app.after_request
    def private_demo_responses(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    return app


def bounded_integer(environment, name, default, minimum, maximum):
    value = int(environment.get(name, default))
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}.")
    return value


def create_public_app(environment):
    directory = TemporaryDirectory(prefix="scarlettrack-public-")
    atexit.register(directory.cleanup)
    store = DemoSessions(directory.name,
        idle_seconds=bounded_integer(environment, "DEMO_SESSION_TTL_SECONDS", 1800, 60, 7200),
        max_sessions=bounded_integer(environment, "DEMO_MAX_SESSIONS", 40, 1, 100))
    secure = environment.get("DEMO_COOKIE_SECURE", "true").lower()
    if secure not in ("true", "false"):
        raise ValueError("DEMO_COOKIE_SECURE must be true or false.")
    # The fallback is deliberately unusable: a missed request hook must never
    # connect to the personal DB, or accidentally serve a shared fallback dataset.
    app = create_app({"DATABASE": None, "DEBUG": False,
                      "HOSTED_DEMO": True, "PUBLIC_DEMO": True})
    app.extensions["hosted_demo_directory"] = directory
    app.extensions["demo_sessions"] = store
    cookie_name = "scarlettrack_demo"

    @app.errorhandler(DemoLimit)
    def demo_limit(error):
        return jsonify(error=str(error)), error.status, {"Retry-After": "60"}

    @app.before_request
    def select_visitor_database():
        store.cleanup()  # Health checks also clean idle sessions without creating one.
        if request.endpoint in (None, "health", "static") or request.method == "OPTIONS":
            return None
        mutation = request.method not in ("GET", "HEAD")
        visitor = store.acquire(request.cookies.get(cookie_name), allow_new=not mutation)
        g.demo_visitor = visitor
        g.database_path = str(visitor.database)
        if mutation:
            supplied = request.headers.get("X-CSRF-Token", "")
            if not hmac.compare_digest(supplied.encode(), visitor.csrf_token.encode()):
                return jsonify(error="Request protection failed. Reload the dashboard and try again."), 403
            origin = request.headers.get("Origin")
            try:
                same_origin = not origin or (urlsplit(origin).scheme in ("http", "https") and
                                             urlsplit(origin).netloc == request.host)
            except ValueError:
                same_origin = False
            if not same_origin or request.headers.get("Sec-Fetch-Site") == "cross-site":
                return jsonify(error="Cross-site requests are not allowed."), 403
            read_only = request.endpoint in ("preview_import", "export_applications")
            if (request.endpoint != "reset_demo" and not read_only and request.method != "DELETE"
                    and visitor.database.stat().st_size >= store.database_limit):
                return jsonify(error="Demo storage limit reached. Export your work, then reset your demo."), 413

    @app.teardown_request
    def release_visitor(error):
        visitor = g.pop("demo_visitor", None)
        if visitor is not None:
            store.release(visitor)

    @app.context_processor
    def public_template_values():
        return {"hosted_csrf_token": g.demo_visitor.csrf_token}

    @app.after_request
    def private_visitor_responses(response):
        visitor = getattr(g, "demo_visitor", None)
        if visitor is not None:
            response.set_cookie(cookie_name, visitor.identifier, max_age=store.idle_seconds,
                                secure=secure == "true", httponly=True, samesite="Lax", path="/")
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    return app


def create_hosted_app(environment=None):
    environment = os.environ if environment is None else environment
    # Preserve explicitly configured legacy private deployments and their tests.
    # Render sets public explicitly, so old credentials cannot keep its login gate.
    legacy = "HOSTED_DEMO_USERNAME" in environment or "HOSTED_DEMO_PASSWORD" in environment
    mode = environment.get("HOSTED_DEMO_MODE", "private" if legacy else "public")
    if mode == "private":
        return create_private_app(environment)
    if mode != "public":
        raise ValueError("HOSTED_DEMO_MODE must be public or private.")
    return create_public_app(environment)


# Exactly one worker/instance: registry and temporary files belong to this process.
app = create_hosted_app()
