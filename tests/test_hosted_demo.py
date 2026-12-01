"""Hosted demo isolation/authentication tests; all databases are temporary."""
import base64
from pathlib import Path
import re
import secrets
import unittest
from unittest.mock import patch

from app import create_app, STATUSES
from hosted_demo import create_hosted_app
import hosted_demo


class HostedDemoTests(unittest.TestCase):
    def setUp(self):
        self.environment = {'HOSTED_DEMO_USERNAME': 'test-' + secrets.token_hex(4),
                            'HOSTED_DEMO_PASSWORD': secrets.token_urlsafe(24)}
        self.app = self.hosted()
        self.client = self.app.test_client()
        encoded = base64.b64encode((self.environment['HOSTED_DEMO_USERNAME'] + ':' +
                                    self.environment['HOSTED_DEMO_PASSWORD']).encode()).decode()
        self.auth = {'Authorization': 'Basic ' + encoded}
        page = self.client.get('/', headers=self.auth)
        self.token = re.search(r'<meta name="hosted-csrf-token" content="([^"]+)"', page.text)[1]
        self.headers = {**self.auth, 'X-CSRF-Token': self.token}
        self.payload = {'company_name':'Fictional Test','position':'Intern','status':'Applied',
                        'applied_date':'2026-12-01'}

    def hosted(self, **changes):
        app = create_hosted_app({**self.environment, **changes})
        app.config['TESTING'] = True
        self.addCleanup(app.extensions['hosted_demo_directory'].cleanup)
        return app

    def test_default_empty_database_and_health(self):
        self.assertEqual(self.client.get('/health').json, {'status':'ok'})
        self.assertEqual(self.client.head('/health').status_code,200)
        self.assertEqual(self.client.get('/applications',headers=self.auth).json,{'applications':[]})
        self.assertEqual(self.client.get('/statistics',headers=self.auth).json['total_applications'],0)
        self.assertEqual(self.client.get('/interviews',headers=self.auth).json,{'interviews':[]})
        self.assertEqual(self.client.get('/insights',headers=self.auth).json['suggestions'],[])
        self.assertFalse(self.app.debug)

    def test_dashboard_data_and_static_routes_require_authentication(self):
        for path in ['/', '/applications', '/applications/1', '/interviews','/statistics',
                     '/insights','/applications/1/interviews','/static/style.css',
                     '/applications/import/template']:
            with self.subTest(path=path):
                response=self.client.get(path)
                self.assertEqual(response.status_code,401)
                self.assertIn('Basic realm=',response.headers['WWW-Authenticate'])
        for authorization in ['Basic malformed','Bearer example','Basic '+base64.b64encode(b'wrong:wrong').decode()]:
            self.assertEqual(self.client.get('/',headers={'Authorization':authorization}).status_code,401)

    def test_missing_credentials_fail_closed_but_health_is_public(self):
        for changes in ({'HOSTED_DEMO_USERNAME':''},{'HOSTED_DEMO_PASSWORD':''},
                        {'HOSTED_DEMO_USERNAME':'invalid:name'}):
            client=self.hosted(**changes).test_client()
            self.assertEqual(client.get('/').status_code,503)
            self.assertEqual(client.post('/applications',json=self.payload).status_code,503)
            self.assertEqual(client.get('/health').status_code,200)

    def test_initialization_once_and_database_isolation(self):
        with patch('hosted_demo.init_db', wraps=hosted_demo.init_db) as initialize:
            other=self.hosted()
            for _ in range(3):
                self.assertEqual(other.test_client().get('/applications',headers=self.auth).status_code,200)
            initialize.assert_called_once()
            self.assertEqual(Path(initialize.call_args.args[0]),Path(other.config['DATABASE']))
        path=Path(self.app.config['DATABASE'])
        self.assertIn('scarlettrack-hosted-',str(path.parent))
        self.assertNotEqual(path,Path(other.config['DATABASE']))
        self.assertNotEqual(path.resolve(),(Path(__file__).resolve().parents[1]/'instance/tracker.db'))
        self.assertEqual(self.client.post('/applications',headers=self.headers,json=self.payload).status_code,201)
        self.assertEqual(other.test_client().get('/applications',headers=self.auth).json,{'applications':[]})

    def test_seeded_mode_reuses_fictional_demo_generator(self):
        client=self.hosted(HOSTED_DEMO_SEED='true').test_client()
        records=client.get('/applications',headers=self.auth).json['applications']
        self.assertEqual(len(records),24)
        self.assertTrue(all('(Fictional)' in record['company_name'] for record in records))
        self.assertEqual(len(client.get('/interviews',headers=self.auth).json['interviews']),6)
        with self.assertRaises(ValueError):
            self.hosted(HOSTED_DEMO_SEED='yes')

    def test_csrf_rejects_missing_wrong_and_cross_site_requests(self):
        for headers in [self.auth,{**self.auth,'X-CSRF-Token':'wrong'}]:
            self.assertEqual(self.client.post('/applications',headers=headers,json=self.payload).status_code,403)
            self.assertEqual(self.client.patch('/applications/1',headers=headers,json={'notes':'x'}).status_code,403)
            self.assertEqual(self.client.delete('/applications/1',headers=headers).status_code,403)
        for origin in ['https://evil.example.com','null','https://localhost.evil.example.com']:
            self.assertEqual(self.client.post('/applications',headers={**self.headers,'Origin':origin},json=self.payload).status_code,403)
        self.assertEqual(self.client.post('/applications',headers={**self.headers,'Sec-Fetch-Site':'cross-site'},json=self.payload).status_code,403)
        self.assertEqual(self.client.get('/applications',headers=self.auth).json,{'applications':[]})

    def test_authenticated_crud_resources_and_interview_relationships(self):
        headers={**self.headers,'Origin':'http://localhost'}
        created=self.client.post('/applications',headers=headers,json=self.payload)
        self.assertEqual(created.status_code,201)
        url='/applications/'+str(created.json['application']['id'])
        patched=self.client.patch(url,headers=headers,json={'status':'Interview','job_posting_url':'https://example.com/job',
            'email_links':[{'label':'Fictional invitation','url':'https://example.com/mail'}]})
        self.assertEqual(patched.status_code,200)
        interview=self.client.post(url+'/interviews',headers=headers,json={'interview_date':'2026-12-03','type':'Technical'})
        self.assertEqual(interview.status_code,201)
        self.assertEqual(self.client.delete(url,headers=headers).status_code,409)
        self.assertEqual(self.client.delete(url+'/interviews/'+str(interview.json['interview']['id']),headers=headers).status_code,204)
        self.assertEqual(self.client.delete(url,headers=headers).status_code,204)

    def test_presentation_csv_import_and_export(self):
        text=(Path(__file__).resolve().parents[1]/'examples/presentation_applications.csv').read_text()
        payload={'text':text,'format':'csv','local_date':'2026-12-03'}
        preview=self.client.post('/applications/import/preview',headers=self.headers,json=payload)
        self.assertEqual(preview.status_code,200)
        self.assertEqual(preview.json['summary']['valid'],12)
        imported=self.client.post('/applications/import',headers=self.headers,json={**payload,'selected_rows':[row['row'] for row in preview.json['rows']]})
        self.assertEqual(imported.status_code,201)
        self.assertEqual(imported.json['imported'],12)
        records=self.client.get('/applications',headers=self.auth).json['applications']
        self.assertEqual({record['status'] for record in records},set(STATUSES))
        insights=self.client.get('/insights?local_date=2026-12-03',headers=self.auth).json
        self.assertEqual(insights['applications_this_week'],4)
        self.assertEqual(len([item for item in insights['suggestions'] if item['kind']=='follow_up']),2)
        exported=self.client.post('/applications/export',headers=self.headers,json={'local_date':'2026-12-03'})
        self.assertEqual(exported.status_code,200)
        self.assertIn('Garden State Robotics (Fictional)',exported.text)

    def test_banner_private_headers_and_unchanged_local_behavior(self):
        page=self.client.get('/',headers=self.auth)
        self.assertIn('Temporary hosted demonstration',page.text)
        self.assertIn('Authorized visitors share this database',page.text)
        self.assertEqual(page.headers['Cache-Control'],'no-store')
        self.assertEqual(page.headers['X-Frame-Options'],'DENY')
        local=create_app({'TESTING':True}).test_client()
        # HTML rendering does not connect to the local database.
        page=local.get('/')
        self.assertEqual(page.status_code,200)
        self.assertNotIn('name="hosted-csrf-token"',page.text)
        self.assertNotIn('Temporary hosted demonstration',page.text)
