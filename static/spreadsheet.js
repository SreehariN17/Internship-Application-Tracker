"use strict";

// Loaded before script.js; event callbacks use the shared dashboard helpers.
const editableFields = ["company_name", "position", "status", "applied_date", "notes"];
const fieldLabels = {company_name: "company", position: "position", status: "status", applied_date: "applied date", notes: "notes"};
let activeCellEditor = null;
let sortField = "applied_date";
let sortDirection = "descending";

function sortApplications(applications) {
  const direction = sortDirection === "ascending" ? 1 : -1;
  return [...applications].sort((first, second) => {
    const comparison = String(first[sortField]).localeCompare(String(second[sortField]), undefined, {sensitivity: "base", numeric: true});
    return comparison * direction || second.id - first.id;
  });
}

function updateSortHeaders() {
  document.getElementById("application-order-label").textContent = "Sorted by " + fieldLabels[sortField] + " · " + sortDirection;
  document.getElementById("application-table-caption").textContent = "Internship applications, sorted by " + fieldLabels[sortField] + ", " + sortDirection + ".";
  for (const field of ["company_name", "position", "status", "applied_date"]) {
    const active = sortField === field;
    document.getElementById("sort-header-" + field).setAttribute("aria-sort", active ? sortDirection : "none");
    document.getElementById("sort-indicator-" + field).textContent = active ? sortDirection === "ascending" ? "↑" : "↓" : "";
    document.getElementById("sort-" + field).setAttribute("aria-label", "Sort by " + fieldLabels[field] + ", " + (active && sortDirection === "ascending" ? "descending" : "ascending"));
  }
}

for (const field of ["company_name", "position", "status", "applied_date"]) {
  document.getElementById("sort-" + field).addEventListener("click", async () => {
    if (!await finishInlineEditing()) return;
    sortDirection = sortField === field && sortDirection === "ascending" ? "descending" : "ascending";
    sortField = field;
    updateSortHeaders();
    applySearch();
  });
}
updateSortHeaders();

function editableCells() {
  return Array.from(document.getElementById("applications-body").querySelectorAll(".editable-cell"));
}

function findEditableCell(applicationId, field) {
  return editableCells().find(cell => Number(cell.dataset.applicationId) === applicationId && cell.dataset.field === field);
}

function makeEditableCell(cell, application, field) {
  cell.classList.add("editable-cell");
  cell.tabIndex = 0;
  cell.dataset.applicationId = application.id;
  cell.dataset.field = field;
  cell.setAttribute("aria-label", "Edit " + fieldLabels[field] + " for " + application.company_name);
  cell.setAttribute("aria-describedby", "inline-help");
  cell.addEventListener("click", () => startInlineEdit(cell, application, field));
  cell.addEventListener("keydown", event => {
    if (event.target !== cell) return;
    if (["Enter", " ", "F2"].includes(event.key)) {
      event.preventDefault();
      startInlineEdit(cell, application, field);
    }
  });
}

async function startInlineEdit(cell, application, field) {
  if (activeCellEditor?.cell === cell) return;
  if (activeCellEditor && !await finishInlineEditing()) return;
  if (activeCellEditor) return;
  // A preceding save may have replaced the clicked row.
  cell = findEditableCell(application.id, field);
  if (!cell) return;
  application = allApplications.find(row => row.id === application.id) ?? application;
  const input = document.createElement(field === "notes" ? "textarea" : field === "status" ? "select" : "input");
  if (field === "status") {
    for (const status of Object.keys(statusClasses)) {
      const option = document.createElement("option");
      option.value = status;
      option.textContent = status;
      input.append(option);
    }
  } else if (field !== "notes") input.type = field === "applied_date" ? "date" : "text";
  if (field === "notes") input.rows = 3;
  input.value = application[field] ?? "";
  input.required = field !== "notes";
  input.className = "inline-input";
  input.setAttribute("aria-label", "Edit " + fieldLabels[field]);
  const message = document.createElement("span");
  message.className = "inline-message";
  message.id = "inline-message-" + application.id + "-" + field;
  input.setAttribute("aria-describedby", message.id);
  const save = document.createElement("button");
  save.type = "button";
  save.className = "inline-control";
  save.textContent = "Save";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "inline-control";
  cancel.textContent = "Cancel";
  const state = {cell, application, field, input, message, save, cancel, originalNodes: Array.from(cell.childNodes), saving: false, failed: false, promise: null};
  activeCellEditor = state;
  cell.replaceChildren(input, message, save, cancel);
  cell.classList.add("cell-editing");
  save.addEventListener("click", event => { event.stopPropagation(); saveInlineEdit(state, {stay: true}); });
  cancel.addEventListener("click", event => { event.stopPropagation(); cancelInlineEdit(state); });
  input.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelInlineEdit(state); }
    else if (event.key === "Enter" && !(field === "notes" && event.shiftKey)) {
      event.preventDefault();
      saveInlineEdit(state, {stay: true});
    } else if (event.key === "Tab") {
      event.preventDefault();
      const cells = editableCells();
      const direction = event.shiftKey ? -1 : 1;
      const next = cells[cells.indexOf(cell) + direction];
      const rowIds = Array.from(new Set(cells.map(item => Number(item.dataset.applicationId))));
      saveInlineEdit(state, {applicationId: next ? Number(next.dataset.applicationId) : null,
        field: next?.dataset.field, fallbackId: rowIds[rowIds.indexOf(application.id) + direction], direction});
    }
  });
  // focusout bubbles from the input. Internal Save/Cancel clicks must not also save.
  state.onFocusOut = event => {
    if (activeCellEditor === state && !cell.contains(event.relatedTarget) && !state.failed) saveInlineEdit(state);
  };
  cell.addEventListener("focusout", state.onFocusOut);
  input.focus();
  if (input.type !== "date" && input.tagName !== "SELECT") input.select?.();
}

function inlineValue(state) {
  const value = state.input.value;
  return state.field === "notes" ? value || null : value.trim();
}

function inlineFailure(state, message) {
  state.failed = true;
  state.message.textContent = message;
  state.message.setAttribute("role", "alert");
  state.input.setAttribute("aria-invalid", "true");
  state.save.textContent = "Retry";
  if (!state.input.disabled) state.input.focus();
  document.getElementById("inline-feedback").textContent = "Not saved. Retry or cancel the active cell edit.";
}

function restoreInlineCell(state) {
  activeCellEditor = null; // Removing a focused input can itself fire focusout.
  state.cell.removeEventListener("focusout", state.onFocusOut);
  state.cell.replaceChildren(...state.originalNodes);
  state.cell.classList.remove("cell-editing");
}

function cancelInlineEdit(state) {
  if (activeCellEditor !== state || state.saving) return;
  restoreInlineCell(state);
  applySearch();
  findEditableCell(state.application.id, state.field)?.focus();
  document.getElementById("inline-feedback").textContent = "Edit canceled.";
}

async function focusAfterInlineSave(state, destination) {
  if (!destination) return; // An outside click should keep its own focus.
  const cell = destination.stay ? findEditableCell(state.application.id, state.field)
    : findEditableCell(destination.applicationId, destination.field)
      ?? findEditableCell(destination.fallbackId, destination.direction > 0 ? "company_name" : "notes");
  if (!cell) { searchInput.focus(); return; }
  cell.focus();
  if (!destination.stay) {
    const application = allApplications.find(row => row.id === Number(cell.dataset.applicationId));
    if (application) await startInlineEdit(cell, application, cell.dataset.field);
  }
}

function saveInlineEdit(state, destination = null) {
  if (activeCellEditor !== state) return Promise.resolve(true);
  if (state.saving) return state.promise ?? Promise.resolve(false);
  const value = inlineValue(state);
  if (state.input.value === String(state.application[state.field] ?? "") ||
      value === (state.application[state.field] ?? (state.field === "notes" ? null : ""))) {
    restoreInlineCell(state);
    applySearch();
    return focusAfterInlineSave(state, destination).then(() => true);
  }
  if (!state.input.reportValidity() || (state.field !== "notes" && !value)) {
    inlineFailure(state, "Enter a valid, nonempty " + fieldLabels[state.field] + ".");
    return Promise.resolve(false);
  }
  if (state.field === "applied_date") {
    const parsed = new Date(value + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      inlineFailure(state, "Use a valid date in YYYY-MM-DD format.");
      return Promise.resolve(false);
    }
  }
  state.saving = true;
  state.failed = false;
  state.promise = (async () => {
    state.input.disabled = state.save.disabled = state.cancel.disabled = true;
    state.message.textContent = "Saving…";
    state.cell.setAttribute("aria-busy", "true");
    document.getElementById("inline-feedback").textContent = "Saving " + fieldLabels[state.field] + "…";
    let result;
    try {
      result = await managementRequest("/applications/" + state.application.id, {method: "PATCH", body: JSON.stringify({[state.field]: value})});
      if (!result?.application) throw new Error("Unexpected save response. Refresh to verify this application.");
    } catch (error) {
      inlineFailure(state, managementError(error));
      return false;
    } finally {
      state.saving = false;
      state.input.disabled = state.save.disabled = state.cancel.disabled = false;
      state.cell.setAttribute("aria-busy", "false");
      if (state.failed) state.input.focus();
    }
    // Invalidate older reads and update the cache without reloading the whole table.
    applicationsRequest += 1;
    allApplications = allApplications.map(row => row.id === result.application.id ? result.application : row);
    retrievedApplications = allApplications.filter(row => !statusFilter.value || row.status === statusFilter.value);
    applicationsState = "ready";
    restoreInlineCell(state);
    applySearch();
    document.getElementById("inline-feedback").textContent = "Saved " + fieldLabels[state.field] + ".";
    findEditableCell(result.application.id, state.field)?.classList.add("cell-saved");
    await focusAfterInlineSave(state, destination);
    // Status affects counts; company/position affect upcoming descriptions.
    loadInsights();
    if (state.field === "status") loadStatistics();
    if (["company_name", "position"].includes(state.field)) loadUpcomingInterviews();
    return true;
  })();
  return state.promise;
}

function finishInlineEditing() {
  return activeCellEditor ? saveInlineEdit(activeCellEditor) : Promise.resolve(true);
}

let quickAddBusy = false;
const quickAddForm = document.getElementById("quick-add-form");
async function quickAddApplication(event) {
  event.preventDefault();
  if (quickAddBusy || !quickAddForm.reportValidity() || !await finishInlineEditing()) return;
  if (quickAddBusy) return; // Another submit may have resumed during the await above.
  const company = document.getElementById("quick-company");
  const position = document.getElementById("quick-position");
  const submit = document.getElementById("quick-add-submit");
  const errorArea = document.getElementById("quick-add-error");
  errorArea.hidden = true;
  if (!company.value.trim() || !position.value.trim()) {
    errorArea.textContent = "Company name and position are required.";
    errorArea.hidden = false;
    return;
  }
  quickAddBusy = true;
  company.disabled = position.disabled = submit.disabled = true;
  quickAddForm.setAttribute("aria-busy", "true");
  try {
    await managementRequest("/applications", {method: "POST", body: JSON.stringify({company_name: company.value.trim(), position: position.value.trim(), status: "Applied", applied_date: todayLocalDate()})});
  } catch (error) {
    errorArea.textContent = managementError(error);
    errorArea.hidden = false;
    return;
  } finally {
    quickAddBusy = false;
    company.disabled = position.disabled = submit.disabled = false;
    quickAddForm.setAttribute("aria-busy", "false");
  }
  quickAddForm.reset();
  managementNotification("Application added. Quick Add defaults to Applied and today’s local date.");
  await Promise.all([loadApplications(), loadStatistics(), loadUpcomingInterviews(), loadInsights()]);
  company.focus();
}
quickAddForm.addEventListener("submit", quickAddApplication);
