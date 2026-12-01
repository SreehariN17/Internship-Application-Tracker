"""Import/export API coverage. Every database is temporary."""
import csv
import io
from pathlib import Path
import tempfile
import unittest

from app import create_app
from database import connect_db, init_db
from spreadsheet_io import ALIASES, FIELDS, HEADERS, MAX_INPUT_BYTES


class SpreadsheetIOTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / 'test.db'
        init_db(self.path)
        self.client = create_app({'TESTING': True, 'DATABASE': str(self.path)}).test_client()
        self.today = '2026-11-30'
        self.text = 'Company,Position,Status,Applied Date,Notes\r\nExample,Intern,OA,11/29/2026,"A note, with commas"\r\n'

    def payload(self, text=None, **changes):
        return {'text': self.text if text is None else text, 'format': 'csv', 'local_date': self.today, **changes}

    def preview(self, text=None, **changes):
        response = self.client.post('/applications/import/preview', json=self.payload(text, **changes))
        self.assertEqual(response.status_code, 200, response.json)
        return response.json

    def commit(self, text=None, rows=None, **changes):
        return self.client.post('/applications/import', json={**self.payload(text, **changes), 'selected_rows': [2] if rows is None else rows})

    def snapshot(self):
        with connect_db(self.path) as connection:
            return {table: [tuple(row) for row in connection.execute(f'SELECT * FROM {table} ORDER BY id')]
                    for table in ('companies', 'applications', 'application_email_links', 'interviews')}

    def create(self, **changes):
        response = self.client.post('/applications', json={
            'company_name': 'Example', 'position': 'Intern', 'status': 'Applied', 'applied_date': self.today, **changes,
        })
        self.assertEqual(response.status_code, 201, response.json)
        return response.json['application']

    def read_csv(self, response):
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        return list(csv.reader(io.StringIO(response.data.decode('utf-8-sig'), newline='')))

    def test_csv_bom_unicode_quotes_and_multiline(self):
        text = '\ufeffCompany,Position,Notes\r\n"Café, Labs","Intern ""A""","First line\r\nSecond line, more"\r\n'
        preview = self.preview(text)
        row = preview['rows'][0]
        self.assertEqual(row['application']['company_name'], 'Café, Labs')
        self.assertEqual(row['application']['position'], 'Intern "A"')
        self.assertEqual(row['application']['notes'], 'First line\r\nSecond line, more')
        self.assertEqual(row['defaults'], ['status', 'applied_date'])
        self.assertEqual(self.commit(text).status_code, 201)

    def test_tsv_paste_with_quoted_multiline_and_empty_cells(self):
        text = 'Employer\tJob Title\tComments\tDate Applied\n例え\tIntern\t"Line one\nLine two"\t\n'
        row = self.preview(text, format='tsv')['rows'][0]
        self.assertTrue(row['valid'])
        self.assertEqual(row['application']['notes'], 'Line one\nLine two')
        self.assertEqual(row['application']['applied_date'], self.today)
        self.assertEqual(self.commit(text, format='tsv').status_code, 201)

    def test_all_header_aliases_and_whitespace(self):
        for field, aliases in ALIASES.items():
            for alias in aliases:
                # Test mapping independently of required-field validation.
                preview = self.preview('  ' + alias.upper().replace(' ', '   ') + '  \nValue\n')
                self.assertEqual(preview['mapping'][field], 0)
        self.assertEqual(self.preview('company_name,job-title\nExample,Intern\n')['mapping']['position'], 1)

    def test_manual_mapping_and_ignored_columns(self):
        text = 'Unusual Role,Unusual Employer,Extra,Keep This\nIntern,Example,ignore,Notes text\n'
        auto = self.preview(text)
        self.assertFalse(auto['rows'][0]['valid'])
        mapping = {'company_name': 1, 'position': 0, 'notes': 3}
        preview = self.preview(text, mapping=mapping)
        self.assertTrue(preview['rows'][0]['valid'])
        self.assertEqual(preview['rows'][0]['application']['notes'], 'Notes text')
        self.assertEqual(self.commit(text, mapping=mapping).status_code, 201)

    def test_invalid_mapping(self):
        for mapping in ([], {'bad': 0}, {'company_name': True}, {'company_name': -1},
                        {'company_name': 99}, {'company_name': 0, 'position': 0}):
            with self.subTest(mapping=mapping):
                response = self.client.post('/applications/import/preview', json=self.payload(mapping=mapping))
                self.assertEqual(response.status_code, 400)

    def test_missing_required_values_and_unknown_statuses(self):
        preview = self.preview('Company,Position,Status\n,Intern,Applied\nExample,,Applied\nExample,Intern,Mystery\n')
        self.assertEqual(preview['summary']['invalid'], 3)
        self.assertTrue(all(row['errors'] for row in preview['rows']))
        self.assertEqual(preview['rows'][2]['application']['status'], 'Mystery')
        self.assertEqual(self.commit('Company,Position\n,Intern\n').status_code, 400)
        self.assertTrue(all(not rows for rows in self.snapshot().values()))

    def test_status_aliases_and_valid_dates(self):
        for source, normalized in [('interviewing', 'Interview'), (' Online Assessment ', 'Assessment'),
                                   ('OA', 'Assessment'), ('OFFER', 'Offer'), ('rejected', 'Rejected'),
                                   ('Withdrawn', 'Withdrawn'), ('Applied', 'Applied')]:
            with self.subTest(status=source):
                row = self.preview(f'Company,Position,Status,Date\nExample,Intern,{source},1/2/2026\n')['rows'][0]
                self.assertTrue(row['valid'])
                self.assertEqual(row['application']['status'], normalized)
                self.assertEqual(row['application']['applied_date'], '2026-01-02')

    def test_invalid_nonempty_dates_are_never_defaulted(self):
        for value in ('2/30/2026', '2026-02-29', 'tomorrow', '30/11/2026', '11/30/26', '20261130'):
            with self.subTest(date=value):
                row = self.preview(f'Company,Position,Date\nExample,Intern,{value}\n')['rows'][0]
                self.assertFalse(row['valid'])
                self.assertNotIn('applied_date', row['defaults'])

    def test_defaults_are_explicit(self):
        preview = self.preview('Company,Position,Status,Date\nExample,Intern, ,\nOther,Role,Applied,2026-11-29\n')
        self.assertEqual(preview['summary']['defaulted'], 1)
        self.assertEqual(preview['rows'][0]['defaults'], ['status', 'applied_date'])
        self.assertEqual(preview['rows'][0]['application']['applied_date'], self.today)
        self.assertEqual(preview['rows'][0]['application']['status'], 'Applied')

    def test_duplicate_detection_file_and_database(self):
        original = self.create()
        text = 'Company,Position,Date\n example , INTERN ,11/30/2026\nEXAMPLE,intern,2026-11-30\n'
        preview = self.preview(text)
        self.assertEqual(preview['summary']['duplicates'], 2)
        self.assertEqual(preview['rows'][1]['duplicate_sources'], ['database', 'file'])
        response = self.commit(text, rows=[2, 3])
        self.assertEqual(response.json['imported'], 0)
        self.assertEqual(response.json['skipped'], 2)
        self.assertEqual(self.client.get('/applications').json['applications'], [original])
        response = self.commit(text, rows=[2, 3], include_duplicates=True)
        self.assertEqual(response.json['imported'], 2)

    def test_duplicates_within_file_skipped_by_default(self):
        text = 'Company,Position\nExample,Intern\nexample,INTERN\n'
        self.assertEqual(self.preview(text)['summary']['duplicates'], 1)
        response = self.commit(text, rows=[2, 3])
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json['imported'], 1)
        self.assertEqual(response.json['duplicate_skipped'], 1)

    def test_commit_rechecks_duplicates_after_preview(self):
        text = 'Company,Position\nExample,Intern\n'
        self.assertFalse(self.preview(text)['rows'][0]['duplicate'])
        self.create()
        response = self.commit(text)
        self.assertEqual(response.json['imported'], 0)
        self.assertEqual(response.json['duplicate_skipped'], 1)

    def test_preview_and_export_preserve_existing_records(self):
        original = self.create(notes='Keep', email_links=[{'label': 'Keep', 'url': 'https://example.com/email'}])
        self.client.post(f"/applications/{original['id']}/interviews", json={'interview_date': '2026-12-01', 'type': 'Technical'})
        before = self.snapshot()
        for _ in range(2):
            self.preview()
            self.client.post('/applications/export', json={'local_date': self.today})
            self.client.get('/applications/import/template')
        self.assertEqual(self.snapshot(), before)
        response = self.commit('Company,Position\n example ,Other Role\n')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get(f"/applications/{original['id']}").json['application'], original)
        after = self.snapshot()
        self.assertEqual(len(after['companies']), 1)
        self.assertEqual(after['interviews'], before['interviews'])
        self.assertEqual(after['application_email_links'], before['application_email_links'])

    def test_invalid_resource_urls_and_valid_urls(self):
        text = 'Company,Position,Job URL,Portal URL\nExample,Intern,javascript:alert(1),https://example.com\n'
        self.assertFalse(self.preview(text)['rows'][0]['valid'])
        self.assertEqual(self.commit(text).status_code, 400)
        text = 'Company,Position,Job URL,Portal URL\nExample,Intern,https://example.com/job,https://example.com/portal\n'
        self.assertEqual(self.commit(text).status_code, 201)
        application = self.client.get('/applications').json['applications'][0]
        self.assertEqual(application['job_posting_url'], 'https://example.com/job')
        self.assertEqual(application['application_portal_url'], 'https://example.com/portal')

    def test_transaction_rolls_back_company_and_application_writes(self):
        with connect_db(self.path) as connection:
            connection.execute("CREATE TRIGGER fail_import BEFORE INSERT ON applications WHEN NEW.position = 'Fail' "
                               "BEGIN SELECT RAISE(ABORT, 'forced'); END")
        text = 'Company,Position\nFirst,Intern\nSecond,Fail\n'
        response = self.commit(text, rows=[2, 3])
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json, {'error': 'Database operation failed.'})
        self.assertTrue(all(not rows for rows in self.snapshot().values()))

    def test_import_selected_valid_rows_only(self):
        text = 'Company,Position\nFirst,Intern\nSecond,Role\nThird,\n'
        response = self.commit(text, rows=[3])
        self.assertEqual(response.json['imported'], 1)
        self.assertEqual(response.json['skipped'], 2)
        self.assertEqual(self.client.get('/applications').json['applications'][0]['company_name'], 'Second')
        self.assertEqual(self.commit(text, rows=[2, 4]).status_code, 400)
        self.assertEqual(len(self.client.get('/applications').json['applications']), 1)

    def test_invalid_selection_and_json(self):
        for rows in ([], None, ['2'], [True], [2, 2], [999], {}):
            self.assertEqual(self.commit(rows=rows if rows is not None else [False]).status_code, 400)
        self.assertEqual(self.commit(include_duplicates='yes').status_code, 400)
        self.assertEqual(self.client.post('/applications/import/preview', data='{', content_type='application/json').status_code, 400)
        self.assertEqual(self.client.post('/applications/import', json=[]).status_code, 400)
        for value in (None, '2026-02-30', '11/30/2026'):
            self.assertEqual(self.client.post('/applications/import/preview', json=self.payload(local_date=value)).status_code, 400)

    def test_limits_and_malformed_sources(self):
        for text in ('', 'Company,Position\n', 'Company,Position\n"unclosed,Intern',
                     'Company,Position\n' + 'X' * (MAX_INPUT_BYTES + 1),
                     'Company,Position\n' + 'Example,Intern\n' * 1001):
            with self.subTest(length=len(text)):
                self.assertEqual(self.client.post('/applications/import/preview', json=self.payload(text)).status_code, 400)
        self.assertEqual(self.preview('Company,Position\n' + 'Example,Intern\n' * 1000)['summary']['total'], 1000)
        self.assertEqual(self.client.post('/applications/import/preview', json=self.payload(format='xlsx')).status_code, 400)
        self.assertEqual(self.client.post('/applications/import/preview', json=self.payload('\ud800')).status_code, 400)
        self.assertEqual(self.preview('Company,Position\nExample,Intern,excess\n')['summary']['invalid'], 1)

    def test_csv_export_roundtrip_and_order(self):
        first = self.create(company_name='Café, Labs', position='Intern "A"', notes='Line one\nLine two, more',
                            job_posting_url='https://example.com/job', application_portal_url='https://example.com/portal')
        second = self.create(company_name='Another', applied_date='2026-12-01')
        response = self.client.post('/applications/export', json={'local_date': self.today})
        self.assertIn('scarlettrack-applications-2026-11-30.csv', response.headers['Content-Disposition'])
        rows = self.read_csv(response)
        self.assertEqual(rows[0], list(HEADERS))
        self.assertEqual([row[0] for row in rows[1:]], ['Another', 'Café, Labs'])
        self.assertEqual(rows[2][4], 'Line one\nLine two, more')
        selected = self.client.post('/applications/export', json={'local_date': self.today, 'application_ids': [first['id'], second['id']]})
        self.assertEqual([row[0] for row in self.read_csv(selected)[1:]], ['Café, Labs', 'Another'])
        self.assertEqual(self.read_csv(self.client.post('/applications/export', json={'local_date': self.today, 'application_ids': []})), [list(HEADERS)])

    def test_export_formula_injection_protection(self):
        for index, value in enumerate(('=1+1', '+SUM(1,2)', '-1+2', '@SUM(A1)', '  =1', '\t=1', '\n=1', '\r=1', '\ufeff=1', '\x00=1', '\u00a0=1')):
            self.create(company_name='Company ' + str(index), notes=value)
        rows = self.read_csv(self.client.post('/applications/export', json={'local_date': self.today}))
        self.assertTrue(all(row[4].startswith("'") for row in rows[1:]))

    def test_template_compatibility(self):
        response = self.client.get('/applications/import/template?local_date=' + self.today)
        preview = self.preview(response.data.decode('utf-8-sig'))
        self.assertTrue(preview['rows'][0]['valid'])
        self.assertIn('Fictional', preview['rows'][0]['application']['company_name'])
        self.assertEqual(self.commit(response.data.decode('utf-8-sig')).status_code, 201)

    def test_export_validation(self):
        for ids in ([999], [True], ['1'], [1,1], 'all'):
            self.assertEqual(self.client.post('/applications/export', json={'local_date': self.today, 'application_ids': ids}).status_code, 400)
        self.assertEqual(self.client.post('/applications/export', json={'local_date': 'bad'}).status_code, 400)

    def test_cr_newlines_blank_rows_and_revalidation(self):
        text = 'Company,Position\r\rExample,Intern\r\rOther,Role\r'
        preview = self.preview(text)
        self.assertEqual(preview['summary']['total'], 2)
        self.assertEqual(self.commit(text, rows=[row['row'] for row in preview['rows']]).json['imported'], 2)
        before = self.snapshot()
        # A previous valid preview does not authorize a changed invalid source.
        self.assertEqual(self.commit('Company,Position,Status\nNew,Role,Unknown\n').status_code, 400)
        self.assertEqual(self.snapshot(), before)
