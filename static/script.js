"use strict";

const panel = document.getElementById("applications-panel");
const tableBody = document.getElementById("applications-body");
const statusClasses = {
  Applied: "status-applied",
  Assessment: "status-assessment",
  Interview: "status-interview",
  Offer: "status-offer",
  Rejected: "status-rejected",
  Withdrawn: "status-withdrawn",
};

function showState(state, message = "") {
  document.getElementById("loading-state").hidden = state !== "loading";
  document.getElementById("empty-state").hidden = state !== "empty";
  document.getElementById("error-state").hidden = state !== "error";
  document.getElementById("table-container").hidden = state !== "ready";
  document.getElementById("error-state").textContent = message;
  panel.setAttribute("aria-busy", String(state === "loading"));
}

function createCell(value, className = "") {
  const cell = document.createElement("td");
  cell.textContent = value ?? "—";
  cell.className = className;
  return cell;
}

function createCompanyCell(name) {
  const cell = document.createElement("td");
  const content = document.createElement("div");
  content.className = "company-content";
  const initials = document.createElement("span");
  initials.className = "company-initials";
  initials.setAttribute("aria-hidden", "true");
  initials.textContent = (name ?? "").trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0] ?? "").join("").toUpperCase() || "?";
  const label = document.createElement("span");
  label.className = "company-cell";
  label.textContent = name ?? "—";
  content.append(initials, label);
  cell.append(content);
  return cell;
}

function createApplicationRow(application) {
  const row = document.createElement("tr");
  const statusCell = document.createElement("td");
  const badge = document.createElement("span");
  badge.classList.add("status-badge");
  if (Object.hasOwn(statusClasses, application.status)) {
    badge.classList.add(statusClasses[application.status]);
  }
  badge.textContent = application.status ?? "—";
  statusCell.append(badge);
  row.append(
    createCompanyCell(application.company_name),
    createCell(application.position),
    statusCell,
    // Keep the API's date string to avoid timezone-based date shifts.
    createCell(application.applied_date, "date-cell"),
    createCell(application.notes, "notes-cell"),
    createEditCell(application),
  );
  return row;
}

function createEditCell(application) {
  const cell = document.createElement("td");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button button-secondary edit-application";
  button.textContent = "Edit";
  button.dataset.applicationId = application.id;
  button.setAttribute("aria-label", "Edit application for " + application.company_name);
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-controls", "application-dialog");
  button.addEventListener("click", () => openEditDialog(application.id, button));
  cell.append(button);
  return cell;
}

function renderApplications(applications) {
  tableBody.replaceChildren();
  // Append in API order; the backend already sorts applications.
  for (const application of applications) {
    tableBody.append(createApplicationRow(application));
  }
  showState(applications.length ? "ready" : "empty");
}

async function loadApplications() {
  showState("loading");
  try {
    const response = await fetch("/applications", { headers: { Accept: "application/json" } });
    if (!response.ok) {
      throw new Error("Application request failed.");
    }
    const data = await response.json();
    if (!Array.isArray(data.applications)) {
      throw new Error("Unexpected application response.");
    }
    renderApplications(data.applications);
  } catch (error) {
    showState("error", "We couldn’t load your applications. Please refresh the page to try again.");
  }
}

const dialog = document.getElementById("application-dialog");
const form = document.getElementById("application-form");
const addButton = document.getElementById("add-application");
const submitButton = document.getElementById("submit-application");
const cancelButton = document.getElementById("cancel-dialog");
const closeButton = document.getElementById("close-dialog");
const formError = document.getElementById("form-error");
const notification = document.getElementById("success-notification");
let submitting = false;
let editingId = null;
let originalValues = null;
let returnFocus = addButton;
let dialogRequest = 0;

async function openEditDialog(applicationId, trigger) {
  openApplicationDialog();
  returnFocus = trigger;
  editingId = applicationId;
  document.getElementById("dialog-title").textContent = "Edit Application";
  document.getElementById("dialog-description").textContent = "Loading current application details…";
  document.getElementById("close-dialog").setAttribute("aria-label", "Close edit application dialog");
  document.getElementById("form-fields").disabled = true;
  submitButton.disabled = true;
  form.setAttribute("aria-busy", "true");
  closeButton.focus();
  const requestNumber = ++dialogRequest;
  try {
    const response = await fetch("/applications/" + applicationId, { headers: { Accept: "application/json" } });
    const result = await response.json();
    if (requestNumber !== dialogRequest || !dialog.open) return;
    if (!response.ok) throw new Error(result.error || "Couldn’t load this application.");
    const application = result.application;
    for (const [id, field] of [["company-name", "company_name"], ["position", "position"],
                               ["status", "status"], ["applied-date", "applied_date"], ["notes", "notes"]]) {
      document.getElementById(id).value = application[field] ?? "";
    }
    originalValues = collectApplicationFields();
    document.getElementById("form-fields").disabled = false;
    submitButton.disabled = false;
    document.getElementById("dialog-description").textContent = "Update your application. Fields marked * are required.";
    document.getElementById("company-name").focus();
  } catch (error) {
    if (requestNumber !== dialogRequest || !dialog.open) return;
    document.getElementById("dialog-description").textContent = "Application details could not be loaded.";
    showFormError("Couldn’t load this application. Close the dialog and try again.");
  } finally {
    if (requestNumber === dialogRequest) form.setAttribute("aria-busy", "false");
  }
}

function collectApplicationFields() {
  const values = new FormData(form);
  return {
    company_name: values.get("company_name").trim(),
    position: values.get("position").trim(),
    status: values.get("status"),
    applied_date: values.get("applied_date"),
    notes: values.get("notes").trim() || null,
  };
}

function todayLocalDate() {
  const today = new Date();
  // Avoid toISOString(): it uses UTC and can select the wrong local day.
  return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0")].join("-");
}

function openApplicationDialog() {
  dialogRequest += 1;
  editingId = null;
  originalValues = null;
  returnFocus = addButton;
  setSubmitting(false);
  document.getElementById("dialog-title").textContent = "Add an application";
  document.getElementById("dialog-description").textContent = "Keep your next opportunity on the radar. Fields marked * are required.";
  closeButton.setAttribute("aria-label", "Close add application dialog");
  form.reset();
  formError.hidden = true;
  formError.textContent = "";
  notification.hidden = true;
  document.getElementById("applied-date").value = todayLocalDate();
  // Native dialog provides a modal focus boundary and Escape handling.
  dialog.showModal();
  document.getElementById("company-name").focus();
}

function closeApplicationDialog() {
  if (!submitting) dialog.close();
}

function setSubmitting(value) {
  submitting = value;
  submitButton.disabled = value;
  cancelButton.disabled = value;
  closeButton.disabled = value;
  document.getElementById("form-fields").disabled = value;
  form.setAttribute("aria-busy", String(value));
  submitButton.textContent = value ? "Saving…" : "Save Application";
}

function showFormError(message) {
  formError.textContent = message;
  formError.hidden = false;
  formError.focus();
}

async function submitApplication(event) {
  event.preventDefault();
  if (submitting || !form.reportValidity()) return;
  if (editingId !== null && originalValues === null) return;
  const data = collectApplicationFields();
  if (!data.company_name || !data.position) {
    showFormError("Company name and position cannot be blank.");
    return;
  }
  if (!Object.hasOwn(statusClasses, data.status)) {
    showFormError("Please choose a valid application status.");
    return;
  }
  // The native date input validates calendar dates; the API validates again.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.applied_date)) {
    showFormError("Please enter a valid applied date in YYYY-MM-DD format.");
    return;
  }
  formError.hidden = true;
  const isEditing = editingId !== null;
  const changes = isEditing ? Object.fromEntries(
    Object.entries(data).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(originalValues[field]))
  ) : data;
  if (isEditing && !Object.keys(changes).length) {
    dialog.close();
    return;
  }
  setSubmitting(true);
  try {
    const response = await fetch(isEditing ? "/applications/" + editingId : "/applications", {
      method: isEditing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(changes),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(typeof result.error === "string" ? result.error : "Couldn’t save the application. Please try again.");
    }
  } catch (error) {
    setSubmitting(false);
    showFormError(error instanceof TypeError
      ? "We couldn’t reach the server. Check your connection and try again."
      : error.message);
    return;
  }
  // A failed table refresh must not be presented as a failed save.
  setSubmitting(false);
  dialog.close();
  form.reset();
  notification.textContent = isEditing ? "Application updated successfully." : "Application added successfully.";
  notification.hidden = false;
  await Promise.all([loadApplications(), loadStatistics()]);
  // The table refresh replaces its Edit buttons; restore focus to the new one.
  if (isEditing && !dialog.open) {
    document.querySelector('[data-application-id="' + editingId + '"]')?.focus();
  }
}

addButton.addEventListener("click", openApplicationDialog);
cancelButton.addEventListener("click", closeApplicationDialog);
closeButton.addEventListener("click", closeApplicationDialog);
dialog.addEventListener("cancel", event => {
  // Keep the in-progress request visible and prevent accidental resubmission.
  if (submitting) event.preventDefault();
});
dialog.addEventListener("close", () => {
  dialogRequest += 1;
  if (returnFocus.isConnected) returnFocus.focus();
  else addButton.focus();
});
form.addEventListener("submit", submitApplication);

async function loadStatistics() {
  const statisticsPanel = document.getElementById("statistics-panel");
  const message = document.getElementById("statistics-message");
  const content = document.getElementById("statistics-content");
  statisticsPanel.setAttribute("aria-busy", "true");
  message.hidden = false;
  message.textContent = "Loading application statistics…";
  content.hidden = true;
  try {
    const response = await fetch("/statistics", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Statistics request failed.");
    const data = await response.json();
    const statuses = Object.keys(statusClasses);
    if (!Number.isSafeInteger(data.total_applications) || data.total_applications < 0 ||
        !data.by_status || !statuses.every(status => Number.isSafeInteger(data.by_status[status]) && data.by_status[status] >= 0) ||
        statuses.reduce((sum, status) => sum + data.by_status[status], 0) !== data.total_applications) {
      throw new Error("Invalid statistics response.");
    }
    document.getElementById("stat-total").textContent = data.total_applications;
    for (const status of ["Assessment", "Interview", "Offer"]) {
      document.getElementById("stat-" + status.toLowerCase()).textContent = data.by_status[status];
    }
    for (const status of statuses) {
      const count = data.by_status[status];
      const percentage = data.total_applications ? Math.round(count / data.total_applications * 100) : 0;
      document.getElementById("count-" + status.toLowerCase()).textContent = count + " · " + percentage + "%";
      const meter = document.getElementById("meter-" + status.toLowerCase());
      meter.max = data.total_applications || 1;
      meter.value = count;
      meter.setAttribute("aria-valuetext", count + " of " + data.total_applications + " applications (" + percentage + "%)");
    }
    content.hidden = false;
    message.textContent = data.total_applications ? "Application statistics updated." : "No applications yet. Your statistics will update as you add applications.";
  } catch (error) {
    message.textContent = "We couldn’t load statistics. Refresh the page to try again. Your applications are available separately below.";
  } finally {
    statisticsPanel.setAttribute("aria-busy", "false");
  }
}

loadApplications();
loadStatistics();
