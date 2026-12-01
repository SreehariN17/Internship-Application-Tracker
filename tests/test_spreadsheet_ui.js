// No packages: exercise event handlers through the shared DOM stand-in.
const assert = require('node:assert/strict');
const {setup, statistics} = require('./test_dashboard_ui.js');
const flush = () => new Promise(resolve => setImmediate(resolve));
const event = (key, extra = {}) => ({key, preventDefault() {}, stopPropagation() {}, ...extra});
const submitEvent = () => event('');
const patches = ui => ui.calls.filter(call => call.method === 'PATCH');

async function activate(ui, field, id = 7) {
  const found = ui.run('findEditableCell(' + id + ', ' + JSON.stringify(field) + ')');
  assert.ok(found, field + ' cell exists');
  await found.listeners.click();
  return ui.run('activeCellEditor');
}

async function testEveryField() {
  for (const [field, value] of [['company_name', 'New Company'], ['position', 'Backend Intern'],
    ['status', 'Interview'], ['applied_date', '2026-12-01'], ['notes', 'First line\nSecond line']]) {
    const ui = await setup();
    const beforeResources = JSON.stringify(ui.application.email_links);
    const state = await activate(ui, field);
    assert.equal(ui.run('activeCellEditor.field'), field);
    const rawOriginal = state.input.value;
    state.input.value = value;
    const editorType = field === 'notes' ? 'textarea' : field === 'status' ? 'select' : 'input';
    assert.equal(state.input.tag, editorType);
    if (field === 'notes') {
      state.input.listeners.keydown(event('Enter', {shiftKey: true}));
      assert.equal(patches(ui).length, 0); // Shift+Enter stays available for newlines.
    }
    state.input.listeners.keydown(event('Enter'));
    await flush();
    assert.deepEqual(JSON.parse(patches(ui)[0].body), {[field]: value});
    assert.equal(ui.run('activeCellEditor'), null);
    assert.equal(JSON.stringify(ui.application.email_links), beforeResources);
    assert.equal(ui.application.job_posting_url, 'https://example.com/job');
    assert.match(ui.elements.get('inline-feedback').textContent, /Saved/);
    assert.equal(ui.calls.filter(call => call.url === '/applications' && !call.method).length, 1);
    if (field === 'status') assert.equal(ui.calls.filter(call => call.url === '/statistics').length, 2);
    if (['company_name', 'position'].includes(field)) assert.equal(ui.calls.filter(call => call.url === '/interviews').length, 2);
    assert.equal(ui.calls.filter(call => call.url.startsWith('/insights?')).length, 2);
    assert.notEqual(rawOriginal, value);
  }
}

async function testKeyboardAndBlur() {
  const ui = await setup();
  let state = await activate(ui, 'position');
  state.input.listeners.keydown(event('Enter'));
  await flush();
  assert.equal(patches(ui).length, 0);
  state = await activate(ui, 'notes');
  state.input.value = 'Discard this';
  state.input.listeners.keydown(event('Escape'));
  assert.equal(patches(ui).length, 0);
  assert.equal(ui.run('activeCellEditor'), null);
  state = await activate(ui, 'company_name');
  state.input.value = 'Tab Company';
  state.input.listeners.keydown(event('Tab'));
  await flush();
  assert.equal(ui.run('activeCellEditor.field'), 'position');
  assert.equal(patches(ui).length, 1);
  ui.run('activeCellEditor.input.value = "Shift Tab Role"');
  ui.run('activeCellEditor.input.listeners.keydown({key:"Tab",shiftKey:true,preventDefault(){}})');
  await flush();
  assert.equal(ui.run('activeCellEditor.field'), 'company_name');
  ui.run('cancelInlineEdit(activeCellEditor)');
  state = await activate(ui, 'position');
  state.input.value = 'Outside click';
  state.cell.listeners.focusout({relatedTarget: null});
  await flush();
  assert.equal(ui.application.position, 'Outside click');
  assert.equal(ui.run('activeCellEditor'), null);
  const cell = ui.run('findEditableCell(7,"notes")');
  cell.listeners.keydown(event('Enter', {target: cell}));
  assert.equal(ui.run('activeCellEditor.field'), 'notes');
  ui.run('cancelInlineEdit(activeCellEditor)');
  const row = ui.elements.get('applications-body').children[0];
  assert.equal(row.children[5].listeners.click, undefined); // Resource cell is never editable.
  assert.equal(row.children[6].listeners.click, undefined); // Action cell is never editable.
}

async function testFailuresAndDuplicateSaves() {
  const ui = await setup();
  const state = await activate(ui, 'position');
  state.input.value = 'Keep attempted value';
  let resolve;
  ui.setFailure(async () => new Promise(finish => { resolve = finish; }));
  state.input.listeners.keydown(event('Enter'));
  state.cell.listeners.focusout({relatedTarget: null});
  assert.equal(patches(ui).length, 1);
  assert.equal(state.input.disabled, true);
  resolve({ok: false, status: 400, json: async () => ({error: 'Rejected by backend'})});
  await flush();
  assert.equal(state.input.value, 'Keep attempted value');
  assert.equal(state.message.textContent, 'Rejected by backend');
  assert.equal(state.input.disabled, false);
  assert.equal(state.save.textContent, 'Retry');
  const before = patches(ui).length;
  state.cell.listeners.focusout({relatedTarget: null});
  assert.equal(patches(ui).length, before); // A failed blur does not loop or discard input.
  ui.setFailure(null);
  state.save.listeners.click(event(''));
  await flush();
  assert.equal(ui.application.position, 'Keep attempted value');
  assert.equal(ui.run('activeCellEditor'), null);
  const empty = await activate(ui, 'company_name');
  empty.input.value = '  ';
  assert.equal(await ui.run('saveInlineEdit(activeCellEditor)'), false);
  assert.match(empty.message.textContent, /nonempty/);
  ui.run('cancelInlineEdit(activeCellEditor)');
  const badDate = await activate(ui, 'applied_date');
  badDate.input.value = '2026-02-30';
  assert.equal(await ui.run('saveInlineEdit(activeCellEditor)'), false);
  ui.run('cancelInlineEdit(activeCellEditor)');
}

async function testSortAndRowReuse() {
  const ui = await setup();
  const records = [
    {...ui.application, id: 9, company_name: 'Zulu', position: 'Analyst', status: 'Offer', applied_date: '2026-12-01'},
    {...ui.application, id: 8, company_name: 'Acme', position: 'Engineer', status: 'Applied', applied_date: '2026-11-30'},
    {...ui.application, id: 7, company_name: 'Beta', position: 'Designer', status: 'Interview', applied_date: '2026-11-29'},
  ];
  ui.setApplications(records);
  await ui.run('loadApplications()');
  const ids = () => ui.elements.get('applications-body').children.map(row => Number(row.dataset.applicationId));
  assert.deepEqual(ids(), [9,8,7]);
  const originals = [...ui.elements.get('applications-body').children];
  const statsRequests = ui.calls.filter(call => call.url === '/statistics').length;
  for (const [field, ascending] of [['company_name', [8,7,9]], ['position', [9,7,8]], ['status', [8,7,9]], ['applied_date', [7,8,9]]]) {
    await ui.elements.get('sort-' + field).listeners.click();
    assert.deepEqual(ids(), ascending);
    assert.equal(ui.elements.get('sort-header-' + field).attributes['aria-sort'], 'ascending');
    await ui.elements.get('sort-' + field).listeners.click();
    assert.deepEqual(ids(), [...ascending].reverse());
    assert.equal(ui.elements.get('sort-header-' + field).attributes['aria-sort'], 'descending');
  }
  assert.ok(ui.elements.get('applications-body').children.every(row => originals.includes(row)));
  await ui.elements.get('sort-company_name').listeners.click();
  await ui.run('loadApplications()');
  assert.deepEqual(ids(), [8,7,9]);
  ui.elements.get('application-search').value = 'a';
  ui.elements.get('application-search').listeners.input();
  assert.deepEqual(ids(), [8,7,9]); // Both company and position participate.
  ui.elements.get('status-filter').value = 'Applied';
  await ui.elements.get('status-filter').listeners.change();
  assert.deepEqual(ids(), [8]);
  assert.equal(ui.calls.filter(call => call.url === '/statistics').length, statsRequests);

  const single = await setup();
  const extra = {...single.application, id: 8, company_name: 'Untouched'};
  single.setApplications([single.application, extra]);
  await single.run('loadApplications()');
  const untouchedRow = single.elements.get('applications-body').children.find(row => Number(row.dataset.applicationId) === 8);
  const edit = await activate(single, 'position');
  edit.input.value = 'Updated locally';
  await single.run('saveInlineEdit(activeCellEditor)');
  assert.equal(single.elements.get('applications-body').children.find(row => Number(row.dataset.applicationId) === 8), untouchedRow);
  single.elements.get('status-filter').value = 'Applied';
  await single.run('loadApplications()');
  const status = await activate(single, 'status');
  status.input.value = 'Rejected';
  await single.run('saveInlineEdit(activeCellEditor)');
  assert.equal(single.elements.get('applications-body').children.some(row => Number(row.dataset.applicationId) === 7), false);
}

async function testQuickAdd() {
  const ui = await setup();
  ui.elements.get('quick-company').value = ' Quick Co ';
  ui.elements.get('quick-position').value = ' Intern ';
  await ui.run('quickAddApplication({preventDefault(){}})');
  const post = ui.calls.find(call => call.method === 'POST');
  assert.deepEqual(JSON.parse(post.body), {company_name: 'Quick Co', position: 'Intern', status: 'Applied', applied_date: ui.run('todayLocalDate()')});
  assert.equal(ui.calls.filter(call => call.url.startsWith('/insights?')).length, 2);
  assert.equal(ui.elements.get('quick-company').value, '');
  assert.equal(ui.elements.get('quick-position').value, '');
  assert.deepEqual(ui.calls.filter(call => !call.url.startsWith('/insights?')).slice(-3).map(call => call.url), ['/applications', '/statistics', '/interviews']);
  const failing = await setup();
  failing.elements.get('quick-company').value = 'Preserved';
  failing.elements.get('quick-position').value = 'Role';
  let resolve;
  failing.setFailure(async () => new Promise(finish => { resolve = finish; }));
  const first = failing.run('quickAddApplication({preventDefault(){}})');
  const second = failing.run('quickAddApplication({preventDefault(){}})');
  await flush();
  assert.equal(failing.calls.filter(call => call.method === 'POST').length, 1);
  resolve({ok:false, status:500, json:async()=>({error:'Save failed'})});
  await Promise.all([first,second]);
  assert.equal(failing.elements.get('quick-company').value, 'Preserved');
  assert.equal(failing.elements.get('quick-position').value, 'Role');
  assert.equal(failing.elements.get('quick-add-submit').disabled, false);
  assert.equal(failing.elements.get('quick-add-error').textContent, 'Save failed');
}

async function main() {
  await testEveryField();
  await testKeyboardAndBlur();
  await testFailuresAndDuplicateSaves();
  await testSortAndRowReuse();
  await testQuickAdd();
  console.log('Spreadsheet JavaScript checks passed: inline fields, keyboard/blur, retries, duplicate prevention, sorting, row reuse, filters, and Quick Add (DOM stand-in).');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
