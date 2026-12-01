"""Isolated, authenticated, ephemeral WSGI entry point for the hosted demo only."""
import atexit
import hmac
import os
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from flask import jsonify, request

from app import create_app
from database import init_db
from demo import create_demo_database


def create_hosted_app(environment=None):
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


# Gunicorn imports this once in its single worker. Do not use --preload, extra
# workers/instances, or worker recycling: each worker would get a different DB.
app = create_hosted_app()
