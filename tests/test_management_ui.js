// Logic tests with the existing DOM stand-in; no real browser interactions.
const assert = require('node:assert/strict');
const {setup, statistics} = require('./test_dashboard_ui.js');
const flush = () => new Promise(resolve => setImmediate(resolve));
const noContent = () => ({ok: true, status: 204, json() { throw new Error('204 must not be parsed'); }});
const json = body => ({ok: true, status: 200, json: async () => body});

function metadata(interview) {
  return {...interview, date_only: !interview.interview_date.includes('T'),
    scheduled_at: interview.interview_date.includes('T') ? new Date(interview.interview_date).toISOString()
      : interview.interview_date + 'T05:00:00.000Z'};
}

async function main() {
  const ui = await setup();
  let interviews = [];
  let exists = true;
  let nextId = 1;
  ui.setFailure(async (url, options) => {
    if (url.startsWith('/insights?')) return json({applications_this_week:0,total_applications:exists?1:0,current_interview_percent:0,current_offer_percent:0,weekly_activity:[],suggestions:[]});
    if (url === '/statistics') return json(statistics(exists ? {Applied: 1} : {}));
    if (url === '/interviews') return json({interviews: interviews.map(interview => ({...interview,
      company_name: ui.application.company_name, position: ui.application.position}))});
    if (url === '/applications/7/interviews' && options.method === 'POST') {
      const interview = metadata({id: nextId++, application_id: 7, ...JSON.parse(options.body)});
      interviews.push(interview);
      return json({interview});
    }
    if (url === '/applications/7/interviews') return json({interviews});
    if (/\/interviews\/\d+$/.test(url)) {
      const id = Number(url.split('/').at(-1));
      if (options.method === 'DELETE') { interviews = interviews.filter(row => row.id !== id); return noContent(); }
      const index = interviews.findIndex(row => row.id === id);
      interviews[index] = metadata({...interviews[index], ...JSON.parse(options.body)});
      return json({interview: interviews[index]});
    }
    if (url === '/applications/7' && options.method === 'DELETE') {
      if (interviews.length) return {ok: false, status: 409, json: async () => ({error: 'has interviews'})};
      exists = false;
      return noContent();
    }
    return json({applications: exists ? [ui.application] : []});
  });
  const action = ui.run('createEditCell({id:7,company_name:"Example",position:"Intern"})');
  assert.deepEqual(action.children.map(button => button.textContent), ['Edit', 'Interviews', 'Delete']);
  const beforeCancel = ui.calls.length;
  ui.run('openApplicationDeleteDialog({id:7,company_name:"Example",position:"Intern"}, addButton)');
  assert.match(ui.elements.get('confirmation-description').textContent, /Example — Intern/);
  assert.match(ui.elements.get('confirmation-description').textContent, /permanent/);
  ui.elements.get('confirmation-cancel').listeners.click();
  assert.equal(ui.calls.length, beforeCancel);

  await ui.run('openInterviewManager({id:7,company_name:"Example",position:"Intern"}, addButton)');
  assert.match(ui.elements.get('interview-message').textContent, /No interviews/);
  ui.run('showInterviewForm()');
  ui.elements.get('interview-date').value = '2099-01-01';
  ui.elements.get('interview-time').value = '';
  ui.elements.get('interview-type').value = 'Custom Technical';
  ui.run('showInterviewForm()');
  assert.equal(ui.elements.get('interview-type').value, 'Custom Technical');
  assert.match(ui.elements.get('interview-error').textContent, /Save or cancel/);
  const beforeCreate = ui.calls.length;
  await ui.run('saveInterview({preventDefault(){}})');
  assert.ok(ui.calls.slice(beforeCreate).some(call=>call.url.startsWith('/insights?')));
  assert.equal(interviews.length, 1);
  assert.equal(interviews[0].interview_date, '2099-01-01');
  assert.ok(ui.calls.slice(beforeCreate).some(call => call.url === '/interviews'));
  assert.equal(ui.elements.get('interview-list').children.length, 1);
  assert.equal(ui.elements.get('upcoming-list').children.length, 1);

  // A blocked application remains visible, with actionable 409 guidance.
  ui.run('openApplicationDeleteDialog({id:7,company_name:"Example",position:"Intern"}, addButton)');
  await ui.run('confirmDeletion()');
  assert.equal(exists, true);
  assert.equal(interviews.length, 1);
  assert.equal(ui.elements.get('confirmation-dialog').open, true);
  assert.match(ui.elements.get('confirmation-error').textContent, /Remove its interviews/);
  ui.elements.get('confirmation-cancel').listeners.click();

  ui.elements.get('interview-list').children[0].children[1].children[0].listeners.click();
  assert.equal(ui.elements.get('interview-date').value, '2099-01-01');
  assert.equal(ui.elements.get('interview-time').value, '');
  ui.elements.get('interview-type').value = 'Updated';
  await ui.run('saveInterview({preventDefault(){}})');
  assert.equal(interviews[0].type, 'Updated');
  assert.deepEqual(JSON.parse(ui.calls.filter(call => call.method === 'PATCH').at(-1).body), {type: 'Updated'});
  // Optional local time becomes an explicit UTC instant, rather than naive text.
  ui.run('showInterviewForm()');
  ui.elements.get('interview-date').value = '2099-02-01';
  ui.elements.get('interview-time').value = '10:30';
  ui.elements.get('interview-type').value = 'Timed';
  await ui.run('saveInterview({preventDefault(){}})');
  assert.match(interviews[1].interview_date, /T.*Z$/);
  const timedOriginal = interviews[1].interview_date;
  ui.elements.get('interview-list').children[1].children[1].children[0].listeners.click();
  ui.elements.get('interview-type').value = 'Timed renamed';
  await ui.run('saveInterview({preventDefault(){}})');
  assert.equal(interviews[1].interview_date, timedOriginal);
  assert.deepEqual(JSON.parse(ui.calls.filter(call => call.method === 'PATCH').at(-1).body), {type: 'Timed renamed'});

  // Interview deletion has its own confirmation, then refreshes the global schedule.
  ui.elements.get('interview-list').children[1].children[1].children[1].listeners.click();
  assert.equal(ui.elements.get('confirmation-submit').textContent, 'Delete Interview');
  await ui.run('confirmDeletion()');
  assert.equal(interviews.length, 1);
  ui.elements.get('interview-list').children[0].children[1].children[1].listeners.click();
  await ui.run('confirmDeletion()');
  assert.ok(ui.calls.at(-1).url.startsWith('/insights?'));
  assert.equal(interviews.length, 0);
  assert.match(ui.elements.get('upcoming-message').textContent, /No upcoming interviews/);
  ui.elements.get('interview-close').listeners.click();

  ui.elements.get('status-filter').value = 'Applied';
  ui.elements.get('application-search').value = 'Example';
  ui.run('openApplicationDeleteDialog({id:7,company_name:"Example",position:"Intern"}, addButton)');
  const beforeDelete = ui.calls.length;
  await ui.run('confirmDeletion()');
  assert.ok(ui.calls.slice(beforeDelete).some(call=>call.url.startsWith('/insights?')));
  assert.equal(exists, false);
  assert.equal(ui.elements.get('confirmation-dialog').open, false);
  assert.equal(ui.elements.get('status-filter').value, 'Applied');
  assert.equal(ui.elements.get('application-search').value, 'Example');
  assert.deepEqual(ui.calls.slice(beforeDelete).filter(call => !call.url.startsWith('/insights?')).map(call => call.url), [
    '/applications/7', '/applications', '/applications?status=Applied', '/statistics', '/interviews',
  ]);
  assert.equal(ui.elements.get('stat-total').textContent, 0);
  assert.match(ui.elements.get('success-notification').textContent, /deleted/);

  const failure = await setup();
  await failure.run('openInterviewManager({id:7,company_name:"Example",position:"Intern"}, addButton)');
  // The default fixture has no interview-list response; form still supports retrying.
  failure.run('showInterviewForm()');
  failure.elements.get('interview-date').value = '2099-01-01';
  failure.elements.get('interview-type').value = 'Preserve entered type';
  failure.setFailure(async () => { throw new TypeError('offline'); });
  await failure.run('saveInterview({preventDefault(){}})');
  assert.equal(failure.elements.get('interview-type').value, 'Preserve entered type');
  assert.equal(failure.elements.get('interview-form').hidden, false);
  assert.match(failure.elements.get('interview-error').textContent, /connection/);
  failure.run('openApplicationDeleteDialog({id:7,company_name:"Example",position:"Intern"}, addButton)');
  await failure.run('confirmDeletion()');
  assert.match(failure.elements.get('confirmation-error').textContent, /connection/);
  failure.setFailure(async () => ({ok: false, status: 404, json: async () => ({error: 'missing'})}));
  await failure.run('confirmDeletion()');
  assert.match(failure.elements.get('confirmation-error').textContent, /no longer exists/);
  assert.equal(failure.elements.get('confirmation-submit').disabled, false);

  const duplicate = await setup();
  let finish;
  duplicate.setFailure(async () => new Promise(resolve => { finish = resolve; }));
  duplicate.run('openApplicationDeleteDialog({id:7,company_name:"Example",position:"Intern"}, addButton)');
  const pending = duplicate.run('confirmDeletion()');
  assert.equal(duplicate.elements.get('confirmation-submit').disabled, true);
  await duplicate.run('confirmDeletion()');
  assert.equal(duplicate.calls.filter(call => call.method === 'DELETE').length, 1);
  finish({ok: false, status: 500, json: async () => ({error: 'Server error'})});
  await pending;
  assert.equal(duplicate.elements.get('confirmation-error').textContent, 'Server error');

  const duplicateInterview = await setup();
  duplicateInterview.setFailure(async () => json({interviews: []}));
  await duplicateInterview.run('openInterviewManager({id:7,company_name:"Example",position:"Intern"}, addButton)');
  duplicateInterview.run('showInterviewForm()');
  const beforeFormCancel = duplicateInterview.calls.length;
  duplicateInterview.elements.get('interview-form-cancel').listeners.click();
  assert.equal(duplicateInterview.calls.length, beforeFormCancel);
  assert.equal(duplicateInterview.elements.get('interview-form').hidden, true);
  duplicateInterview.run('showInterviewForm()');
  duplicateInterview.elements.get('interview-date').value = '2099-01-01';
  duplicateInterview.elements.get('interview-type').value = 'Duplicate check';
  let finishInterview;
  duplicateInterview.setFailure(async () => new Promise(resolve => { finishInterview = resolve; }));
  const pendingInterview = duplicateInterview.run('saveInterview({preventDefault(){}})');
  assert.equal(duplicateInterview.elements.get('interview-save').disabled, true);
  await duplicateInterview.run('saveInterview({preventDefault(){}})');
  assert.equal(duplicateInterview.calls.filter(call => call.method === 'POST').length, 1);
  finishInterview({ok: false, status: 500, json: async () => ({error: 'Interview save failed'})});
  await pendingInterview;
  assert.equal(duplicateInterview.elements.get('interview-type').value, 'Duplicate check');
  assert.equal(duplicateInterview.elements.get('interview-save').disabled, false);
  duplicateInterview.setFailure(async () => { throw new TypeError('offline'); });
  await duplicateInterview.run('loadUpcomingInterviews()');
  assert.match(duplicateInterview.elements.get('upcoming-message').textContent, /Couldn’t load/);
  assert.equal(duplicateInterview.elements.get('upcoming-list').hidden, true);

  // Fixed-clock upcoming semantics: today all-day remains visible; timed past is excluded.
  const schedule = await setup();
  const rows = [
    metadata({id: 1, interview_date: '2026-11-29', type: 'Past all day'}),
    metadata({id: 2, interview_date: '2026-11-30', type: 'Today all day'}),
    metadata({id: 3, interview_date: '2026-11-30T08:00:00-05:00', type: 'Past timed'}),
    metadata({id: 4, interview_date: '2026-11-30T15:00:00+03:00', type: 'Past offset'}),
    ...Array.from({length: 6}, (_, index) => metadata({id: 5 + index, interview_date: '2026-12-0' + (index + 1) + 'T10:00:00Z', type: 'Future'})),
  ];
  const actual = schedule.run('upcomingInterviews(' + JSON.stringify(rows.reverse()) + ', new Date("2026-11-30T15:00:00Z"))');
  assert.deepEqual(Array.from(actual, row => row.id), [2, 5, 6, 7, 8]);
  assert.equal(schedule.run('upcomingInterviews([], new Date("2026-11-30T15:00:00Z")).length'), 0);
  assert.equal(schedule.run('newYorkCalendarDate(new Date("2026-12-01T02:00:00Z"))'), '2026-11-30');
  assert.equal(schedule.run('upcomingInterviews(' + JSON.stringify([metadata({id: 99, interview_date: '2026-11-30'})])
    + ', new Date("2026-12-01T02:00:00Z")).length'), 1);
  assert.match(schedule.run('interviewScheduleLabel(' + JSON.stringify(rows.find(row => row.id === 2)) + ')'), /All day/);
  await testUpcomingDisclosure();
  await testPublicReset();
  console.log('Management JavaScript checks passed: deletion, ownership-facing errors, interview forms, refreshes, filters, and upcoming dates (DOM stand-in).');
}
main().catch(error => { console.error(error); process.exitCode = 1; });

async function testUpcomingDisclosure() {
  const ui = await setup();
  const panel = ui.elements.get('upcoming-panel');
  assert.equal(panel.open, false);
  assert.equal(ui.elements.get('upcoming-count').textContent, '0 upcoming');
  assert.equal(ui.elements.get('upcoming-nearest').textContent, 'No upcoming interviews');
  const rows = Array.from({length:7}, (_, index) => metadata({id:index+1,
    company_name:'Fictional Company ' + (index+1), position:'Backend Intern', type:'Technical',
    interview_date:'2099-01-0' + (index+1) + (index ? 'T15:00:00Z' : '')}));
  ui.setFailure(async url => {
    assert.equal(url, '/interviews');
    return json({interviews: [...rows].reverse()});
  });
  let before = ui.calls.length;
  await ui.run('loadUpcomingInterviews()');
  assert.equal(ui.calls.length, before+1); // Reuse a single global schedule read.
  assert.equal(panel.open, false);
  assert.equal(ui.elements.get('upcoming-count').textContent, '7 upcoming');
  assert.equal(ui.elements.get('upcoming-list').children.length, 5);
  assert.deepEqual(ui.elements.get('upcoming-list').children.map(row => row.children[0].children[0].textContent),
    rows.slice(0,5).map(row => row.company_name + ' — Backend Intern'));
  assert.equal(ui.elements.get('upcoming-nearest').textContent,
    'Fictional Company 1 · 2099-01-01 · All day (America/New_York)');
  assert.match(ui.elements.get('upcoming-list').children[0].children[0].children[1].textContent,/Technical/);
  assert.match(ui.elements.get('upcoming-message').textContent,/next 5/);
  // Native details supplies keyboard/click toggling. Model its open property here;
  // actual native activation/focus is part of the manual browser checklist.
  panel.open = true;
  before = ui.calls.length;
  assert.equal(panel.open, true);
  assert.equal(ui.calls.length,before); // Expansion itself requires no API call.
  await ui.run('loadUpcomingInterviews()');
  assert.equal(panel.open,true);
  panel.open = false;
  await ui.run('loadUpcomingInterviews()');
  assert.equal(panel.open,false);
  ui.setFailure(async()=>json({interviews:[rows[1]]}));
  await ui.run('loadUpcomingInterviews()');
  assert.equal(ui.elements.get('upcoming-nearest').textContent,
    rows[1].company_name + ' · ' + ui.run('interviewScheduleLabel('+JSON.stringify(rows[1])+')'));
  panel.open = true;
  ui.setFailure(async()=>json({interviews:[]}));
  await ui.run('loadUpcomingInterviews()');
  assert.equal(panel.open,true);
  assert.equal(ui.elements.get('upcoming-count').textContent,'0 upcoming');
  assert.equal(ui.elements.get('upcoming-nearest').textContent,'No upcoming interviews');
  assert.equal(ui.elements.get('upcoming-list').hidden,true);
  ui.setFailure(async()=>{throw new Error('offline');});
  await ui.run('loadUpcomingInterviews()');
  assert.equal(panel.open,true);
  assert.equal(ui.elements.get('upcoming-count').textContent,'Unavailable');
  assert.match(ui.elements.get('upcoming-nearest').textContent,/Couldn’t load/);
  let finishOld;
  ui.setFailure(async()=>new Promise(resolve=>{finishOld=resolve;}));
  const pending=ui.run('loadUpcomingInterviews()');
  ui.setFailure(async()=>json({interviews:[rows[1]]}));
  await ui.run('loadUpcomingInterviews()');
  finishOld(json({interviews:rows})); await pending;
  assert.equal(ui.elements.get('upcoming-count').textContent,'1 upcoming');
  assert.match(ui.elements.get('upcoming-nearest').textContent,/Company 2/);
}

async function testPublicReset() {
  const ui = await setup({publicDemo:true});
  const reset=ui.elements.get('reset-demo');
  assert.ok(reset);
  let before=ui.calls.length;
  await reset.listeners.click();
  assert.equal(ui.elements.get('confirmation-dialog').open,true);
  assert.match(ui.elements.get('confirmation-description').textContent,/only this browser session/);
  assert.equal(ui.calls.length,before);
  ui.elements.get('confirmation-cancel').listeners.click();
  assert.equal(ui.elements.get('confirmation-dialog').open,false);
  assert.equal(ui.calls.length,before);
  await reset.listeners.click();
  ui.setFailure(async (url,options)=>{
    assert.equal(url,'/demo/reset'); assert.equal(options.method,'POST');
    return json({message:'Your demo has been reset.'});
  });
  await ui.run('confirmDeletion()');
  assert.equal(ui.calls.at(-1).headers['X-CSRF-Token'],'fictional-public-csrf');
  assert.equal(ui.run('window.location.reloadCount'),1);
  assert.equal(ui.elements.get('confirmation-dialog').open,false);
  await reset.listeners.click();
  ui.setFailure(async()=>({ok:false,status:429,json:async()=>({error:'Demo reset limit reached.'})}));
  await ui.run('confirmDeletion()');
  assert.equal(ui.run('window.location.reloadCount'),1);
  assert.equal(ui.elements.get('confirmation-dialog').open,true);
  assert.match(ui.elements.get('confirmation-error').textContent,/reset limit/);
}
