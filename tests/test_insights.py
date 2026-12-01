"""Insights only use temporary SQLite databases."""
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
import tests.test_applications as application_tests
from app import STATUSES, LEGACY_STATUSES, interview_json
from career_insights import calculate_insights
from database import connect_db
import unittest


class InsightTests(unittest.TestCase):
    # Reuse setup, without inheriting and rerunning the application test methods.
    setUp = application_tests.ApplicationTests.setUp
    create = application_tests.ApplicationTests.create

    def insights(self, reference="2026-11-30"):
        return self.client.get('/insights', query_string={'local_date': reference}).json

    def calculate(self, reference="2026-11-30"):
        with connect_db(self.path) as connection:
            return calculate_insights(connection, date.fromisoformat(reference), ZoneInfo('America/New_York'),
                                      STATUSES, LEGACY_STATUSES, interview_json,
                                      datetime(2026, 11, 30, 17, tzinfo=timezone.utc))

    def test_empty(self):
        data = self.insights()
        self.assertEqual(data['applications_this_week'], 0)
        self.assertEqual(data['current_offer_percent'], 0)
        self.assertEqual(data['current_interview_percent'], 0)
        self.assertEqual(len(data['weekly_activity']), 8)
        self.assertEqual(data['suggestions'], [])
        self.assertEqual(data['by_status'], dict.fromkeys(STATUSES, 0))

    def test_monday_sunday_and_future(self):
        for day in ['2026-11-23', '2026-11-29', '2026-11-30', '2026-12-01']:
            self.create(applied_date=day)
        data = self.insights()
        self.assertEqual([week['count'] for week in data['weekly_activity']], [0, 0, 0, 0, 0, 0, 2, 1])
        self.assertEqual(data['applications_this_week'], 1)
        self.assertEqual(data['total_applications'], 4)
        self.assertEqual(self.insights('2026-11-29')['applications_this_week'], 2)

    def test_fourteen_days_and_excluded_statuses(self):
        first = self.create(applied_date='2026-11-16').json['application']['id']
        self.create(applied_date='2026-11-17')
        for status in STATUSES[1:]:
            self.create(status=status, applied_date='2026-01-01')
        suggestions = self.insights()['suggestions']
        followups = [item for item in suggestions if item['kind'] == 'follow_up']
        self.assertEqual([item['application_id'] for item in followups], [first])
        self.assertEqual(followups[0]['days_since_applying'], 14)
        self.assertEqual(suggestions[0]['kind'], 'assessment')

    def test_percentages_and_current_status_counts(self):
        for status in STATUSES:
            self.create(status=status)
        data = self.insights()
        self.assertEqual(data['by_status'], dict.fromkeys(STATUSES, 1))
        self.assertEqual(data['current_interview_percent'], 16.7)
        self.assertEqual(data['current_offer_percent'], 16.7)

    def test_interview_window_and_past_times(self):
        app_id = self.create().json['application']['id']
        dates = ['2026-11-29', '2026-11-30', '2026-11-30T11:00:00-05:00',
                 '2026-11-30T13:00:00-05:00', '2026-12-07', '2026-12-08']
        for day in dates:
            self.assertEqual(self.client.post(f'/applications/{app_id}/interviews', json={
                'interview_date': day, 'type': 'Technical'}).status_code, 201)
        suggestions = self.calculate()['suggestions']
        self.assertEqual([item['interview_date'] for item in suggestions],
                         ['2026-11-30', '2026-11-30T13:00:00-05:00', '2026-12-07'])

    def test_rejected_withdrawn_interviews_excluded(self):
        for status in ['Rejected', 'Withdrawn']:
            app_id = self.create(status=status).json['application']['id']
            self.client.post(f'/applications/{app_id}/interviews', json={'interview_date':'2026-12-01', 'type':'Phone'})
        self.assertEqual(self.calculate()['suggestions'], [])

    def test_deterministic_priority_and_oldest_followup(self):
        self.create(applied_date='2026-11-01')
        self.create(applied_date='2026-10-01')
        app_id = self.create(status='Assessment').json['application']['id']
        self.client.post(f'/applications/{app_id}/interviews', json={'interview_date':'2026-12-01', 'type':'Phone'})
        items = self.calculate()['suggestions']
        self.assertEqual([item['kind'] for item in items], ['interview', 'assessment', 'follow_up', 'follow_up'])
        self.assertGreater(items[2]['days_since_applying'], items[3]['days_since_applying'])
        self.assertEqual(items, self.calculate()['suggestions'])

    def test_legacy_normalization(self):
        # A legacy table fixture permits old statuses without changing the production schema.
        with connect_db(self.path) as connection:
            connection.execute('PRAGMA ignore_check_constraints = ON')
            company = connection.execute('INSERT INTO companies(name) VALUES (?)', ('Legacy',)).lastrowid
            connection.execute('INSERT INTO applications(company_id, position, status, applied_date) VALUES (?,?,?,?)',
                               (company, 'Intern', 'interviewing', '2026-11-30'))
        self.assertEqual(self.insights()['by_status']['Interview'], 1)

    def test_invalid_reference_and_zone(self):
        for value in ['', '2026-02-30', '20261130', '0001-01-01', '9999-12-31']:
            self.assertEqual(self.client.get('/insights', query_string={'local_date':value}).status_code, 400)
        self.assertEqual(self.client.get('/insights?time_zone=Not/AZone').status_code, 400)

    def test_filter_independence_and_no_writes(self):
        self.create(status='Offer')
        self.create(status='Interview')
        before = self.client.get('/applications').json
        self.assertEqual(self.client.get('/insights?status=Applied&local_date=2026-11-30').json['total_applications'], 2)
        self.assertEqual(before, self.client.get('/applications').json)
        with connect_db(self.path) as connection:
            self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_eight_week_range_and_zero_weeks(self):
        self.create(applied_date='2026-10-12')
        self.create(applied_date='2026-10-11')
        data = self.insights()
        self.assertEqual(data['weekly_activity'][0]['week_start'], '2026-10-12')
        self.assertEqual([week['count'] for week in data['weekly_activity']], [1,0,0,0,0,0,0,0])
        self.assertEqual(data['weekly_activity'][-1]['week_end'], '2026-12-06')
        self.assertTrue(data['weekly_activity'][-1]['current'])

    def test_interview_user_timezone_and_legacy_naive_time(self):
        app_id = self.create().json['application']['id']
        for day in ['2026-12-08T00:30:00+00:00', '2026-11-30T13:00:00']:
            self.client.post(f'/applications/{app_id}/interviews', json={'interview_date':day,'type':'Phone'})
        items = self.calculate()['suggestions']
        self.assertEqual(len(items),2)  # UTC December 8 is still December 7 in New York.
        self.assertEqual(items[0]['scheduled_at'],'2026-11-30T18:00:00+00:00')

    def test_batch_query_count(self):
        for _ in range(5):
            self.create()
        with connect_db(self.path) as connection:
            statements=[]
            connection.set_trace_callback(statements.append)
            calculate_insights(connection, date(2026,11,30),ZoneInfo('America/New_York'),
                               STATUSES,LEGACY_STATUSES,interview_json)
            self.assertEqual(len([sql for sql in statements if sql.startswith('SELECT')]),2)
