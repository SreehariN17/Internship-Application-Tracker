// Logic coverage using the existing DOM stand-in, not real browser automation.
const assert = require('node:assert/strict');
const {setup} = require('./test_dashboard_ui.js');
const event = {preventDefault(){}};
const result = (count = 3, suggestions = []) => ({applications_this_week:count,total_applications:10,
  current_interview_percent:20,current_offer_percent:10,
  weekly_activity:Array.from({length:8}, (_,index)=>({week_start:'2026-11-23', count:index===7?count:0,current:index===7})),suggestions});
const response = body => ({ok:true,json:async()=>body});
async function main() {
  const ui = await setup();
  assert.equal(ui.elements.get('weekly-goal').value, 10);
  assert.equal(ui.elements.get('insights-content').hidden, false);
  for (const value of ['', '0', '101', '1.5', '-2', 'abc']) assert.equal(ui.run(`validWeeklyGoal(${JSON.stringify(value)})`), false);
  for (const value of ['1','10','100']) assert.equal(ui.run(`validWeeklyGoal(${JSON.stringify(value)})`), true);
  ui.elements.get('weekly-goal').value = '3';
  ui.elements.get('goal-form').listeners.submit(event);
  assert.equal(ui.storage.get('scarlettrack.weeklyGoal'), '3');
  assert.match(ui.elements.get('weekly-remaining').textContent, /2 applications remaining/);
  ui.run('careerInsights.applications_this_week = 5; renderWeeklyGoal()');
  assert.equal(ui.elements.get('weekly-progress').value, 3);
  assert.match(ui.elements.get('weekly-remaining').textContent, /Goal reached! 2 beyond/);
  ui.run('localStorage.setItem = () => {throw new Error("blocked");}');
  ui.elements.get('weekly-goal').value='4'; ui.elements.get('goal-form').listeners.submit(event);
  assert.equal(ui.run('weeklyGoal'),4);
  assert.match(ui.elements.get('goal-error').textContent,/session/);
  // Re-executing the saved preference logic models a reload without sharing server state.
  ui.run('weeklyGoal = 10; const storedGoal = localStorage.getItem(goalKey); if (validWeeklyGoal(storedGoal)) weeklyGoal = Number(storedGoal)');
  assert.equal(ui.run('weeklyGoal'), 3);
  ui.elements.get('weekly-goal').value='0'; ui.elements.get('goal-form').listeners.submit(event);
  assert.equal(ui.run('weeklyGoal'),3);
  assert.match(ui.elements.get('goal-error').textContent,/whole number/);
  for (const weeks of ['4','6','8']) {
    ui.elements.get('activity-weeks').value=weeks; ui.elements.get('activity-weeks').listeners.change();
    assert.equal(ui.elements.get('activity-chart').children.length,Number(weeks));
    assert.match(ui.elements.get('activity-chart').children.at(-1).children[0].textContent,/in progress/);
    assert.equal(ui.elements.get('activity-chart').children[0].children.at(-1).textContent,'0');
  }
  const suggestions = Array.from({length:7},(_,index)=>({application_id:7,kind:'follow_up',company_name:'<img onerror=bad>',position:'Intern',days_since_applying:14+index}));
  ui.setFailure(async()=>response(result(3,suggestions)));
  await ui.run('loadInsights()');
  assert.equal(ui.elements.get('attention-list').children.length,5);
  assert.equal(ui.elements.get('attention-list').children[0].children[0].textContent,'<img onerror=bad> · Intern');
  ui.elements.get('attention-more').listeners.click();
  assert.equal(ui.elements.get('attention-list').children.length,7);
  ui.elements.get('attention-more').listeners.click();
  assert.equal(ui.elements.get('attention-list').children.length,5);
  assert.match(ui.elements.get('insights-percentages').textContent,/all 10 tracked applications/);
  assert.match(ui.elements.get('insights-percentages').textContent,/not historical/);
  // An active filter is never included in the global endpoint request.
  ui.elements.get('status-filter').value='Offer';
  await ui.run('loadInsights()');
  const url = new URL(ui.calls.at(-1).url,'http://localhost');
  assert.equal(url.searchParams.has('status'),false);
  assert.equal(url.searchParams.get('local_date'),ui.run('todayLocalDate()'));
  // Failed responses hide stale content; retry remains independent of the table.
  ui.setFailure(async()=>{throw new Error('offline');});
  await ui.run('loadInsights()');
  assert.equal(ui.elements.get('insights-content').hidden,true);
  assert.match(ui.elements.get('insights-message').textContent,/Retry/);
  // A late response cannot overwrite a newer result.
  let finishOld;
  ui.setFailure(async()=>new Promise(resolve=>{finishOld=resolve;}));
  const old = ui.run('loadInsights()');
  ui.setFailure(async()=>response(result(9)));
  await ui.run('loadInsights()');
  finishOld(response(result(2))); await old;
  assert.equal(ui.run('careerInsights.applications_this_week'),9);
  assert.equal(ui.elements.get('attention-empty').hidden,false);
  // Existing save workflows refresh insights; no table-filter changes.
  const saves = await setup();
  saves.run('openApplicationDialog()');
  saves.elements.get('company-name').value='New'; saves.elements.get('position').value='Intern';
  let before=saves.calls.filter(call=>call.url.startsWith('/insights?')).length;
  await saves.run('submitApplication({preventDefault(){}})');
  assert.equal(saves.calls.filter(call=>call.url.startsWith('/insights?')).length,before+1);
  await saves.run('openEditDialog(7, addButton)'); saves.elements.get('applied-date').value='2026-11-30';
  before=saves.calls.filter(call=>call.url.startsWith('/insights?')).length;
  await saves.run('submitApplication({preventDefault(){}})');
  assert.equal(saves.calls.filter(call=>call.url.startsWith('/insights?')).length,before+1);
  // Filtered-out applications open directly without clearing filters.
  saves.elements.get('status-filter').value='Offer';
  await saves.run('openInsightApplication({application_id:7,kind:"follow_up"}, addButton)');
  assert.equal(saves.elements.get('status-filter').value,'Offer');
  assert.equal(saves.elements.get('application-dialog').open,true);
  console.log('Career insights JavaScript checks passed (DOM stand-in).');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
