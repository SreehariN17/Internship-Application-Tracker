// Optional JavaScript behavior checks: node tests/test_dashboard_ui.js
// A minimal DOM stand-in exercises logic; this is not a real browser test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag = 'div') {
    this.tag = tag;
    this.tagName = tag.toUpperCase();
    this.className = '';
    this.children = [];
    this.value = '';
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.open = false;
    this.isConnected = true;
    this.dataset = {};
    this.listeners = {};
    this.attributes = {};
    this.classList = {
      add: (...names) => { this.className = [...new Set([...this.className.split(' ').filter(Boolean), ...names])].join(' '); },
      remove: name => { this.className = this.className.split(' ').filter(value => value !== name).join(' '); },
    };
  }
  get childNodes() { return this.children; }
  append(...children) { children.forEach(child => this.insertBefore(child, null)); }
  insertBefore(child, reference) {
    if (child.parent) child.parent.children = child.parent.children.filter(item => item !== child);
    const index = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(index, 0, child);
    child.parent = this;
    child.isConnected = true;
  }
  replaceChildren(...children) { this.children.forEach(child => { child.parent = null; child.isConnected = false; }); this.children = []; this.append(...children); }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  removeEventListener(type, handler) { if (this.listeners[type] === handler) delete this.listeners[type]; }
  focus() { this.focused = true; if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  select() { this.selected = true; }
  click() {
    this.clicked = true;
    if (this.tag === 'a' && this.download && this.ownerDocument) this.ownerDocument.downloads.push({href:this.href, filename:this.download});
    return this.listeners.click?.({preventDefault() {}, stopPropagation() {}});
  }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  reportValidity() { return true; }
  reset() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.listeners.close?.(); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; this.isConnected = false; }
  querySelectorAll(selector) {
    const matches = child => selector.startsWith('.') ? (child.className || '').split(' ').includes(selector.slice(1)) : child.tag === selector;
    return this.children.flatMap(child => [...(matches(child) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
}

const statuses = ['Applied', 'Assessment', 'Interview', 'Offer', 'Rejected', 'Withdrawn'];
function statistics(counts = {}) {
  const by_status = Object.fromEntries(statuses.map(status => [status, counts[status] || 0]));
  return { total_applications: Object.values(by_status).reduce((sum, value) => sum + value, 0), by_status };
}

async function setup({publicDemo = false} = {}) {
  const elements = new Map();
  const document = {
    body: new Element('body'),
    downloads: [],
    getElementById(id) { if (!elements.has(id)) { const element = new Element(); element.ownerDocument = this; elements.set(id, element); } return elements.get(id); },
    createElement(tag) { const element = new Element(tag); element.ownerDocument = this; return element; },
    querySelector(selector) {
      if (publicDemo && selector === '#reset-demo') return this.getElementById('reset-demo');
      if (publicDemo && selector === 'meta[name="hosted-csrf-token"]') return {content:'fictional-public-csrf'};
      const match = selector.match(/^\.edit-application\[data-application-id="(\d+)"\]$/);
      return match ? this.getElementById('applications-body').querySelectorAll('.edit-application')
        .find(button => Number(button.dataset.applicationId) === Number(match[1])) ?? null : null;
    },
  };
  document.getElementById('application-form').reset = () => {
    for (const id of ['company-name', 'position', 'notes', 'applied-date', 'job-posting-url', 'application-portal-url']) {
      document.getElementById(id).value = '';
    }
    document.getElementById('status').value = 'Applied';
  };
  document.getElementById('quick-add-form').reset = () => {
    document.getElementById('quick-company').value = '';
    document.getElementById('quick-position').value = '';
  };
  for (const id of ['quick-company', 'quick-position', 'quick-add-submit', 'quick-add-error']) document.getElementById(id);
  document.getElementById('import-source-form').reset = () => {
    document.getElementById('import-file').files = [];
    document.getElementById('import-paste').value = '';
  };
  const application = { id: 7, company_name: 'Example', position: 'Intern', status: 'Applied', applied_date: '2026-11-29', notes: 'Keep notes',
    job_posting_url: 'https://example.com/job', application_portal_url: 'https://example.com/portal',
    email_links: [{ label: 'Invitation', url: 'https://example.com/email/1' }, { label: 'Recruiter', url: 'https://example.com/email/2' }] };
  let currentStatistics = statistics({ Applied: 1 });
  let records = [application];
  let failure = null;
  const calls = [];
  const storage = new Map();
  const context = vm.createContext({ document, Date, Error, TypeError, URL, URLSearchParams, Intl, Blob, TextDecoder,
    window: {location: {reloadCount:0, reload() {this.reloadCount += 1;}}},
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)},
    FormData: class {
      get(name) {
        // Match the browser: disabled fieldsets are excluded from FormData.
        if (document.getElementById('form-fields').disabled) return null;
        const ids = { company_name: 'company-name', position: 'position', status: 'status', applied_date: 'applied-date', notes: 'notes' };
        return document.getElementById(ids[name]).value;
      }
    },
    fetch: async (url, options = {}) => {
      calls.push({ url, ...options });
      if (failure) return failure(url, options);
      if (options.method === 'PATCH') Object.assign(application, JSON.parse(options.body));
      const requested = new URL(url, 'http://localhost');
      const status = requested.searchParams.get('status');
      const body = url.startsWith('/insights?') ? {applications_this_week: 1, total_applications: records.length, current_interview_percent: 0, current_offer_percent: 0, weekly_activity: Array.from({length:8}, (_,index) => ({week_start:'2026-11-23', count:index === 7 ? 1 : 0, current:index === 7})), suggestions:[]} : url === '/interviews' ? {interviews: []} : url === '/statistics' ? currentStatistics : url === '/applications/7' ? { application }
        : { applications: status ? records.filter(record => record.status === status) : records };
      return { ok: true, json: async () => body };
    },
  });
  const run = code => vm.runInContext(code, context);
  run(fs.readFileSync('static/spreadsheet.js', 'utf8'));
  run(fs.readFileSync('static/script.js', 'utf8'));
  run(fs.readFileSync('static/management.js', 'utf8'));
  run(fs.readFileSync('static/transfer.js', 'utf8'));
  run(fs.readFileSync('static/insights.js', 'utf8'));
  await new Promise(resolve => setImmediate(resolve));
  return { run, elements, calls, document, application, storage, setApplications(value) { records = value; }, setStatistics(value) { currentStatistics = value; }, setFailure(value) { failure = value; } };
}

async function main() {
  const ui = await setup();
  assert.equal(ui.elements.get('stat-total').textContent, 1);
  assert.equal(ui.elements.get('stat-interview').textContent, 0);
  assert.equal(ui.elements.get('statistics-content').hidden, false);
  const editCell = ui.run('createEditCell({id:7,company_name:"Example"})');
  assert.equal(editCell.children[0].textContent, 'Edit');
  assert.equal(editCell.children[0].attributes['aria-controls'], 'application-dialog');
  await ui.run('openEditDialog(7, addButton)');
  assert.equal(ui.elements.get('dialog-title').textContent, 'Edit Application');
  assert.equal(ui.elements.get('company-name').value, 'Example');
  assert.equal(ui.elements.get('notes').value, 'Keep notes');
  assert.equal(ui.elements.get('job-posting-url').value, 'https://example.com/job');
  assert.equal(ui.elements.get('application-portal-url').value, 'https://example.com/portal');
  assert.equal(ui.elements.get('email-link-rows').children.length, 2);
  assert.equal(ui.elements.get('email-link-rows').children[0].querySelector('.email-label').value, 'Invitation');
  ui.elements.get('position').value = 'Backend Intern';
  ui.elements.get('status').value = 'Interview';
  const callsBeforeSave = ui.calls.length;
  await ui.run('submitApplication({preventDefault(){}})');
  const afterSave = ui.calls.slice(callsBeforeSave).filter(call => !call.url.startsWith('/insights?'));
  assert.deepEqual(afterSave.map(call => [call.url, call.method || 'GET']), [
    ['/applications/7', 'PATCH'], ['/applications', 'GET'], ['/statistics', 'GET'], ['/interviews', 'GET'],
  ]);
  assert.deepEqual(JSON.parse(afterSave[0].body), { position: 'Backend Intern', status: 'Interview' });
  assert.equal(ui.elements.get('application-dialog').open, false);
  assert.match(ui.elements.get('success-notification').textContent, /updated/);
  assert.equal(ui.document.activeElement.textContent, 'Edit');
  assert.equal(Number(ui.document.activeElement.dataset.applicationId), 7);

  await ui.run('openEditDialog(7, addButton)');
  ui.elements.get('position').value = 'Preserve unsaved input';
  ui.setFailure(async () => ({ ok: false, json: async () => ({ error: 'Backend rejected save' }) }));
  await ui.run('submitApplication({preventDefault(){}})');
  assert.equal(ui.elements.get('position').value, 'Preserve unsaved input');
  assert.equal(ui.elements.get('application-dialog').open, true);
  assert.equal(ui.elements.get('form-error').textContent, 'Backend rejected save');
  assert.equal(ui.elements.get('submit-application').disabled, false);
  const callsBeforeCancel = ui.calls.length;
  ui.run('closeApplicationDialog()');
  assert.equal(ui.calls.length, callsBeforeCancel);

  // Resource-only edits send the entire changed email array, and no basic fields.
  ui.setFailure(null);
  await ui.run('openEditDialog(7, addButton)');
  const rows = ui.elements.get('email-link-rows');
  ui.elements.get('job-posting-url').value = '';
  ui.elements.get('application-portal-url').value = 'https://example.org/new-portal';
  rows.children[0].querySelector('.email-label').value = 'Updated invitation';
  rows.children[1].querySelector('button').listeners.click();
  ui.run('addEmailRow()');
  rows.children[1].querySelector('.email-label').value = 'New message';
  rows.children[1].querySelector('.email-url').value = 'https://example.org/new-email';
  const expectedEmails = [
    { label: 'Updated invitation', url: 'https://example.com/email/1' },
    { label: 'New message', url: 'https://example.org/new-email' },
  ];
  await ui.run('submitApplication({preventDefault(){}})');
  const resourcePatch = ui.calls.filter(call => call.method === 'PATCH').at(-1);
  assert.deepEqual(JSON.parse(resourcePatch.body), {
    job_posting_url: null, application_portal_url: 'https://example.org/new-portal', email_links: expectedEmails,
  });
  assert.equal(rows.children.length, 0);
  await ui.run('openEditDialog(7, addButton)');
  for (const row of [...rows.children]) row.querySelector('button').listeners.click();
  ui.elements.get('application-portal-url').value = '';
  await ui.run('submitApplication({preventDefault(){}})');
  assert.deepEqual(JSON.parse(ui.calls.filter(call => call.method === 'PATCH').at(-1).body), { email_links: [], application_portal_url: null });

  // No changes means no PATCH, including no unnecessary email replacement.
  await ui.run('openEditDialog(7, addButton)');
  const beforeUnchangedSave = ui.calls.length;
  await ui.run('submitApplication({preventDefault(){}})');
  assert.equal(ui.calls.length, beforeUnchangedSave);

  await ui.run('openEditDialog(7, addButton)');
  ui.run('addEmailRow()');
  rows.children[0].querySelector('.email-label').value = 'Incomplete';
  const beforeInvalidSave = ui.calls.length;
  await ui.run('submitApplication({preventDefault(){}})');
  assert.equal(ui.calls.length, beforeInvalidSave);
  assert.equal(ui.elements.get('application-dialog').open, true);
  assert.match(ui.elements.get('form-error').textContent, /Each email link/);
  rows.children[0].querySelector('.email-url').value = 'https://example.org/email';
  ui.setFailure(async () => ({ ok: false, json: async () => ({ error: 'Resource save failed' }) }));
  await ui.run('submitApplication({preventDefault(){}})');
  assert.equal(rows.children[0].querySelector('.email-label').value, 'Incomplete');
  assert.equal(rows.children[0].querySelector('.email-url').value, 'https://example.org/email');
  ui.run('closeApplicationDialog()');

  // New applications use POST and refresh both independent API reads.
  ui.setFailure(null);
  ui.run('openApplicationDialog()');
  assert.equal(rows.children.length, 0);
  assert.equal(ui.elements.get('job-posting-url').value, '');
  assert.equal(ui.elements.get('application-portal-url').value, '');
  ui.elements.get('company-name').value = 'New Company';
  ui.elements.get('position').value = 'New Internship';
  const beforeCreate = ui.calls.length;
  await ui.run('submitApplication({preventDefault(){}})');
  assert.deepEqual(ui.calls.slice(beforeCreate).filter(call => !call.url.startsWith('/insights?')).map(call => [call.url, call.method || 'GET']), [
    ['/applications', 'POST'], ['/applications', 'GET'], ['/statistics', 'GET'], ['/interviews', 'GET'],
  ]);

  ui.setFailure(null);
  ui.setStatistics(statistics());
  await ui.run('loadStatistics()');
  assert.equal(ui.elements.get('stat-total').textContent, 0);
  assert.equal(ui.elements.get('meter-interview').value, 0);
  assert.equal(ui.elements.get('meter-interview').max, 1);
  assert.equal(ui.elements.get('count-interview').textContent, '0 · 0%');
  ui.setStatistics(statistics({ Applied: 1, Interview: 2, Offer: 1 }));
  await ui.run('loadStatistics()');
  assert.equal(ui.elements.get('stat-total').textContent, 4);
  assert.equal(ui.elements.get('stat-interview').textContent, 2);
  assert.equal(ui.elements.get('meter-interview').value, 2);
  assert.equal(ui.elements.get('count-interview').textContent, '2 · 50%');
  ui.setFailure(async () => { throw new TypeError('network'); });
  await ui.run('loadStatistics()');
  assert.equal(ui.elements.get('statistics-content').hidden, true);
  assert.match(ui.elements.get('statistics-message').textContent, /couldn’t load statistics/);
  assert.equal(ui.elements.get('statistics-panel').attributes['aria-busy'], 'false');

  const duplicate = await setup();
  await duplicate.run('openEditDialog(7, addButton)');
  duplicate.elements.get('notes').value = 'Changed';
  let finishSave;
  duplicate.setFailure(async (url, options) => {
    if (options.method === 'PATCH') return new Promise(resolve => { finishSave = resolve; });
    return { ok: true, json: async () => url === '/statistics' ? statistics({Applied: 1}) : {applications: []} };
  });
  const pendingSave = duplicate.run('submitApplication({preventDefault(){}})');
  assert.equal(duplicate.elements.get('submit-application').disabled, true);
  await duplicate.run('submitApplication({preventDefault(){}})');
  assert.equal(duplicate.calls.filter(call => call.method === 'PATCH').length, 1);
  finishSave({ok: true});
  await pendingSave;

  // Ignore a GET that finishes after its edit dialog was canceled.
  const canceledLoad = await setup();
  let finishLoad;
  canceledLoad.setFailure(async () => new Promise(resolve => { finishLoad = resolve; }));
  const pendingLoad = canceledLoad.run('openEditDialog(7, addButton)');
  canceledLoad.run('closeApplicationDialog()');
  finishLoad({ok: true, json: async () => ({application: canceledLoad.application})});
  await pendingLoad;
  assert.equal(canceledLoad.elements.get('application-dialog').open, false);
  assert.equal(canceledLoad.elements.get('email-link-rows').children.length, 0);
  assert.equal(canceledLoad.calls.some(call => call.method === 'PATCH'), false);
  await testHostedRequestHeaders();
  await testSearchAndFilters();
  console.log('Dashboard JavaScript behavior checks passed (DOM stand-in; no browser interaction).');
}

async function testSearchAndFilters() {
  const ui = await setup();
  const records = statuses.map((status, index) => ({
    ...ui.application, id: 20 - index, status,
    company_name: index < 2 ? 'Acme Labs' : 'Example ' + index,
    position: index % 2 ? 'Design Intern' : 'Backend Engineer',
  }));
  ui.setApplications(records);
  ui.setStatistics(statistics(Object.fromEntries(statuses.map(status => [status, 1]))));
  await ui.run('loadApplications()');
  await ui.run('loadStatistics()');
  const visibleIds = () => ui.elements.get('applications-body').children.map(row => row.children.at(-1).children[0].dataset.applicationId);
  assert.deepEqual(visibleIds(), records.map(record => record.id));
  assert.equal(ui.elements.get('results-count').textContent, 'Showing 6 of 6 applications');
  const beforeTyping = ui.calls.length;
  ui.elements.get('application-search').value = '  aCmE  ';
  ui.elements.get('application-search').listeners.input();
  assert.deepEqual(visibleIds(), [20, 19]);
  assert.equal(ui.calls.length, beforeTyping); // Text search is frontend-only.
  ui.elements.get('application-search').value = 'END eng';
  ui.elements.get('application-search').listeners.input();
  assert.deepEqual(visibleIds(), [20, 18, 16]);
  ui.elements.get('application-search').value = '';
  const globalReads = ui.calls.filter(call => call.url === '/statistics').length;
  for (const status of statuses) {
    ui.elements.get('status-filter').value = status;
    await ui.elements.get('status-filter').listeners.change();
    assert.deepEqual(visibleIds(), [records.find(record => record.status === status).id]);
    assert.ok(ui.calls.some(call => call.url === '/applications?status=' + status));
    assert.equal(ui.elements.get('results-count').textContent, 'Showing 1 of 6 applications');
    assert.equal(ui.elements.get('stat-total').textContent, 6);
  }
  assert.equal(ui.calls.filter(call => call.url === '/statistics').length, globalReads);
  ui.elements.get('status-filter').value = 'Assessment';
  ui.elements.get('application-search').value = 'acme';
  await ui.run('loadApplications()');
  assert.deepEqual(visibleIds(), [19]);
  ui.elements.get('application-search').value = 'no such job';
  ui.elements.get('application-search').listeners.input();
  assert.equal(ui.elements.get('no-matches-state').hidden, false);
  assert.equal(ui.elements.get('empty-state').hidden, true);
  assert.equal(ui.elements.get('results-count').textContent, 'Showing 0 of 6 applications');
  ui.elements.get('clear-filters').listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.elements.get('application-search').value, '');
  assert.equal(ui.elements.get('status-filter').value, '');
  assert.deepEqual(visibleIds(), records.map(record => record.id));
  ui.setApplications([]);
  await ui.run('loadApplications()');
  assert.equal(ui.elements.get('empty-state').hidden, false);
  assert.equal(ui.elements.get('no-matches-state').hidden, true);
  assert.equal(ui.elements.get('results-count').textContent, 'Showing 0 of 0 applications');

  const saved = await setup();
  saved.elements.get('status-filter').value = 'Applied';
  saved.elements.get('application-search').value = ' exAMPle ';
  await saved.run('loadApplications()');
  await saved.run('openEditDialog(7, addButton)');
  saved.elements.get('position').value = 'Edited role';
  await saved.run('submitApplication({preventDefault(){}})');
  assert.equal(saved.elements.get('status-filter').value, 'Applied');
  assert.equal(saved.elements.get('application-search').value, ' exAMPle ');
  assert.equal(saved.elements.get('results-count').textContent, 'Showing 1 of 1 applications');
  await saved.run('openEditDialog(7, addButton)');
  saved.elements.get('status').value = 'Offer';
  await saved.run('submitApplication({preventDefault(){}})');
  assert.equal(saved.elements.get('status-filter').value, 'Applied');
  assert.equal(saved.elements.get('results-count').textContent, 'Showing 0 of 1 applications');
  assert.equal(saved.elements.get('no-matches-state').hidden, false);
  saved.run('openApplicationDialog()');
  saved.elements.get('company-name').value = 'Created';
  saved.elements.get('position').value = 'Intern';
  await saved.run('submitApplication({preventDefault(){}})');
  assert.equal(saved.elements.get('status-filter').value, 'Applied');
  assert.equal(saved.elements.get('application-search').value, ' exAMPle ');
  assert.equal(saved.calls.at(-3).url, '/statistics');
  assert.equal(saved.calls.at(-2).url, '/interviews');

  // Old responses (including failures) cannot replace the latest selected status.
  const race = await setup();
  let finishOld;
  race.setFailure(async url => {
    if (url.endsWith('status=Applied')) return new Promise(resolve => { finishOld = resolve; });
    return {ok: true, json: async () => ({applications: url.includes('?') ? [records[3]] : records})};
  });
  race.elements.get('status-filter').value = 'Applied';
  const pending = race.run('loadApplications()');
  assert.equal(race.elements.get('loading-state').hidden, false);
  race.elements.get('application-search').listeners.input();
  assert.equal(race.elements.get('loading-state').hidden, false);
  race.elements.get('status-filter').value = 'Offer';
  await race.run('loadApplications()');
  finishOld({ok: true, json: async () => ({applications: [records[0]]})});
  await pending;
  assert.equal(race.elements.get('applications-body').children[0].children.at(-1).children[0].dataset.applicationId, records[3].id);
  race.setFailure(async () => ({ok: false}));
  await race.run('loadApplications()');
  race.elements.get('application-search').listeners.input();
  assert.equal(race.elements.get('error-state').hidden, false);
  assert.equal(race.elements.get('results-count').hidden, true);
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { setup, Element, statistics };

async function testHostedRequestHeaders() {
  const ui = await setup();
  assert.equal(Object.keys(ui.run('csrfHeaders()')).length,0);
  const previous = ui.document.querySelector.bind(ui.document);
  ui.document.querySelector = selector => selector === 'meta[name="hosted-csrf-token"]'
    ? {content:'fictional-test-csrf-token'} : previous(selector);
  assert.equal(ui.run('csrfHeaders()["X-CSRF-Token"]'),'fictional-test-csrf-token');
  ui.run('openApplicationDialog()');
  ui.elements.get('company-name').value='Fictional Hosted';
  ui.elements.get('position').value='Intern';
  await ui.run('submitApplication({preventDefault(){}})');
  assert.equal(ui.calls.find(call=>call.url==='/applications' && call.method==='POST').headers['X-CSRF-Token'],'fictional-test-csrf-token');
  await ui.run('openEditDialog(7, addButton)');
  ui.elements.get('position').value='Hosted Backend Intern';
  await ui.run('submitApplication({preventDefault(){}})');
  assert.equal(ui.calls.find(call=>call.method==='PATCH').headers['X-CSRF-Token'],'fictional-test-csrf-token');
  await ui.run('managementRequest("/applications/7", {method:"DELETE"})');
  assert.equal(ui.calls.at(-1).headers['X-CSRF-Token'],'fictional-test-csrf-token');
  await ui.run('managementRequest("/applications/import/preview", {method:"POST", body:"{}"})');
  assert.equal(ui.calls.at(-1).headers['X-CSRF-Token'],'fictional-test-csrf-token');
  ui.setFailure(async()=>({ok:true,blob:async()=>new Blob(['fictional csv'])}));
  ui.document.getElementById('export-scope').value='all';
  await ui.run('exportSpreadsheet()');
  assert.equal(ui.calls.at(-1).url,'/applications/export');
  assert.equal(ui.calls.at(-1).headers['X-CSRF-Token'],'fictional-test-csrf-token');
}
