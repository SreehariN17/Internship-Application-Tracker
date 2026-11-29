// Optional JavaScript behavior checks: node tests/test_dashboard_ui.js
// A minimal DOM stand-in exercises logic; this is not a real browser test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
  constructor(tag = 'div') {
    this.tag = tag;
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
    this.classList = { add() {} };
  }
  append(...children) { children.forEach(child => { child.parent = this; this.children.push(child); }); }
  replaceChildren() { this.children = []; }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  focus() { this.focused = true; }
  reportValidity() { return true; }
  reset() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.listeners.close?.(); }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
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

async function setup() {
  const elements = new Map();
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); },
    querySelector() { return null; },
  };
  document.getElementById('application-form').reset = () => {
    for (const id of ['company-name', 'position', 'notes', 'applied-date', 'job-posting-url', 'application-portal-url']) {
      document.getElementById(id).value = '';
    }
    document.getElementById('status').value = 'Applied';
  };
  const application = { id: 7, company_name: 'Example', position: 'Intern', status: 'Applied', applied_date: '2026-11-29', notes: 'Keep notes',
    job_posting_url: 'https://example.com/job', application_portal_url: 'https://example.com/portal',
    email_links: [{ label: 'Invitation', url: 'https://example.com/email/1' }, { label: 'Recruiter', url: 'https://example.com/email/2' }] };
  let currentStatistics = statistics({ Applied: 1 });
  let failure = null;
  const calls = [];
  const context = vm.createContext({ document, Date, Error, TypeError, URL,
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
      const body = url === '/statistics' ? currentStatistics : url === '/applications/7' ? { application } : { applications: [application] };
      return { ok: true, json: async () => body };
    },
  });
  const run = code => vm.runInContext(code, context);
  run(fs.readFileSync('static/script.js', 'utf8'));
  await new Promise(resolve => setImmediate(resolve));
  return { run, elements, calls, document, application, setStatistics(value) { currentStatistics = value; }, setFailure(value) { failure = value; } };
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
  const afterSave = ui.calls.slice(callsBeforeSave);
  assert.deepEqual(afterSave.map(call => [call.url, call.method || 'GET']), [
    ['/applications/7', 'PATCH'], ['/applications', 'GET'], ['/statistics', 'GET'],
  ]);
  assert.deepEqual(JSON.parse(afterSave[0].body), { position: 'Backend Intern', status: 'Interview' });
  assert.equal(ui.elements.get('application-dialog').open, false);
  assert.match(ui.elements.get('success-notification').textContent, /updated/);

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
  assert.deepEqual(ui.calls.slice(beforeCreate).map(call => [call.url, call.method || 'GET']), [
    ['/applications', 'POST'], ['/applications', 'GET'], ['/statistics', 'GET'],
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
  console.log('Dashboard JavaScript behavior checks passed (DOM stand-in; no browser interaction).');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
