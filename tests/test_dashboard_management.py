"""Dashboard API integration using an isolated temporary SQLite database."""
from pathlib import Path
import tempfile
import unittest

from app import create_app
from database import init_db


class DashboardManagementTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / 'test.db'
        init_db(path)
        self.client = create_app({'TESTING': True, 'DATABASE': str(path)}).test_client()

    def test_single_field_patches_preserve_resources_and_interviews(self):
        application = self.client.post('/applications', json={
            'company_name': 'Example', 'position': 'Intern', 'status': 'Applied',
            'applied_date': '2026-11-30', 'notes': 'Original',
            'job_posting_url': 'https://example.com/job',
            'application_portal_url': 'https://example.com/portal',
            'email_links': [{'label': 'Invitation', 'url': 'https://example.com/email'}],
        }).json['application']
        url = f"/applications/{application['id']}"
        interview = self.client.post(url + '/interviews', json={
            'interview_date': '2026-12-01', 'type': 'Technical',
        }).json['interview']
        expected = dict(application)
        for field, value in [('company_name', 'New Company'), ('position', 'Backend Intern'),
                             ('status', 'Interview'), ('applied_date', '2026-12-02'),
                             ('notes', 'First line\nSecond line')]:
            with self.subTest(field=field):
                response = self.client.patch(url, json={field: value})
                self.assertEqual(response.status_code, 200)
                updated = response.json['application']
                expected[field] = value
                if field == 'company_name':
                    self.assertNotEqual(updated['company_id'], expected['company_id'])
                    expected['company_id'] = updated['company_id']
                self.assertEqual(updated, expected)
                self.assertEqual(self.client.get(url + '/interviews').json['interviews'], [interview])
        self.assertEqual(self.client.get('/statistics').json['by_status']['Interview'], 1)

    def test_quick_add_minimal_request(self):
        response = self.client.post('/applications', json={
            'company_name': 'Quick Company', 'position': 'Intern',
            'status': 'Applied', 'applied_date': '2026-11-30',
        })
        self.assertEqual(response.status_code, 201)
        application = response.json['application']
        self.assertEqual(application['status'], 'Applied')
        self.assertIsNone(application['notes'])
        self.assertIsNone(application['job_posting_url'])
        self.assertIsNone(application['application_portal_url'])
        self.assertEqual(application['email_links'], [])
        self.assertEqual(self.client.get('/statistics').json['total_applications'], 1)

    def test_filtered_resource_list_does_not_change_global_statistics(self):
        for status in ('Applied', 'Offer'):
            response = self.client.post('/applications', json={
                'company_name': status + ' Company', 'position': 'Intern', 'status': status,
                'applied_date': '2026-11-29',
                'email_links': [{'label': 'Message', 'url': 'https://example.com/email'}],
            })
            self.assertEqual(response.status_code, 201)
        before = self.client.get('/statistics').json
        response = self.client.get('/applications?status=Offer')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json['applications']), 1)
        self.assertEqual(response.json['applications'][0]['email_links'][0]['label'], 'Message')
        self.assertEqual(len(self.client.get('/applications').json['applications']), 2)
        self.assertEqual(self.client.get('/statistics').json, before)
        self.assertEqual(before['total_applications'], 2)
        self.assertEqual(before['by_status']['Applied'], 1)
        self.assertEqual(before['by_status']['Offer'], 1)

    def test_statistics_follow_create_and_edit_without_changing_interviews(self):
        initial = self.client.get('/statistics').json
        self.assertEqual(initial['total_applications'], 0)
        self.assertTrue(all(count == 0 for count in initial['by_status'].values()))
        response = self.client.post('/applications', json={
            'company_name': 'Example', 'position': 'Intern', 'status': 'Applied',
            'applied_date': '2026-11-29', 'notes': 'Keep these notes',
            'job_posting_url': 'https://example.com/job',
            'application_portal_url': 'https://example.com/portal',
            'email_links': [{'label': 'Invitation', 'url': 'https://example.com/email'}],
        })
        self.assertEqual(response.status_code, 201)
        application = response.json['application']
        url = f"/applications/{application['id']}"
        created_statistics = self.client.get('/statistics').json
        self.assertEqual(created_statistics['total_applications'], 1)
        self.assertEqual(created_statistics['by_status']['Applied'], 1)
        interviews = []
        for kind in ('Technical', 'Behavioral'):
            response = self.client.post(url + '/interviews', json={
                'interview_date': '2026-12-01T14:00:00-05:00', 'type': kind,
            })
            self.assertEqual(response.status_code, 201)
            interviews.append(response.json['interview'])
        response = self.client.patch(url, json={'status': 'Interview', 'position': 'Backend Intern'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['application'], {**application, 'status': 'Interview', 'position': 'Backend Intern'})
        statistics = self.client.get('/statistics').json
        self.assertEqual(statistics['total_applications'], 1)
        self.assertEqual(statistics['by_status']['Applied'], 0)
        self.assertEqual(statistics['by_status']['Interview'], 1)
        self.assertEqual(self.client.get(url + '/interviews').json['interviews'], interviews)

    def test_resource_edits_preserve_application_and_interview_relationships(self):
        original = self.client.post('/applications', json={
            'company_name': 'Example', 'position': 'Intern', 'status': 'Assessment',
            'applied_date': '2026-11-29', 'notes': 'Preserve',
            'job_posting_url': 'https://example.com/job',
            'application_portal_url': 'https://example.com/portal',
            'email_links': [{'label': 'First', 'url': 'https://example.com/first'}],
        }).json['application']
        url = f"/applications/{original['id']}"
        interview = self.client.post(url + '/interviews', json={
            'interview_date': '2026-12-01', 'type': 'Technical',
        }).json['interview']
        emails = [{'label': 'Renamed', 'url': 'https://example.org/updated'},
                  {'label': 'Second', 'url': 'https://example.org/second'}]
        response = self.client.patch(url, json={
            'job_posting_url': '', 'application_portal_url': 'https://example.org/new', 'email_links': emails,
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['application'], {
            **original, 'job_posting_url': None, 'application_portal_url': 'https://example.org/new', 'email_links': emails,
        })
        response = self.client.patch(url, json={'email_links': [], 'application_portal_url': None})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['application']['email_links'], [])
        self.assertIsNone(response.json['application']['application_portal_url'])
        self.assertEqual(response.json['application']['id'], original['id'])
        self.assertEqual(response.json['application']['company_id'], original['company_id'])
        self.assertEqual(self.client.get(url + '/interviews').json['interviews'], [interview])
        self.assertEqual(self.client.get('/statistics').json['by_status']['Assessment'], 1)
