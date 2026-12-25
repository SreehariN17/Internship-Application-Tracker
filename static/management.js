"use strict";

// Shared fetch helper: DELETE 204 has no JSON body to parse.
async function managementRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Accept: "application/json", ...csrfHeaders(), ...(options.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    const error = new Error(result.error || "The request failed. Please try again.");
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

function managementError(error) {
  return error instanceof TypeError ? "We couldn’t reach the server. Check your connection and try again." : error.message;
}

function managementNotification(message) {
  notification.textContent = message;
  notification.hidden = false;
}

const confirmationDialog = document.getElementById("confirmation-dialog");
const confirmationCancel = document.getElementById("confirmation-cancel");
const confirmationSubmit = document.getElementById("confirmation-submit");
const confirmationError = document.getElementById("confirmation-error");
let confirmationAction = null;
let confirmationBusy = false;
let confirmationTrigger = null;

function openConfirmation(action, trigger) {
  if (confirmationBusy) return;
  confirmationAction = action;
  confirmationTrigger = trigger;
  document.getElementById("confirmation-title").textContent = action.title;
  document.getElementById("confirmation-description").textContent = action.description;
  confirmationSubmit.textContent = action.button;
  confirmationError.hidden = true;
  confirmationError.textContent = "";
  confirmationDialog.showModal();
  confirmationCancel.focus();
}

function openApplicationDeleteDialog(application, trigger) {
  openConfirmation({
    title: "Delete Application?",
    description: application.company_name + " — " + application.position + ". Deletion is permanent. Associated job posting, portal, and email resource links will also be removed.",
    button: "Delete Application",
    success: "Application deleted successfully.",
    remove: () => managementRequest("/applications/" + application.id, { method: "DELETE" }),
    refresh: async () => {
      await Promise.all([loadApplications(), loadStatistics(), loadUpcomingInterviews(), loadInsights()]);
      addButton.focus();
    },
  }, trigger);
}

async function confirmDeletion() {
  if (confirmationBusy || !confirmationAction) return;
  const action = confirmationAction;
  confirmationBusy = true;
  confirmationSubmit.disabled = true;
  confirmationCancel.disabled = true;
  confirmationDialog.setAttribute("aria-busy", "true");
  confirmationError.hidden = true;
  try {
    await action.remove();
  } catch (error) {
    confirmationError.textContent = error.status === 409
      ? "This application has associated interviews. Remove its interviews using Interviews before deleting the application. No interviews were deleted."
      : error.status === 404 ? "This record no longer exists. Cancel and refresh the page." : managementError(error);
    confirmationError.hidden = false;
    confirmationError.focus();
    return;
  } finally {
    confirmationBusy = false;
    confirmationSubmit.disabled = false;
    confirmationCancel.disabled = false;
    confirmationDialog.setAttribute("aria-busy", "false");
  }
  confirmationDialog.close();
  managementNotification(action.success);
  await action.refresh();
}

confirmationSubmit.addEventListener("click", confirmDeletion);
confirmationCancel.addEventListener("click", () => { if (!confirmationBusy) confirmationDialog.close(); });
confirmationDialog.addEventListener("cancel", event => { if (confirmationBusy) event.preventDefault(); });
confirmationDialog.addEventListener("close", () => {
  if (confirmationTrigger?.isConnected) confirmationTrigger.focus();
});

function newYorkCalendarDate(now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = name => parts.find(item => item.type === name).value;
  return part("year") + "-" + part("month") + "-" + part("day");
}

function upcomingInterviews(interviews, now = new Date(), limit = 5) {
  const today = newYorkCalendarDate(now);
  return interviews.filter(interview => interview.date_only
    ? interview.interview_date >= today
    : Number.isFinite(Date.parse(interview.scheduled_at)) && Date.parse(interview.scheduled_at) >= now.getTime()
  ).sort((first, second) => Date.parse(first.scheduled_at) - Date.parse(second.scheduled_at) || first.id - second.id).slice(0, limit);
}

function interviewScheduleLabel(interview) {
  if (interview.date_only) return interview.interview_date + " · All day (America/New_York)";
  return new Date(interview.scheduled_at).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}

let upcomingRequest = 0;
async function loadUpcomingInterviews() {
  const requestNumber = ++upcomingRequest;
  const panel = document.getElementById("upcoming-panel");
  const message = document.getElementById("upcoming-message");
  const list = document.getElementById("upcoming-list");
  const count = document.getElementById("upcoming-count");
  const nearest = document.getElementById("upcoming-nearest");
  panel.setAttribute("aria-busy", "true");
  message.textContent = "Loading upcoming interviews…";
  count.textContent = "Loading…";
  nearest.textContent = "Loading upcoming interviews…";
  message.hidden = false;
  list.hidden = true;
  try {
    const result = await managementRequest("/interviews");
    if (requestNumber !== upcomingRequest) return;
    if (!Array.isArray(result.interviews)) throw new Error("Unexpected interview response.");
    // The existing global API returns all schedules. Count eligible records before
    // taking five; never treat the displayed slice as the total scheduled count.
    const upcoming = upcomingInterviews(result.interviews, new Date(), Infinity);
    const interviews = upcoming.slice(0, 5);
    count.textContent = upcoming.length + " upcoming";
    nearest.textContent = interviews.length
      ? interviews[0].company_name + " · " + interviewScheduleLabel(interviews[0])
      : "No upcoming interviews";
    list.replaceChildren();
    for (const interview of interviews) {
      const item = document.createElement("li");
      const description = document.createElement("div");
      description.className = "schedule-description";
      const company = document.createElement("strong");
      company.textContent = interview.company_name + " — " + interview.position;
      const schedule = document.createElement("p");
      schedule.textContent = interview.type + " · " + interviewScheduleLabel(interview);
      description.append(company, schedule);
      item.append(description);
      list.append(item);
    }
    list.hidden = !interviews.length;
    message.textContent = interviews.length ? "Showing the next " + interviews.length + " upcoming interviews · All applications, independent of filters." : "No upcoming interviews. Add a schedule using an application’s Interviews button.";
    message.hidden = false;
  } catch (error) {
    if (requestNumber === upcomingRequest) {
      message.textContent = "Couldn’t load upcoming interviews. Refresh to try again.";
      nearest.textContent = message.textContent;
      count.textContent = "Unavailable";
    }
  } finally {
    if (requestNumber === upcomingRequest) panel.setAttribute("aria-busy", "false");
  }
}

const interviewDialog = document.getElementById("interview-dialog");
const interviewList = document.getElementById("interview-list");
const interviewForm = document.getElementById("interview-form");
const interviewError = document.getElementById("interview-error");
let interviewApplication = null;
let selectedInterview = null;
let originalInterviewFields = null;
let interviewBusy = false;
let interviewLoading = false;
let interviewRequest = 0;
let interviewTrigger = null;

function showInterviewError(error) {
  interviewError.textContent = managementError(error);
  interviewError.hidden = false;
  interviewError.focus();
}

async function openInterviewManager(application, trigger) {
  interviewApplication = application;
  interviewTrigger = trigger;
  interviewForm.hidden = true;
  interviewError.hidden = true;
  document.getElementById("interview-application").textContent = application.company_name + " — " + application.position;
  interviewDialog.showModal();
  document.getElementById("interview-close").focus();
  await loadApplicationInterviews();
}

async function loadApplicationInterviews() {
  const requestNumber = ++interviewRequest;
  const applicationId = interviewApplication.id;
  const message = document.getElementById("interview-message");
  interviewLoading = true;
  document.getElementById("interview-add").disabled = true;
  interviewDialog.setAttribute("aria-busy", "true");
  interviewList.replaceChildren();
  message.textContent = "Loading interviews…";
  try {
    const result = await managementRequest("/applications/" + applicationId + "/interviews");
    if (requestNumber !== interviewRequest || !interviewDialog.open) return;
    if (!Array.isArray(result.interviews)) throw new Error("Unexpected interview response.");
    for (const interview of result.interviews) {
      const item = document.createElement("li");
      const description = document.createElement("div");
      description.className = "schedule-description";
      const type = document.createElement("strong");
      type.textContent = interview.type;
      const date = document.createElement("p");
      date.textContent = interviewScheduleLabel(interview);
      description.append(type, date);
      const actions = document.createElement("div");
      actions.className = "schedule-actions";
      for (const name of ["Edit", "Delete"]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button button-secondary";
        button.textContent = name;
        button.setAttribute("aria-label", name + " " + interview.type + " interview on " + interview.interview_date);
        button.addEventListener("click", () => {
          if (interviewBusy) return;
          if (name === "Edit") showInterviewForm(interview);
          else openConfirmation({
            title: "Delete Interview?",
            description: interview.type + " · " + interviewScheduleLabel(interview) + ". This permanently removes this interview only.",
            button: "Delete Interview", success: "Interview deleted successfully.",
            remove: () => managementRequest("/applications/" + applicationId + "/interviews/" + interview.id, { method: "DELETE" }),
            refresh: async () => {
              interviewForm.hidden = true;
              await Promise.all([loadApplicationInterviews(), loadUpcomingInterviews(), loadInsights()]);
              document.getElementById("interview-add").focus();
            },
          }, button);
        });
        actions.append(button);
      }
      item.append(description, actions);
      interviewList.append(item);
    }
    message.textContent = result.interviews.length ? "All interviews for this application." : "No interviews yet. Add your first interview below.";
  } catch (error) {
    if (requestNumber === interviewRequest && interviewDialog.open) {
      message.textContent = "Couldn’t load interviews. Close and reopen to try again.";
      showInterviewError(error);
    }
  } finally {
    if (requestNumber === interviewRequest) {
      interviewLoading = false;
      document.getElementById("interview-add").disabled = false;
      interviewDialog.setAttribute("aria-busy", "false");
    }
  }
}

function interviewFormFields() {
  return {
    date: document.getElementById("interview-date").value,
    time: document.getElementById("interview-time").value,
    type: document.getElementById("interview-type").value.trim(),
  };
}

function localScheduleFields(scheduled) {
  const pad = value => String(value).padStart(2, "0");
  return {
    date: [scheduled.getFullYear(), pad(scheduled.getMonth() + 1), pad(scheduled.getDate())].join("-"),
    time: [pad(scheduled.getHours()), pad(scheduled.getMinutes()), pad(scheduled.getSeconds())].join(":"),
  };
}

function showInterviewForm(interview = null) {
  if (interviewBusy || interviewLoading) return;
  if (!interviewForm.hidden && originalInterviewFields &&
      JSON.stringify(interviewFormFields()) !== JSON.stringify(originalInterviewFields)) {
    showInterviewError(new Error("Save or cancel the current interview edit before opening another."));
    return;
  }
  selectedInterview = interview;
  interviewForm.reset();
  interviewError.hidden = true;
  const fields = interview && !interview.date_only ? localScheduleFields(new Date(interview.scheduled_at))
    : { date: interview?.interview_date ?? todayLocalDate(), time: "" };
  document.getElementById("interview-date").value = fields.date;
  document.getElementById("interview-time").value = fields.time;
  document.getElementById("interview-type").value = interview?.type ?? "";
  originalInterviewFields = interviewFormFields();
  document.getElementById("interview-form-title").textContent = interview ? "Edit Interview" : "Add Interview";
  interviewForm.hidden = false;
  document.getElementById("interview-date").focus();
}

function setInterviewBusy(value) {
  interviewBusy = value;
  for (const id of ["interview-fields", "interview-save", "interview-form-cancel", "interview-add", "interview-close"]) {
    document.getElementById(id).disabled = value;
  }
  for (const button of interviewList.querySelectorAll("button")) button.disabled = value;
  interviewForm.setAttribute("aria-busy", String(value));
}

async function saveInterview(event) {
  event.preventDefault();
  if (interviewBusy || interviewLoading || interviewForm.hidden || !interviewForm.reportValidity()) return;
  const fields = interviewFormFields();
  if (!fields.type || !/^\d{4}-\d{2}-\d{2}$/.test(fields.date)) {
    showInterviewError(new Error("Enter a valid interview date and nonempty type."));
    return;
  }
  const data = {};
  if (!selectedInterview || fields.type !== originalInterviewFields.type) data.type = fields.type;
  if (!selectedInterview || fields.date !== originalInterviewFields.date || fields.time !== originalInterviewFields.time) {
    data.interview_date = fields.date;
    if (fields.time) {
      const scheduled = new Date(fields.date + "T" + fields.time);
      if (!Number.isFinite(scheduled.getTime())) {
        showInterviewError(new Error("Enter a valid local interview time."));
        return;
      }
      const normalized = localScheduleFields(scheduled);
      if (normalized.date !== fields.date || normalized.time.slice(0, fields.time.length) !== fields.time) {
        showInterviewError(new Error("This time does not exist in your local timezone. Choose another time."));
        return;
      }
      data.interview_date = scheduled.toISOString();
    }
  }
  if (!Object.keys(data).length) { interviewForm.hidden = true; return; }
  const url = "/applications/" + interviewApplication.id + "/interviews" + (selectedInterview ? "/" + selectedInterview.id : "");
  setInterviewBusy(true);
  interviewError.hidden = true;
  try {
    await managementRequest(url, { method: selectedInterview ? "PATCH" : "POST", body: JSON.stringify(data) });
  } catch (error) {
    showInterviewError(error);
    return;
  } finally {
    setInterviewBusy(false);
  }
  interviewForm.hidden = true;
  managementNotification("Interview saved successfully. Application status was not changed.");
  await Promise.all([loadApplicationInterviews(), loadUpcomingInterviews(), loadInsights()]);
  document.getElementById("interview-add").focus();
}

interviewForm.addEventListener("submit", saveInterview);
document.getElementById("interview-add").addEventListener("click", () => showInterviewForm());
document.getElementById("interview-form-cancel").addEventListener("click", () => {
  if (!interviewBusy) { interviewForm.hidden = true; document.getElementById("interview-add").focus(); }
});
document.getElementById("interview-close").addEventListener("click", () => { if (!interviewBusy) interviewDialog.close(); });
interviewDialog.addEventListener("cancel", event => { if (interviewBusy) event.preventDefault(); });
interviewDialog.addEventListener("close", () => {
  interviewRequest += 1;
  if (interviewTrigger?.isConnected) interviewTrigger.focus();
  else addButton.focus();
});

loadUpcomingInterviews();

// Reset uses the same confirmation and CSRF-protected request path as deletions.
const resetDemoButton = document.querySelector("#reset-demo");
if (resetDemoButton) resetDemoButton.addEventListener("click", async () => {
  if (!await finishInlineEditing()) return;
  openConfirmation({
    title: "Reset your demo?",
    description: "This replaces only this browser session's applications, interviews, and resources with fictional sample data. Your demo edits will be lost.",
    button: "Reset Demo",
    success: "Your sample data has been restored.",
    remove: () => managementRequest("/demo/reset", {method: "POST"}),
    refresh: async () => window.location.reload(),
  }, resetDemoButton);
});
