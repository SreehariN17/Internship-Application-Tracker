"""Interview ownership, dates, and deletion integration; temporary databases only."""
from pathlib import Path
import tempfile
import unittest

from app import create_app
from database import connect_db, init_db


class InterviewManagementTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / 'test.db'
        init_db(self.path)
        self.client = create_app({'TESTING': True, 'DATABASE': str(self.path)}).test_client()
        self.application = self.create_application('Example')
        self.other = self.create_application('Other')
        self.url = f"/applications/{self.application['id']}/interviews"

    def create_application(self, company):
        response = self.client.post('/applications', json={
            'company_name': company, 'position': 'Backend Intern', 'status': 'Applied',
            'applied_date': '2026-11-30', 'job_posting_url': 'https://example.com/job',
            'email_links': [{'label': 'Invitation', 'url': 'https://example.com/email'}],
        })
        self.assertEqual(response.status_code, 201)
        return response.json['application']

    def create_interview(self, date='2026-12-01', kind='Technical'):
        response = self.client.post(self.url, json={'interview_date': date, 'type': kind})
        self.assertEqual(response.status_code, 201, response.json)
        return response.json['interview']

    def test_partial_and_full_updates_preserve_application_status(self):
        original = self.create_interview()
        url = self.url + f"/{original['id']}"
        response = self.client.patch(url, json={'type': '  Recruiter Screen  '})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['interview'], {**original, 'type': 'Recruiter Screen'})
        response = self.client.patch(url, json={'interview_date': '2026-12-02T14:30:00-05:00'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['interview']['scheduled_at'], '2026-12-02T19:30:00+00:00')
        self.assertFalse(response.json['interview']['date_only'])
        response = self.client.patch(url, json={'interview_date': '2026-12-03', 'type': 'Final Round'})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json['interview']['date_only'])
        self.assertEqual(self.client.get(f"/applications/{self.application['id']}").json['application'], self.application)
        self.assertEqual(self.client.get('/statistics').json['by_status']['Applied'], 2)

    def test_invalid_patch_payloads(self):
        original = self.create_interview()
        url = self.url + f"/{original['id']}"
        invalid = [{}, None, [], 'text', {'unknown': 'value'}, {'type': ''}, {'type': '  '},
                   {'type': 5}, {'interview_date': None}, {'interview_date': '2026-02-30'},
                   {'interview_date': '2026-01-01T25:00:00'}, {'interview_date': '2026-01-01T12:00:00+99:00'},
                   {'interview_date': '20261201'}, {'interview_date': '2026-1-1'},
                   {'type': 'Good', 'application_id': self.other['id']}]
        import json
        for body in invalid:
            with self.subTest(body=body):
                response = self.client.patch(url, data=json.dumps(body), content_type='application/json')
                self.assertEqual(response.status_code, 400)
                self.assertIn('error', response.json)
        self.assertEqual(self.client.patch(url, data='{', content_type='application/json').status_code, 400)
        self.assertEqual(self.client.patch(url, data='text').status_code, 400)
        self.assertEqual(self.client.get(self.url).json['interviews'], [original])

    def test_missing_and_wrong_application_cannot_change_interview(self):
        interview = self.create_interview()
        for app_id, interview_id in ((self.other['id'], interview['id']), (9999, interview['id']),
                                      (self.application['id'], 9999)):
            url = f'/applications/{app_id}/interviews/{interview_id}'
            self.assertEqual(self.client.patch(url, json={'type': 'Changed'}).status_code, 404)
            self.assertEqual(self.client.delete(url).status_code, 404)
        self.assertEqual(self.client.get(self.url).json['interviews'], [interview])

    def test_application_delete_protected_then_cascades_resources(self):
        interview = self.create_interview()
        application_url = f"/applications/{self.application['id']}"
        self.assertEqual(self.client.delete(application_url).status_code, 409)
        self.assertEqual(self.client.get(application_url).json['application'], self.application)
        response = self.client.delete(self.url + f"/{interview['id']}")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.data, b'')
        self.assertEqual(self.client.get(self.url).json['interviews'], [])
        self.assertEqual(self.client.get(application_url).json['application']['status'], 'Applied')
        response = self.client.delete(application_url)
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.data, b'')
        self.assertEqual(self.client.get('/statistics').json['total_applications'], 1)
        with connect_db(self.path) as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM application_email_links WHERE application_id = ?',
                                                (self.application['id'],)).fetchone()[0], 0)
            self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_global_join_and_timezone_ordering(self):
        # Raw strings sort incorrectly here: the +03:00 time is earlier in UTC.
        late = self.create_interview('2026-12-01T08:00:00-05:00')  # 13:00 UTC
        early = self.create_interview('2026-12-01T10:00:00+03:00')  # 07:00 UTC
        all_day = self.create_interview('2026-12-01')              # 05:00 UTC
        naive = self.create_interview('2026-12-01T07:00:00')       # 12:00 UTC, New York
        expected = [all_day['id'], early['id'], naive['id'], late['id']]
        self.assertEqual([row['id'] for row in self.client.get(self.url).json['interviews']], expected)
        rows = self.client.get('/interviews').json['interviews']
        self.assertEqual([row['id'] for row in rows], expected)
        for row in rows:
            self.assertEqual(row['company_name'], 'Example')
            self.assertEqual(row['position'], 'Backend Intern')
            self.assertEqual(row['application_id'], self.application['id'])
        # Global schedules ignore application-list filters.
        self.assertEqual(self.client.get('/interviews?status=Offer').json['interviews'], rows)

    def test_legacy_dates_and_dst_offsets(self):
        winter = self.create_interview('2026-01-01T10:00:00')
        summer = self.create_interview('2026-07-01T10:00:00')
        self.assertEqual(winter['scheduled_at'], '2026-01-01T15:00:00+00:00')
        self.assertEqual(summer['scheduled_at'], '2026-07-01T14:00:00+00:00')
        first = self.create_interview('2026-11-01T01:30:00-04:00')
        second = self.create_interview('2026-11-01T01:30:00-05:00')
        self.assertLess(first['scheduled_at'], second['scheduled_at'])
        before = self.client.get(self.url).json['interviews']
        self.client.patch(self.url + f"/{first['id']}", json={'type': 'Changed only'})
        after = self.client.get(self.url).json['interviews']
        self.assertEqual([row['interview_date'] for row in before], [row['interview_date'] for row in after])

    def test_empty_global_schedule(self):
        self.assertEqual(self.client.get('/interviews').status_code, 200)
        self.assertEqual(self.client.get('/interviews').json, {'interviews': []})

    def test_global_schedule_includes_other_applications_in_one_query(self):
        from contextlib import contextmanager
        from unittest.mock import patch
        self.create_interview()
        other_url = f"/applications/{self.other['id']}/interviews"
        self.assertEqual(self.client.post(other_url, json={
            'interview_date': '2027-01-01', 'type': 'Behavioral',
        }).status_code, 201)
        statements = []
        @contextmanager
        def traced(path):
            with connect_db(path) as connection:
                connection.set_trace_callback(statements.append)
                yield connection
        with patch('app.connect_db', traced):
            response = self.client.get('/interviews')
        self.assertEqual([row['company_name'] for row in response.json['interviews']], ['Example', 'Other'])
        self.assertEqual(len([sql for sql in statements if sql.startswith('SELECT')]), 1)
