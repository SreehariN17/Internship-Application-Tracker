// Local pages have no token: their existing request behavior is unchanged.
function csrfHeaders() {
  const meta = document.querySelector('meta[name="hosted-csrf-token"]');
  return meta ? {"X-CSRF-Token": meta.content} : {};
}

"use strict";

const panel = document.getElementById("applications-panel");
const tableBody = document.getElementById("applications-body");
let applicationsRequest = 0;
let statisticsRequest = 0;
const searchInput = document.getElementById("application-search");
const statusFilter = document.getElementById("status-filter");
let retrievedApplications = [];
let allApplications = [];
let totalApplications = 0;
let applicationsState = "loading";
let loadedStatus = "";
const statusClasses = {
  Applied: "status-applied",
  Assessment: "status-assessment",
  Interview: "status-interview",
  Offer: "status-offer",
  Rejected: "status-rejected",
  Withdrawn: "status-withdrawn",
};

function showState(state, message = "") {
  applicationsState = state;
  document.getElementById("loading-state").hidden = state !== "loading";
  document.getElementById("empty-state").hidden = state !== "empty";
  document.getElementById("error-state").hidden = state !== "error";
  document.getElementById("no-matches-state").hidden = state !== "no-matches";
  document.getElementById("results-count").hidden = !["ready", "empty", "no-matches"].includes(state);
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

function safeResourceUrl(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) return null;
  const trimmed = value.trim();
  if (/[\s\u0000-\u001f\u007f\\<>"{}|^`]/u.test(trimmed) || /%(?![0-9a-f]{2})/i.test(trimmed)) return null;
  try {
    // No base URL: relative links must not be silently accepted.
    const parsed = new URL(trimmed);
    if (!/^https?:\/\//i.test(trimmed) || !["http:", "https:"].includes(parsed.protocol) ||
        !parsed.hostname || parsed.username || parsed.password || trimmed.split("/")[2].includes("@")) return null;
    return parsed.href;
  } catch (error) {
    return null;
  }
}

function createResourceLink(label, value) {
  const destination = safeResourceUrl(value);
  if (!destination) return null;
  const link = document.createElement("a");
  link.href = destination;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = label;
  link.setAttribute("aria-label", label + " (opens in a new tab)");
  return link;
}

function createResourcesCell(application) {
  const cell = document.createElement("td");
  cell.className = "resources-cell";
  const links = document.createElement("div");
  links.className = "resource-links";
  for (const [label, url] of [["Job Posting", application.job_posting_url],
                             ["Check Status", application.application_portal_url]]) {
    const link = createResourceLink(label, url);
    if (link) links.append(link);
  }
  const emailList = document.createElement("ul");
  for (const email of application.email_links ?? []) {
    const link = createResourceLink(email.label, email.url);
    if (link) {
      const item = document.createElement("li");
      item.append(link);
      emailList.append(item);
    }
  }
  if (emailList.children.length) {
    const details = document.createElement("details");
    details.className = "email-panel";
    const summary = document.createElement("summary");
    summary.textContent = "Important Emails (" + emailList.children.length + ")";
    details.append(summary, emailList);
    links.append(details);
  }
  if (links.children.length) cell.append(links);
  return cell;
}

function createApplicationRow(application) {
  const row = document.createElement("tr");
  row.dataset.applicationId = application.id;
  row.applicationSnapshot = JSON.stringify(application);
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
    createResourcesCell(application),
    createEditCell(application),
  );
  for (const [index, field] of ["company_name", "position", "status", "applied_date", "notes"].entries()) {
    makeEditableCell(row.children[index], application, field);
  }
  return row;
}

function createEditCell(application) {
  const cell = document.createElement("td");
  cell.className = "actions-cell";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button button-secondary edit-application";
  button.textContent = "Edit";
  button.dataset.applicationId = application.id;
  button.setAttribute("aria-label", "Edit application for " + application.company_name);
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-controls", "application-dialog");
  button.addEventListener("click", async () => {
    if (await finishInlineEditing()) openEditDialog(application.id, button);
  });
  cell.append(button);
  for (const action of ["Interviews", "Delete"]) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "button button-secondary" + (action === "Delete" ? " delete-action" : "");
    control.textContent = action;
    control.setAttribute("aria-label", action + " for " + application.company_name + " — " + application.position);
    control.setAttribute("aria-haspopup", "dialog");
    control.setAttribute("aria-controls", action === "Delete" ? "confirmation-dialog" : "interview-dialog");
    control.addEventListener("click", async () => {
      if (!await finishInlineEditing()) return;
      const current = allApplications.find(row => row.id === application.id) ?? application;
      if (action === "Delete") openApplicationDeleteDialog(current, control);
      else openInterviewManager(current, control);
    });
    cell.append(control);
  }
  return cell;
}

function renderApplications(applications) {
  if (activeCellEditor) return; // A refresh must never destroy an unsaved editor.
  const existing = new Map(Array.from(tableBody.children, row => [Number(row.dataset.applicationId), row]));
  const desired = applications.map(application => {
    const row = existing.get(application.id);
    return row?.applicationSnapshot === JSON.stringify(application) ? row : createApplicationRow(application);
  });
  // Reuse unchanged rows, including expanded resource panels. Only changed rows rebuild.
  for (const row of Array.from(tableBody.children)) {
    if (!desired.includes(row)) row.remove();
  }
  for (const [index, row] of desired.entries()) {
    if (tableBody.children[index] !== row) tableBody.insertBefore(row, tableBody.children[index] ?? null);
  }
  document.getElementById("results-count").textContent = "Showing " + applications.length + " of " + totalApplications + " applications";
  showState(applications.length ? "ready" : totalApplications ? "no-matches" : "empty");
}

function applySearch() {
  // Typing during a request must not replace its loading/error state with old data.
  if (["loading", "error"].includes(applicationsState)) return;
  const term = searchInput.value.trim().toLowerCase();
  const matches = retrievedApplications.filter(application =>
    application.company_name.toLowerCase().includes(term) || application.position.toLowerCase().includes(term)
  );
  renderApplications(sortApplications(matches));
}

async function fetchApplications(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Application request failed.");
  const data = await response.json();
  if (!Array.isArray(data.applications)) throw new Error("Unexpected application response.");
  return data.applications;
}

async function loadApplications() {
  const requestNumber = ++applicationsRequest;
  const status = statusFilter.value;
  showState("loading");
  try {
    // The unfiltered read keeps Y accurate even when the status result is empty.
    const [all, filtered] = await Promise.all([
      fetchApplications("/applications"),
      status ? fetchApplications("/applications?status=" + encodeURIComponent(status)) : Promise.resolve(null),
    ]);
    if (requestNumber !== applicationsRequest) return;
    totalApplications = all.length;
    allApplications = all;
    loadedStatus = status;
    retrievedApplications = filtered ?? all;
    applicationsState = "ready";
    applySearch();
  } catch (error) {
    if (requestNumber !== applicationsRequest) return;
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
    if (!application || !Array.isArray(application.email_links)) {
      throw new Error("Incomplete application response.");
    }
    for (const [id, field] of [["company-name", "company_name"], ["position", "position"],
                               ["status", "status"], ["applied-date", "applied_date"], ["notes", "notes"],
                               ["job-posting-url", "job_posting_url"], ["application-portal-url", "application_portal_url"]]) {
      document.getElementById(id).value = application[field] ?? "";
    }
    for (const link of application.email_links) addEmailRow(link, false);
    // FormData omits disabled controls: enable before collecting the snapshot.
    document.getElementById("form-fields").disabled = false;
    originalValues = { ...collectApplicationFields(), ...collectResourceFields() };
    resourceFields.open = Boolean(application.job_posting_url || application.application_portal_url || application.email_links.length);
    submitButton.disabled = false;
    document.getElementById("dialog-description").textContent = "Update your application. Fields marked * are required.";
    document.getElementById("company-name").focus();
  } catch (error) {
    if (requestNumber !== dialogRequest || !dialog.open) return;
    document.getElementById("form-fields").disabled = true;
    submitButton.disabled = true;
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

const emailRows = document.getElementById("email-link-rows");
const addEmailButton = document.getElementById("add-email-link");
const resourceFields = document.getElementById("resource-fields");
let emailSequence = 0;

function resetResourceFields() {
  emailRows.replaceChildren();
  addEmailButton.disabled = false;
  resourceFields.open = false;
}

function addEmailRow(link = null, focus = true) {
  if (emailRows.children.length >= 20 || submitting) return;
  emailSequence += 1;
  const row = document.createElement("div");
  row.className = "email-link-row";
  for (const [name, title, placeholder, maxLength] of [
    ["label", "Email label", "e.g. Assessment invitation", 120],
    ["url", "Email web link", "https://mail.google.com/mail/u/0/#inbox/…", 2048],
  ]) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.id = "email-" + name + "-" + emailSequence;
    input.className = "email-" + name;
    input.type = name === "url" ? "url" : "text";
    input.maxLength = maxLength;
    input.placeholder = placeholder;
    input.value = link?.[name] ?? "";
    label.htmlFor = input.id;
    label.textContent = title;
    field.append(label, input);
    row.append(field);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button-secondary remove-email";
  remove.textContent = "Remove email link";
  remove.addEventListener("click", () => {
    row.remove();
    addEmailButton.disabled = false;
    addEmailButton.focus();
  });
  row.append(remove);
  emailRows.append(row);
  addEmailButton.disabled = emailRows.children.length >= 20;
  if (focus) row.querySelector("input").focus();
}

function collectResourceFields() {
  const resources = { email_links: [] };
  for (const [field, id] of [["job_posting_url", "job-posting-url"],
                            ["application_portal_url", "application-portal-url"]]) {
    const value = document.getElementById(id).value.trim();
    if (value && !safeResourceUrl(value)) throw new Error("Please enter a valid HTTP or HTTPS URL without credentials.");
    resources[field] = value || null;
  }
  for (const row of emailRows.querySelectorAll(".email-link-row")) {
    const label = row.querySelector(".email-label").value.trim();
    const url = row.querySelector(".email-url").value.trim();
    if (!label && !url) continue;
    if (!label || label.length > 120 || !safeResourceUrl(url)) {
      throw new Error("Each email link needs a label (up to 120 characters) and a valid HTTP or HTTPS URL without credentials.");
    }
    resources.email_links.push({ label, url });
  }
  return resources;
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
  resetResourceFields();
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
  try {
    Object.assign(data, collectResourceFields());
  } catch (error) {
    resourceFields.open = true;
    showFormError(error.message);
    return;
  }
  formError.hidden = true;
  const isEditing = editingId !== null;
  const savedId = editingId;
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
      headers: { "Content-Type": "application/json", Accept: "application/json", ...csrfHeaders() },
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
  resetResourceFields();
  notification.textContent = isEditing ? "Application updated successfully." : "Application added successfully.";
  notification.hidden = false;
  await Promise.all([loadApplications(), loadStatistics(), loadUpcomingInterviews(), loadInsights()]);
  // The table refresh replaces its Edit buttons; restore focus to the new one.
  if (isEditing && !dialog.open) {
    document.querySelector('.edit-application[data-application-id="' + savedId + '"]')?.focus();
  }
}

addEmailButton.addEventListener("click", () => addEmailRow());
// Reveal invalid optional inputs even when their details section is collapsed.
resourceFields.addEventListener("invalid", () => { resourceFields.open = true; }, true);
addButton.addEventListener("click", async () => {
  if (await finishInlineEditing()) openApplicationDialog();
});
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
searchInput.addEventListener("input", async () => {
  if (activeCellEditor && !await finishInlineEditing()) return;
  applySearch();
});
statusFilter.addEventListener("change", async () => {
  if (await finishInlineEditing()) await loadApplications();
  else statusFilter.value = loadedStatus;
});
document.getElementById("clear-filters").addEventListener("click", async () => {
  if (!await finishInlineEditing()) return;
  searchInput.value = "";
  statusFilter.value = "";
  loadApplications();
});

async function loadStatistics() {
  const requestNumber = ++statisticsRequest;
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
    if (requestNumber !== statisticsRequest) return;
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
    if (requestNumber !== statisticsRequest) return;
    message.textContent = "We couldn’t load statistics. Refresh the page to try again. Your applications are available separately below.";
  } finally {
    if (requestNumber === statisticsRequest) statisticsPanel.setAttribute("aria-busy", "false");
  }
}

loadApplications();
loadStatistics();
