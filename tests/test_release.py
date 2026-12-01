"""Release checks use fresh temporary databases, never personal application data."""
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from app import create_app, STATUSES
from database import connect_db, init_db, migrate_resources, migrate_statuses
from demo import create_demo_database, main


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.path = self.root / 'scarlettrack-demo.db'

    def test_demo_content_and_relative_dates(self):
        create_demo_database(self.path, date(2026, 12, 2))
        client = create_app({'TESTING':True, 'DATABASE':str(self.path), 'DEMO_MODE':True}).test_client()
        records = client.get('/applications').json['applications']
        self.assertEqual(len(records),24)
        self.assertEqual({item['status'] for item in records},set(STATUSES))
        self.assertTrue(all('(Fictional)' in item['company_name'] for item in records))
        self.assertTrue(all('FICTIONAL DEMO' in item['notes'] for item in records))
        self.assertTrue(all(item['job_posting_url'].startswith('https://example.com/') for item in records))
        self.assertTrue(all(item['email_links'] for item in records))
        insights = client.get('/insights?local_date=2026-12-02').json
        self.assertGreater(insights['applications_this_week'],0)
        self.assertTrue(any(item['kind']=='follow_up' for item in insights['suggestions']))
        self.assertTrue(any(item['kind']=='assessment' for item in insights['suggestions']))
        interviews = client.get('/interviews').json['interviews']
        self.assertEqual(len(interviews),6)
        self.assertTrue(any(item['interview_date'] < '2026-12-02' for item in interviews))
        self.assertTrue(any(item['interview_date'] > '2026-12-02' for item in interviews))
        self.assertIn('Fictional demonstration',client.get('/').text)
        with connect_db(self.path) as connection:
            self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(),[])
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM companies').fetchone()[0],12)

    def test_repeated_demo_launches_have_no_duplicates(self):
        create_demo_database(self.path)
        before = self.path.read_bytes()
        with self.assertRaises(FileExistsError):
            create_demo_database(self.path)
        self.assertEqual(before,self.path.read_bytes())
        second = self.root / 'another'; second.mkdir()
        create_demo_database(second / self.path.name)
        with connect_db(second / self.path.name) as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM applications').fetchone()[0],24)

    def test_demo_rejects_actual_database_before_initialization(self):
        actual = Path(__file__).resolve().parents[1] / 'instance' / 'tracker.db'
        with patch('demo.init_db') as initialize:
            with self.assertRaises(ValueError):
                create_demo_database(actual)
            initialize.assert_not_called()
        sentinel = self.root / 'tracker.db'; sentinel.write_bytes(b'personal sentinel')
        with self.assertRaises(ValueError):
            create_demo_database(sentinel)
        self.assertEqual(sentinel.read_bytes(),b'personal sentinel')

    def test_demo_rejects_symlink_and_hardlink_destinations(self):
        sentinel = self.root / 'personal.db'; sentinel.write_bytes(b'keep me')
        self.path.symlink_to(sentinel)
        with self.assertRaises(FileExistsError):
            create_demo_database(self.path)
        second = self.root / 'hardlink'; second.mkdir()
        linked = second / self.path.name
        linked.hardlink_to(sentinel)
        with self.assertRaises(FileExistsError):
            create_demo_database(linked)
        self.assertEqual(sentinel.read_bytes(),b'keep me')

    def test_demo_command_uses_temporary_database_and_loopback(self):
        with patch('demo.create_app') as factory:
            main([])
            configuration = factory.call_args.args[0]
            self.assertTrue(configuration['DEMO_MODE'])
            self.assertNotEqual(Path(configuration['DATABASE']),Path('instance/tracker.db').resolve())
            factory.return_value.run.assert_called_once_with(host='127.0.0.1',port=5001,debug=False,use_reloader=False)
            self.assertFalse(Path(configuration['DATABASE']).exists())

    def test_fresh_database_complete_api_workflow(self):
        fresh = self.root / 'fresh.db'
        init_db(fresh)
        for _ in range(2):
            migrate_statuses(fresh); migrate_resources(fresh)
        client = create_app({'TESTING':True,'DATABASE':str(fresh)}).test_client()
        self.assertEqual(client.get('/').status_code,200)
        self.assertEqual(client.get('/statistics').json['total_applications'],0)
        self.assertEqual(client.get('/insights').json['suggestions'],[])
        created = client.post('/applications',json={'company_name':'Fictional QA','position':'Intern',
            'status':'Applied','applied_date':date.today().isoformat()})
        self.assertEqual(created.status_code,201)
        app_id=created.json['application']['id']; url=f'/applications/{app_id}'
        self.assertEqual(client.patch(url,json={'position':'Backend Intern'}).status_code,200)
        resources={'job_posting_url':'https://example.com/job','email_links':[{'label':'Demo','url':'https://example.com/mail'}]}
        self.assertEqual(client.patch(url,json={'status':'Interview',**resources}).status_code,200)
        interview = client.post(url+'/interviews',json={'interview_date':date.today().isoformat(),'type':'Phone'})
        self.assertEqual(interview.status_code,201)
        self.assertEqual(client.delete(url).status_code,409)
        self.assertEqual(len(client.get('/applications?status=Interview').json['applications']),1)
        text='Company,Position\nFictional Import,Data Intern\n'
        preview=client.post('/applications/import/preview',json={'text':text,'format':'csv','local_date':date.today().isoformat()})
        self.assertEqual(preview.status_code,200)
        imported=client.post('/applications/import',json={'text':text,'format':'csv','local_date':date.today().isoformat(),'selected_rows':[2]})
        self.assertEqual(imported.json['imported'],1)
        exported=client.post('/applications/export',json={'local_date':date.today().isoformat()})
        self.assertEqual(exported.status_code,200)
        self.assertIn('Fictional Import',exported.text)
        self.assertEqual(client.get('/statistics').json['total_applications'],2)
        self.assertEqual(client.get('/insights').json['by_status']['Interview'],1)
        self.assertEqual(client.get(url).json['application']['email_links'],resources['email_links'])
        self.assertEqual(client.delete(url+'/interviews/'+str(interview.json['interview']['id'])).status_code,204)
        self.assertEqual(client.delete(url).status_code,204)
        with connect_db(fresh) as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM application_email_links').fetchone()[0],0)
            self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_large_json_request_has_safe_json_error(self):
        client=create_app({'TESTING':True,'DATABASE':str(self.root/'unused.db'),'MAX_CONTENT_LENGTH':128}).test_client()
        response=client.post('/applications',data='{"notes":"'+'a'*200+'"}',content_type='application/json')
        self.assertEqual(response.status_code,413)
        self.assertIn('error',response.json)
        self.assertFalse((self.root/'unused.db').exists())

    def test_streamed_oversize_body_is_limited_without_content_length(self):
        from werkzeug.test import EnvironBuilder
        app=create_app({'TESTING':True,'DATABASE':str(self.root/'unused.db'),'MAX_CONTENT_LENGTH':128})
        environment=EnvironBuilder(path='/applications',method='POST',
            data='{"notes":"'+'a'*200+'"}',content_type='application/json').get_environ()
        environment.pop('CONTENT_LENGTH')
        environment['wsgi.input_terminated']=True
        with app.request_context(environment):
            response=app.full_dispatch_request()
            self.assertEqual(response.status_code,413)
            self.assertIn('error',response.json)
        self.assertFalse((self.root/'unused.db').exists())
