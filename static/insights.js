/* Global, read-only insights remain independent of table filters. */
let insightsRequest = 0;
let careerInsights = null;
let showAllSuggestions = false;
let weeklyGoal = 10;
const goalKey = "scarlettrack.weeklyGoal";
function validWeeklyGoal(value) {
  return /^\d+$/.test(String(value)) && Number(value) >= 1 && Number(value) <= 100;
}
try {
  const saved = localStorage.getItem(goalKey);
  if (validWeeklyGoal(saved)) weeklyGoal = Number(saved);
} catch (error) { /* Browser storage can be unavailable; keep a session goal. */ }

function insightText(tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}
function renderWeeklyGoal() {
  if (!careerInsights) return;
  const count = careerInsights.applications_this_week;
  const progress = document.getElementById("weekly-progress");
  progress.max = weeklyGoal;
  progress.value = Math.min(count, weeklyGoal);
  progress.setAttribute("aria-valuetext", count + " of " + weeklyGoal + " applications");
  document.getElementById("weekly-summary").textContent = count + " applications this week / " + weeklyGoal + " target";
  document.getElementById("weekly-remaining").textContent = count >= weeklyGoal
    ? "Goal reached! " + (count > weeklyGoal ? (count - weeklyGoal) + " beyond your target." : "Keep up the momentum.")
    : (weeklyGoal - count) + " applications remaining this week.";
}
function renderActivity() {
  if (!careerInsights) return;
  const weeks = careerInsights.weekly_activity.slice(-Number(document.getElementById("activity-weeks").value || 8));
  const chart = document.getElementById("activity-chart");
  chart.replaceChildren();
  const maximum = Math.max(1, ...weeks.map(week => week.count));
  for (const week of weeks) {
    // Every bar has visible text: a screen reader doesn't need to interpret shape/color.
    const row = insightText("li", "", "activity-row" + (week.current ? " current-week" : ""));
    row.append(insightText("span", week.week_start.slice(5) + (week.current ? " · This week (in progress)" : "")));
    const bar = document.createElement("progress");
    bar.max = maximum; bar.value = week.count;
    bar.setAttribute("aria-label", "Week of " + week.week_start + ": " + week.count + " applications");
    row.append(bar, insightText("strong", String(week.count)));
    chart.append(row);
  }
}
async function openInsightApplication(item, trigger) {
  if (!await finishInlineEditing()) return;
  // Opening the existing modal works even when a table filter hides this application.
  if (item.kind === "interview") {
    const result = await managementRequest("/applications/" + item.application_id);
    openInterviewManager(result.application, trigger);
  } else await openEditDialog(item.application_id, trigger);
}
function renderAttention() {
  const list = document.getElementById("attention-list");
  list.replaceChildren();
  const suggestions = careerInsights.suggestions;
  for (const item of (showAllSuggestions ? suggestions : suggestions.slice(0, 5))) {
    const row = document.createElement("li");
    row.append(insightText("strong", item.company_name + " · " + item.position));
    const explanation = item.kind === "interview"
      ? "Prepare for " + item.type + " · " + interviewScheduleLabel(item)
      : item.kind === "assessment" ? "Review assessment instructions or important emails. No deadline is recorded."
      : "Consider following up · " + item.days_since_applying + " days since applying.";
    row.append(insightText("p", explanation));
    const button = insightText("button", item.kind === "interview" ? "Manage interviews" : "Open application & resources", "button button-secondary");
    button.type = "button";
    button.addEventListener("click", async () => {
      try { await openInsightApplication(item, button); }
      catch (error) { document.getElementById("insights-message").textContent = managementError(error); }
    });
    row.append(button); list.append(row);
  }
  document.getElementById("attention-empty").hidden = suggestions.length !== 0;
  const more = document.getElementById("attention-more");
  more.hidden = suggestions.length <= 5;
  more.textContent = showAllSuggestions ? "Show less" : "Show more (" + suggestions.length + ")";
  more.setAttribute("aria-expanded", String(showAllSuggestions));
}
function renderInsights() {
  renderWeeklyGoal(); renderActivity(); renderAttention();
  document.getElementById("insights-percentages").textContent =
    careerInsights.current_interview_percent + "% currently Interview · " + careerInsights.current_offer_percent +
    "% currently Offer · Of all " + careerInsights.total_applications + " tracked applications (not historical conversion rates).";
}
async function loadInsights() {
  const sequence = ++insightsRequest;
  const message = document.getElementById("insights-message");
  const content = document.getElementById("insights-content");
  message.textContent = "Loading career insights…";
  content.hidden = true;
  document.getElementById("career-insights").setAttribute("aria-busy", "true");
  try {
    const params = new URLSearchParams({local_date: todayLocalDate(), time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone});
    const result = await managementRequest("/insights?" + params);
    if (sequence !== insightsRequest) return;
    if (!Number.isInteger(result.applications_this_week) || !Array.isArray(result.weekly_activity) || !Array.isArray(result.suggestions)) {
      throw new Error("Invalid insights response.");
    }
    careerInsights = result;
    renderInsights(); content.hidden = false;
    message.textContent = result.total_applications ? "Based on all tracked applications, regardless of filters." : "No applications yet. Add one to start your weekly progress.";
  } catch (error) {
    if (sequence === insightsRequest) message.textContent = "Couldn’t load career insights. Use Retry; your application workspace is still available.";
  } finally {
    if (sequence === insightsRequest) document.getElementById("career-insights").setAttribute("aria-busy", "false");
  }
}
document.getElementById("weekly-goal").value = weeklyGoal;
document.getElementById("goal-form").addEventListener("submit", event => {
  event.preventDefault();
  const input = document.getElementById("weekly-goal");
  const error = document.getElementById("goal-error");
  if (!validWeeklyGoal(input.value)) { error.textContent = "Choose a whole number from 1 to 100."; input.focus(); return; }
  weeklyGoal = Number(input.value); error.textContent = "";
  try { localStorage.setItem(goalKey, String(weeklyGoal)); }
  catch (failure) { error.textContent = "Saved for this session. Browser storage is unavailable."; }
  renderWeeklyGoal();
});
document.getElementById("activity-weeks").addEventListener("change", renderActivity);
document.getElementById("attention-more").addEventListener("click", () => { showAllSuggestions = !showAllSuggestions; renderAttention(); });
document.getElementById("insights-retry").addEventListener("click", loadInsights);
loadInsights();
