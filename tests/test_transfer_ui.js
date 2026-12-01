// Transfer workflow tests use the same DOM stand-in, not a real browser.
const assert = require('node:assert/strict');
const {setup, statistics} = require('./test_dashboard_ui.js');
const event = () => ({preventDefault() {}});
const response = body => ({ok:true, status:200, json:async()=>body});
const fields = ['company_name','position','status','applied_date','notes','job_posting_url','application_portal_url'];
function previewFixture() {
  const application = {company_name:'Imported', position:'Intern', status:'Applied', applied_date:'2026-11-30', notes:'Hello', job_posting_url:null, application_portal_url:null};
  return {headers:['Employer','Role','Comments'], mapping:Object.fromEntries(fields.map(field=>[field, field==='company_name'?0:field==='position'?1:field==='notes'?2:null])),
    summary:{total:3,valid:2,invalid:1,duplicates:1,defaulted:3}, rows:[
      {row:2,application,valid:true,errors:[],defaults:['status','applied_date'],duplicate:false,duplicate_sources:[]},
      {row:3,application,valid:true,errors:[],defaults:['status','applied_date'],duplicate:true,duplicate_sources:['database']},
      {row:4,application:{...application,position:''},valid:false,errors:['position is required'],defaults:['status','applied_date'],duplicate:false,duplicate_sources:[]},
    ]};
}

async function main() {
  const ui = await setup();
  let imported = false;
  let failCommit = false;
  ui.setFailure(async (url, options) => {
    if (url === '/applications/import/preview') return response(previewFixture());
    if (url === '/applications/import') {
      if (failCommit) return {ok:false,status:500,json:async()=>({error:'Import failed safely'})};
      imported = true;
      return response({imported:1,skipped:2,imported_ids:[20]});
    }
    if (url === '/statistics') return response(statistics({Applied: imported ? 2 : 1}));
    if (url.startsWith('/insights?')) return response({applications_this_week:imported?2:1,total_applications:imported?2:1,current_interview_percent:0,current_offer_percent:0,weekly_activity:[],suggestions:[]});
    if (url === '/interviews') return response({interviews:[]});
    return response({applications:url.includes('?')?[]: imported?[ui.application,{...ui.application,id:20,company_name:'Imported'}]:[ui.application]});
  });
  await ui.run('openImportDialog()');
  assert.equal(ui.elements.get('import-dialog').open, true);
  assert.equal(ui.elements.get('import-confirm').disabled, true);
  assert.match(ui.elements.get('import-template').href, /local_date=/);
  ui.elements.get('import-format').value = 'tsv';
  ui.elements.get('import-format').listeners.change();
  const source = 'Employer\tRole\tComments\nImported\tIntern\t"Hello\nWorld"';
  ui.elements.get('import-paste').value = source;
  await ui.run('previewSpreadsheet({preventDefault(){}})');
  const previewCall = ui.calls.find(call=>call.url === '/applications/import/preview');
  assert.equal(JSON.parse(previewCall.body).format, 'tsv');
  assert.equal(JSON.parse(previewCall.body).text, source);
  assert.equal(ui.calls.some(call=>call.url === '/applications/import'), false);
  assert.equal(ui.elements.get('import-preview-section').hidden, false);
  assert.match(ui.elements.get('import-summary').textContent, /Potential duplicates: 1/);
  assert.deepEqual(Array.from(ui.run('selectedImportRows()')), [2]);
  let checkboxes = ui.elements.get('import-preview-body').querySelectorAll('input');
  assert.equal(checkboxes[1].disabled, true);
  assert.equal(checkboxes[2].disabled, true);
  // Explicit inclusion enables only valid duplicates; unrelated user choices stay intact.
  checkboxes[0].checked = false;
  ui.elements.get('import-include-duplicates').checked = true;
  ui.elements.get('import-include-duplicates').listeners.change();
  assert.deepEqual(Array.from(ui.run('selectedImportRows()')), [3]);
  ui.elements.get('import-include-duplicates').checked = false;
  ui.elements.get('import-include-duplicates').listeners.change();
  checkboxes[0].checked = true;
  checkboxes[0].listeners.change();
  assert.equal(ui.elements.get('import-confirm').disabled, false);
  ui.elements.get('import-cancel').listeners.click();
  assert.equal(ui.calls.some(call=>call.url === '/applications/import'), false);

  await ui.run('openImportDialog()');
  ui.elements.get('import-format').value = 'tsv';
  ui.elements.get('import-format').listeners.change();
  ui.elements.get('import-paste').value = source;
  await ui.run('previewSpreadsheet({preventDefault(){}})');
  const mapping = ui.elements.get('import-mapping').children[0].children[1];
  mapping.value = '';
  mapping.listeners.change();
  assert.equal(ui.elements.get('import-confirm').disabled, true);
  await ui.run('commitSpreadsheetImport()');
  assert.equal(ui.calls.some(call=>call.url === '/applications/import'), false);
  await ui.run('previewSpreadsheet({preventDefault(){}})');
  assert.equal(JSON.parse(ui.calls.filter(call=>call.url.endsWith('/preview')).at(-1).body).mapping.company_name, null);
  // The server fixture resets automatic mapping; a real invalid mapping is covered by Python tests.
  failCommit = true;
  await ui.run('commitSpreadsheetImport()');
  assert.equal(ui.elements.get('import-dialog').open, true);
  assert.equal(ui.elements.get('import-paste').value, source);
  assert.equal(ui.elements.get('import-error').textContent, 'Import failed safely');
  assert.equal(ui.elements.get('import-confirm').disabled, false);
  failCommit = false;
  ui.elements.get('status-filter').value = 'Offer';
  ui.elements.get('application-search').value = 'some search';
  const beforeImport = ui.calls.length;
  await ui.run('commitSpreadsheetImport()');
  assert.equal(ui.elements.get('import-dialog').open, false);
  assert.equal(ui.elements.get('status-filter').value, 'Offer');
  assert.equal(ui.elements.get('application-search').value, 'some search');
  assert.ok(ui.calls.slice(beforeImport).some(call=>call.url.startsWith('/insights?')));
  assert.equal(ui.run('careerInsights.applications_this_week'),2);
  assert.ok(ui.calls.slice(beforeImport).some(call=>call.url === '/statistics'));
  assert.ok(ui.calls.slice(beforeImport).some(call=>call.url === '/interviews'));
  assert.match(ui.elements.get('success-notification').textContent, /hidden by active filters/);
  assert.equal(ui.elements.get('import-paste').value, '');

  const upload = await setup();
  upload.setFailure(async()=>response(previewFixture()));
  await upload.run('openImportDialog()');
  const bytes = new TextEncoder().encode('\ufeffEmployer,Role\r\nCafé,Intern\r\n');
  upload.elements.get('import-file').files = [{size:bytes.byteLength,arrayBuffer:async()=>bytes.buffer}];
  await upload.run('previewSpreadsheet({preventDefault(){}})');
  assert.match(JSON.parse(upload.calls.filter(call=>call.url.endsWith('/preview')).at(-1).body).text, /Café/);
  upload.elements.get('import-file').files = [{size:1,arrayBuffer:async()=>new Uint8Array([255]).buffer}];
  await upload.run('previewSpreadsheet({preventDefault(){}})');
  assert.match(upload.elements.get('import-error').textContent, /UTF-8/);
  upload.elements.get('import-file').files = [{size:3*1024*1024}];
  const beforeOversize = upload.calls.length;
  await upload.run('previewSpreadsheet({preventDefault(){}})');
  assert.equal(upload.calls.length, beforeOversize);
  assert.match(upload.elements.get('import-error').textContent, /2 MB/);

  const exportUI = await setup();
  const records = [{...exportUI.application,id:7,company_name:'Zulu'}, {...exportUI.application,id:8,company_name:'Acme'}];
  exportUI.setApplications(records);
  await exportUI.run('loadApplications()');
  await exportUI.elements.get('sort-company_name').listeners.click();
  exportUI.elements.get('status-filter').value = 'Applied';
  await exportUI.run('loadApplications()');
  exportUI.setFailure(async()=>({ok:true,blob:async()=>new Blob(['csv'])}));
  exportUI.document.getElementById('export-scope').value = 'view';
  await exportUI.run('exportSpreadsheet()');
  const viewPayload = JSON.parse(exportUI.calls.filter(call=>call.url === '/applications/export').at(-1).body);
  assert.deepEqual(viewPayload.application_ids, [8,7]);
  assert.equal(exportUI.document.downloads.length, 1);
  assert.equal(exportUI.document.downloads[0].filename, 'scarlettrack-applications-' + exportUI.run('todayLocalDate()') + '.csv');
  exportUI.elements.get('export-scope').value = 'all';
  await exportUI.run('exportSpreadsheet()');
  assert.equal(JSON.parse(exportUI.calls.at(-1).body).application_ids, undefined);

  // A failed inline edit stays visible rather than being replaced by the import dialog.
  const inline = await setup();
  inline.setFailure(async()=>({ok:false,status:400,json:async()=>({error:'Keep editing'})}));
  inline.run('startInlineEdit(findEditableCell(7,"position"), allApplications[0], "position")');
  inline.run('activeCellEditor.input.value = "Unsaved"');
  await inline.run('openImportDialog()');
  assert.equal(inline.elements.get('import-dialog').open, false);
  assert.equal(inline.run('activeCellEditor.input.value'), 'Unsaved');

  const duplicateSubmit = await setup();
  duplicateSubmit.setFailure(async()=>response(previewFixture()));
  await duplicateSubmit.run('openImportDialog()');
  duplicateSubmit.elements.get('import-format').value = 'tsv';
  duplicateSubmit.elements.get('import-paste').value = source;
  await duplicateSubmit.run('previewSpreadsheet({preventDefault(){}})');
  let finish;
  duplicateSubmit.setFailure(async()=>new Promise(resolve=>{finish=resolve;}));
  const pending = duplicateSubmit.run('commitSpreadsheetImport()');
  await duplicateSubmit.run('commitSpreadsheetImport()');
  assert.equal(duplicateSubmit.calls.filter(call=>call.url === '/applications/import').length, 1);
  assert.equal(duplicateSubmit.elements.get('import-cancel').disabled, true);
  finish({ok:false,status:500,json:async()=>({error:'Try again'})});
  await pending;
  assert.equal(duplicateSubmit.elements.get('import-dialog').open, true);
  assert.equal(duplicateSubmit.elements.get('import-confirm').disabled, false);
  console.log('Transfer JavaScript checks passed: preview/cancel, mapping, duplicates, import refresh, filters, upload decoding/limits, ordered exports, and unsaved edit protection (DOM stand-in).');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
