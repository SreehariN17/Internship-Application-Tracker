"""Dashboard page and static assets, using an isolated temporary database."""

from pathlib import Path
from html.parser import HTMLParser
import tempfile
import unittest

from app import create_app
from database import init_db


class DashboardParser(HTMLParser):
    """Inspect form attributes using the standard library, without dependencies."""
    def __init__(self):
        super().__init__()
        self.elements = {}
        self.ids = []
        self.options = []
        self.select_options = {}
        self.current_select = None

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if "id" in attributes:
            self.ids.append(attributes["id"])
            self.elements[attributes["id"]] = (tag, attributes)
        if tag == "select":
            self.current_select = attributes.get("id")
            self.select_options[self.current_select] = []
        if tag == "option" and self.current_select is not None:
            self.select_options[self.current_select].append(attributes)
            if self.current_select == "status":
                self.options.append(attributes)

    def handle_endtag(self, tag):
        if tag == "select":
            self.current_select = None


class FrontendTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        database_path = Path(directory.name) / "test.db"
        init_db(database_path)
        app = create_app({"TESTING": True, "DATABASE": str(database_path)})
        self.client = app.test_client()

    def test_dashboard_page(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/html")
        html = response.get_data(as_text=True)
        self.assertIn("ScarletTrack", html)
        self.assertIn("<h1>Your career dashboard</h1>", html)
        self.assertIn("Your career journey starts here.", html)
        self.assertIn("Built by Rutgers students, for students.", html)

    def parse_dashboard(self):
        parser = DashboardParser()
        parser.feed(self.client.get("/").get_data(as_text=True))
        return parser

    def test_accessible_add_application_dialog(self):
        elements = self.parse_dashboard().elements
        self.assertEqual(elements["application-dialog"][0], "dialog")
        self.assertEqual(elements["application-dialog"][1]["aria-labelledby"], "dialog-title")
        self.assertEqual(elements["application-form"][0], "form")
        self.assertEqual(elements["add-application"][1]["aria-controls"], "application-dialog")
        for button in ("close-dialog", "cancel-dialog", "submit-application"):
            self.assertEqual(elements[button][0], "button")

    def test_application_fields(self):
        elements = self.parse_dashboard().elements
        for field_id, name in (("company-name", "company_name"), ("position", "position"),
                               ("status", "status"), ("applied-date", "applied_date")):
            with self.subTest(field=field_id):
                attrs = elements[field_id][1]
                self.assertEqual(attrs["name"], name)
                self.assertIn("required", attrs)
        self.assertEqual(elements["applied-date"][1]["type"], "date")
        self.assertEqual(elements["notes"][0], "textarea")
        self.assertEqual(elements["notes"][1]["name"], "notes")
        self.assertNotIn("required", elements["notes"][1])

    def test_status_options_and_default(self):
        options = self.parse_dashboard().options
        self.assertEqual([option["value"] for option in options],
                         ["Applied", "Assessment", "Interview", "Offer", "Rejected", "Withdrawn"])
        self.assertEqual([option["value"] for option in options if "selected" in option], ["Applied"])

    def test_optional_resources_section(self):
        elements = self.parse_dashboard().elements
        self.assertEqual(elements["resource-fields"][0], "details")
        self.assertNotIn("open", elements["resource-fields"][1])
        for field_id in ("job-posting-url", "application-portal-url"):
            self.assertEqual(elements[field_id][1]["type"], "url")
            self.assertEqual(elements[field_id][1]["maxlength"], "2048")
            self.assertNotIn("required", elements[field_id][1])
        self.assertEqual(elements["add-email-link"][1]["type"], "button")
        self.assertIn("email-link-rows", elements)
        html = self.client.get("/").get_data(as_text=True)
        self.assertIn("Application Resources (Optional)", html)
        self.assertIn('<th scope="col">Resources</th>', html)

    def test_dashboard_links_static_assets(self):
        html = self.client.get("/").get_data(as_text=True)
        self.assertIn('href="/static/style.css"', html)
        self.assertIn('src="/static/script.js"', html)
        self.assertIn('src="/static/management.js"', html)
        self.assertIn('src="/static/spreadsheet.js"', html)
        self.assertIn('src="/static/transfer.js"', html)

    def test_import_export_controls(self):
        parser = self.parse_dashboard()
        self.assertEqual(parser.elements['import-dialog'][0], 'dialog')
        self.assertEqual(parser.elements['open-import'][1]['aria-controls'], 'import-dialog')
        self.assertEqual(parser.elements['import-file'][1]['type'], 'file')
        self.assertEqual(parser.elements['import-paste'][0], 'textarea')
        self.assertIn('import-mapping', parser.elements)
        self.assertIn('import-preview-body', parser.elements)
        self.assertIn('disabled', parser.elements['import-confirm'][1])
        self.assertEqual([option['value'] for option in parser.select_options['export-scope']], ['view', 'all'])
        self.assertEqual(len(parser.ids), len(set(parser.ids)))
        response = self.client.get('/static/transfer.js')
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)

    def test_spreadsheet_controls_and_default_sort(self):
        elements = self.parse_dashboard().elements
        self.assertEqual(elements['quick-add-form'][0], 'form')
        for field in ('quick-company', 'quick-position'):
            self.assertIn('required', elements[field][1])
        self.assertEqual(elements['quick-add-submit'][1]['type'], 'submit')
        for field in ('company_name', 'position', 'status', 'applied_date'):
            self.assertEqual(elements['sort-' + field][0], 'button')
            self.assertEqual(elements['sort-header-' + field][1]['aria-sort'],
                             'descending' if field == 'applied_date' else 'none')
        self.assertIn('inline-feedback', elements)
        self.assertIn('inline-help', elements)
        response = self.client.get('/static/spreadsheet.js')
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)

    def test_interview_and_delete_dialogs(self):
        parser = self.parse_dashboard()
        for dialog_id in ('confirmation-dialog', 'interview-dialog'):
            self.assertEqual(parser.elements[dialog_id][0], 'dialog')
            self.assertIn('aria-labelledby', parser.elements[dialog_id][1])
        for field in ('interview-date', 'interview-type'):
            self.assertIn('required', parser.elements[field][1])
        self.assertNotIn('required', parser.elements['interview-time'][1])
        self.assertIn('upcoming-panel', parser.elements)
        self.assertIn('upcoming-list', parser.elements)
        self.assertEqual(len(parser.ids), len(set(parser.ids)))
        response = self.client.get('/static/management.js')
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)

    def test_search_and_filter_controls(self):
        parser = self.parse_dashboard()
        self.assertEqual(parser.elements['application-search'][1]['placeholder'], 'Search company or position...')
        self.assertEqual(parser.elements['application-search'][1]['type'], 'search')
        self.assertEqual([option['value'] for option in parser.select_options['status-filter']],
                         ['', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected', 'Withdrawn'])
        self.assertEqual(parser.elements['clear-filters'][1]['type'], 'button')
        self.assertIn('results-count', parser.elements)
        self.assertIn('no-matches-state', parser.elements)

    def test_statistics_cards_and_breakdown(self):
        elements = self.parse_dashboard().elements
        for element_id in ("statistics-panel", "statistics-message", "statistics-content",
                           "stat-total", "stat-assessment", "stat-interview", "stat-offer"):
            self.assertIn(element_id, elements)
        for status in ("applied", "assessment", "interview", "offer", "rejected", "withdrawn"):
            self.assertIn("count-" + status, elements)
            self.assertEqual(elements["meter-" + status][0], "meter")
        html = self.client.get("/").get_data(as_text=True)
        self.assertIn("not scheduled interviews", html)

    def test_integrated_dashboard_has_unique_ids_and_both_table_columns(self):
        parser = self.parse_dashboard()
        self.assertEqual(len(parser.ids), len(set(parser.ids)))
        html = self.client.get("/").get_data(as_text=True)
        for heading in ('Resources', 'Actions'):
            self.assertIn(f'<th scope="col">{heading}</th>', html)
        for element_id in ('application-dialog', 'application-form', 'resource-fields',
                           'job-posting-url', 'application-portal-url', 'email-link-rows'):
            self.assertEqual(parser.ids.count(element_id), 1)

    def test_stylesheet_accessible(self):
        response = self.client.get("/static/style.css")
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/css")
        self.assertTrue(response.get_data())

    def test_javascript_accessible(self):
        response = self.client.get("/static/script.js")
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)
        self.assertIn(response.mimetype, ("text/javascript", "application/javascript"))
        self.assertTrue(response.get_data())

    def test_career_insights_controls_and_script(self):
        parser = self.parse_dashboard()
        self.assertEqual(parser.elements['career-insights'][0], 'details')
        self.assertNotIn('open', parser.elements['career-insights'][1])
        self.assertEqual(parser.elements['weekly-progress'][0], 'progress')
        self.assertEqual(parser.elements['weekly-goal'][1]['min'], '1')
        self.assertEqual(parser.elements['weekly-goal'][1]['max'], '100')
        self.assertEqual([option['value'] for option in parser.select_options['activity-weeks']], ['4','6','8'])
        self.assertEqual(len(parser.ids), len(set(parser.ids)))
        response = self.client.get('/static/insights.js')
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)
        html = self.client.get('/').get_data(as_text=True)
        self.assertIn('https://app.joinhandshake.com/auth?auth=590', html)
        self.assertIn('https://careers.rutgers.edu/career-fairs', html)

    def test_release_accessibility_and_compact_breakdown(self):
        html = self.client.get('/').get_data(as_text=True)
        self.assertIn('class="skip-link" href="#applications-heading"', html)
        self.assertIn('<h2 id="applications-heading" tabindex="-1">', html)
        self.assertIn('<details class="breakdown-card">', html)
        self.assertIn('<summary>Application status breakdown</summary>', html)
        self.assertNotIn('Fictional demonstration', html)
        response = self.client.get('/static/style.css')
        self.addCleanup(response.close)
        self.assertIn('prefers-reduced-motion', response.get_data(as_text=True))

    def test_upcoming_interviews_native_disclosure(self):
        parser = self.parse_dashboard()
        tag, attributes = parser.elements['upcoming-panel']
        self.assertEqual(tag, 'details')
        self.assertNotIn('open', attributes)
        self.assertEqual(attributes['aria-labelledby'], 'upcoming-heading')
        html = self.client.get('/').get_data(as_text=True)
        self.assertIn('<summary class="upcoming-summary">', html)
        for name in ('upcoming-heading', 'upcoming-count', 'upcoming-nearest', 'upcoming-list'):
            self.assertIn(name, parser.elements)
        self.assertIn('class="upcoming-chevron" aria-hidden="true"', html)
