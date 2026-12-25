"""Public visitor isolation, lifecycle, and API coverage using temporary databases."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import unittest
from unittest.mock import patch

from database import connect_db
from hosted_demo import create_hosted_app


class PublicDemoTests(unittest.TestCase):
    def setUp(self):
        self.app = create_hosted_app({'HOSTED_DEMO_MODE':'public','DEMO_COOKIE_SECURE':'false'})
        self.app.config['TESTING'] = True
        self.addCleanup(self.app.extensions['hosted_demo_directory'].cleanup)
        self.store = self.app.extensions['demo_sessions']
        self.now = 1000
        self.store.clock = lambda: self.now
        self.a = self.app.test_client()
        self.b = self.app.test_client()
        self.ta = self.visit(self.a)
        self.tb = self.visit(self.b)
        self.payload = {'company_name':'Visitor A Unique','position':'Backend Intern','status':'Applied',
                        'applied_date':'2026-12-11','notes':'A only'}

    def visit(self, client):
        page = client.get('/')
        self.assertEqual(page.status_code,200)
        return re.search(r'<meta name="hosted-csrf-token" content="([^"]+)"',page.text)[1]

    def headers(self, token=None):
        return {'X-CSRF-Token':token or self.ta}

    def records(self, client):
        return client.get('/applications').json['applications']

    def create(self):
        response=self.a.post('/applications',json=self.payload,headers=self.headers())
        self.assertEqual(response.status_code,201)
        return response.json['application']['id']

    def test_public_page_cookie_and_seeded_data(self):
        page=self.a.get('/')
        self.assertNotIn('WWW-Authenticate',page.headers)
        self.assertIn('Interactive Demo',page.text)
        self.assertIn('Please do not enter personal information',page.text)
        self.assertIn('id="reset-demo"',page.text)
        records=self.records(self.a)
        self.assertEqual(len(records),24)
        self.assertTrue(all('(Fictional)' in row['company_name'] for row in records))
        cookie=self.a.get_cookie('scarlettrack_demo')
        self.assertTrue(cookie.http_only)
        self.assertEqual(cookie.same_site,'Lax')
        self.assertGreaterEqual(len(cookie.value),40)
        self.assertNotEqual(cookie.value,self.b.get_cookie('scarlettrack_demo').value)
        self.assertNotEqual(self.ta,self.tb)
        self.assertIsNone(self.app.config['DATABASE'])

    def test_public_mode_ignores_old_auth_credentials(self):
        app=create_hosted_app({'HOSTED_DEMO_MODE':'public','HOSTED_DEMO_USERNAME':'',
                               'HOSTED_DEMO_PASSWORD':''})
        self.addCleanup(app.extensions['hosted_demo_directory'].cleanup)
        self.assertEqual(app.test_client().get('/').status_code,200)

    def test_all_database_connections_stay_under_temporary_root(self):
        # Fail before opening any path outside the visitor registry; never read personal DB bytes.
        root=Path(self.app.extensions['hosted_demo_directory'].name)
        def checked(path):
            self.assertTrue(Path(path).resolve().is_relative_to(root.resolve()))
            return connect_db(path)
        with patch('app.connect_db',side_effect=checked):
            self.create()
            for route in ['/applications','/applications/1','/interviews','/applications/1/interviews',
                          '/statistics','/insights']:
                self.assertEqual(self.a.get(route).status_code,200)
        for visitor in self.store.sessions.values():
            with connect_db(visitor.database) as connection:
                self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_crud_resources_stats_and_insights_isolation(self):
        app_id=self.create()
        url=f'/applications/{app_id}'
        self.assertEqual(self.b.get(url).status_code,404)
        self.assertEqual(self.b.patch(url,json={'position':'intrusion'},headers=self.headers(self.tb)).status_code,404)
        self.assertEqual(self.b.delete(url,headers=self.headers(self.tb)).status_code,404)
        self.assertEqual(self.a.patch(url,headers=self.headers(),json={'status':'Offer',
            'job_posting_url':'https://example.com/job','application_portal_url':'https://example.com/portal',
            'email_links':[{'label':'A mail','url':'https://example.com/mail'}]}).status_code,200)
        self.assertEqual(len(self.records(self.a)),25)
        self.assertEqual(len(self.records(self.b)),24)
        self.assertEqual(self.a.get('/statistics').json['total_applications'],25)
        self.assertEqual(self.b.get('/statistics').json['total_applications'],24)
        self.assertEqual(self.a.get('/insights').json['by_status']['Offer'],5)
        self.assertEqual(self.b.get('/insights').json['by_status']['Offer'],4)
        self.assertEqual(self.a.get(url).json['application']['email_links'][0]['label'],'A mail')
        self.assertEqual(self.a.delete(url,headers=self.headers()).status_code,204)

    def test_matching_ids_in_two_databases_are_independent(self):
        original=self.b.get('/applications/1').json
        self.assertEqual(self.a.patch('/applications/1',json={'notes':'A changed only'},headers=self.headers()).status_code,200)
        self.assertEqual(self.b.get('/applications/1').json,original)

    def test_interview_ownership_and_deletion_restrictions(self):
        app_id=self.create(); url=f'/applications/{app_id}'
        response=self.a.post(url+'/interviews',json={'interview_date':'2026-12-12','type':'A Interview'},headers=self.headers())
        self.assertEqual(response.status_code,201)
        interview_id=response.json['interview']['id']
        self.assertEqual(len(self.a.get('/interviews').json['interviews']),7)
        self.assertEqual(len(self.b.get('/interviews').json['interviews']),6)
        self.assertEqual(self.b.patch(url+f'/interviews/{interview_id}',json={'type':'B'},headers=self.headers(self.tb)).status_code,404)
        self.assertEqual(self.a.patch(url+f'/interviews/{interview_id}',json={'type':'Technical'},headers=self.headers()).status_code,200)
        self.assertEqual(self.a.delete(url,headers=self.headers()).status_code,409)
        self.assertEqual(self.a.delete(url+f'/interviews/{interview_id}',headers=self.headers()).status_code,204)
        self.assertEqual(self.a.delete(url,headers=self.headers()).status_code,204)

    def test_import_preview_commit_export_and_status_filter_are_isolated(self):
        data={'text':'Company,Position\nVisitor A Import,Intern\n','format':'csv','local_date':'2026-12-11'}
        preview=self.a.post('/applications/import/preview',json=data,headers=self.headers())
        self.assertEqual(preview.status_code,200)
        self.assertEqual(preview.json['summary']['valid'],1)
        committed=self.a.post('/applications/import',json={**data,'selected_rows':[2]},headers=self.headers())
        self.assertEqual(committed.json['imported'],1)
        for client,token,expected in [(self.a,self.ta,True),(self.b,self.tb,False)]:
            exported=client.post('/applications/export',json={'local_date':'2026-12-11'},headers=self.headers(token))
            self.assertEqual(exported.status_code,200)
            self.assertEqual('Visitor A Import' in exported.text,expected)
            filtered=client.get('/applications?status=Applied').json['applications']
            self.assertEqual(any(row['company_name']=='Visitor A Import' for row in filtered),expected)
        imported_id=committed.json['imported_ids'][0]
        self.assertEqual(self.b.post('/applications/export',json={'local_date':'2026-12-11','application_ids':[imported_id]},headers=self.headers(self.tb)).status_code,400)

    def test_reset_restores_only_current_visitor_and_preserves_csrf(self):
        self.create()
        self.b.patch('/applications/1',json={'notes':'B keep'},headers=self.headers(self.tb))
        before=self.records(self.b)
        response=self.a.post('/demo/reset',headers=self.headers())
        self.assertEqual(response.status_code,200)
        self.assertEqual(len(self.records(self.a)),24)
        self.assertEqual(self.records(self.b),before)
        self.assertEqual(self.visit(self.a),self.ta)
        with connect_db(self.store.sessions[self.a.get_cookie('scarlettrack_demo').value].database) as connection:
            self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_reset_failure_keeps_existing_dataset(self):
        self.create(); before=self.records(self.a)
        with patch('demo_sessions.create_demo_database',side_effect=RuntimeError('seed failed')):
            with self.assertRaises(RuntimeError):
                self.a.post('/demo/reset',headers=self.headers())
        self.assertEqual(self.records(self.a),before)
        self.assertEqual(len(self.store.sessions),2)

    def test_session_specific_csrf_and_cross_site_protection(self):
        for headers in [{},self.headers(self.tb),{**self.headers(),'Origin':'https://evil.example'},
                        {**self.headers(),'Origin':'null'},{**self.headers(),'Sec-Fetch-Site':'cross-site'}]:
            self.assertEqual(self.a.post('/demo/reset',headers=headers).status_code,403)
        client=self.app.test_client()
        self.assertEqual(client.post('/applications',json=self.payload,headers=self.headers()).status_code,403)
        self.assertEqual(len(self.store.sessions),2)
        self.assertEqual(self.a.post('/demo/reset',headers={**self.headers(),'Origin':'http://localhost'}).status_code,200)

    def test_forged_cookie_is_not_a_filesystem_path_or_existing_session(self):
        self.a.set_cookie('scarlettrack_demo','../../instance/tracker.db')
        self.assertEqual(self.a.post('/demo/reset',headers=self.headers()).status_code,403)
        self.visit(self.a)
        self.assertEqual(len(self.records(self.a)),24)
        self.assertNotIn('..',self.a.get_cookie('scarlettrack_demo').value)

    def test_health_static_and_unknown_routes_do_not_create_sessions(self):
        before=len(self.store.sessions)
        client=self.app.test_client()
        for path in ['/health','/static/style.css','/no-such-endpoint']:
            response=client.get(path)
            self.addCleanup(response.close)
            self.assertNotIn('Set-Cookie',response.headers)
        self.assertEqual(len(self.store.sessions),before)

    def test_expiration_cleanup_and_new_seed(self):
        identifier=self.a.get_cookie('scarlettrack_demo').value
        old=self.store.sessions[identifier].database
        self.now+=1801
        self.assertEqual(self.a.get('/health').status_code,200)
        self.assertFalse(old.exists())
        self.assertEqual(len(self.store.sessions),0)
        self.assertEqual(self.a.post('/demo/reset',headers=self.headers()).status_code,403)
        self.ta=self.visit(self.a)
        self.assertNotEqual(identifier,self.a.get_cookie('scarlettrack_demo').value)
        self.assertEqual(len(self.records(self.a)),24)

    def test_absolute_lifetime_and_active_request_cleanup(self):
        visitor=self.store.sessions[self.a.get_cookie('scarlettrack_demo').value]
        held=self.store.acquire(visitor.identifier,False)
        self.now+=1801
        self.store.cleanup()
        self.assertTrue(visitor.database.exists())
        self.store.release(held)
        # Sliding activity doesn't extend the two-hour absolute lifetime.
        visitor.last_seen=self.now
        self.now=visitor.created+self.store.absolute_lifetime+1
        visitor.last_seen=self.now
        self.store.cleanup()
        self.assertFalse(visitor.database.exists())

    def test_capacity_creation_request_reset_and_storage_limits(self):
        self.store.max_sessions=2
        self.assertEqual(self.app.test_client().get('/').status_code,503)
        self.store.max_sessions=40
        self.store.creation_limit=2
        self.assertEqual(self.app.test_client().get('/').status_code,429)
        self.store.request_limit=1
        self.assertEqual(self.a.get('/statistics').status_code,429)
        self.now+=61
        self.assertEqual(self.a.get('/statistics').status_code,200)
        self.store.request_limit=120
        self.store.reset_limit=1
        self.assertEqual(self.a.post('/demo/reset',headers=self.headers()).status_code,200)
        self.assertEqual(self.a.post('/demo/reset',headers=self.headers()).status_code,429)
        self.store.database_limit=1
        self.assertEqual(self.a.post('/applications',json=self.payload,headers=self.headers()).status_code,413)
        # Export is read-only and still works at the storage threshold.
        self.assertEqual(self.a.post('/applications/export',json={'local_date':'2026-12-11'},headers=self.headers()).status_code,200)

    def test_parallel_visitors_never_switch_global_database_configuration(self):
        ids=[self.a.get_cookie('scarlettrack_demo').value,self.b.get_cookie('scarlettrack_demo').value]
        tokens=[self.ta,self.tb]
        def update(index):
            client=self.app.test_client()
            client.set_cookie('scarlettrack_demo',ids[index])
            for _ in range(3):
                self.assertEqual(client.patch('/applications/1',json={'notes':f'visitor {index}'},headers=self.headers(tokens[index])).status_code,200)
            return client.get('/applications/1').json['application']['notes']
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(update,[0,1])),['visitor 0','visitor 1'])
        self.assertIsNone(self.app.config['DATABASE'])

    def test_cookie_security_and_configuration_bounds(self):
        for environment in [{'DEMO_MAX_SESSIONS':'0'},{'DEMO_SESSION_TTL_SECONDS':'0'},
                            {'DEMO_COOKIE_SECURE':'invalid'},{'HOSTED_DEMO_MODE':'invalid'}]:
            with self.assertRaises(ValueError):
                create_hosted_app({'HOSTED_DEMO_MODE':'public',**environment})
        app=create_hosted_app({'HOSTED_DEMO_MODE':'public'})
        self.addCleanup(app.extensions['hosted_demo_directory'].cleanup)
        response=app.test_client().get('/',base_url='https://localhost')
        self.assertIn('Secure',response.headers['Set-Cookie'])
        self.assertIn('HttpOnly',response.headers['Set-Cookie'])
        self.assertEqual(response.headers['Cache-Control'],'no-store')
