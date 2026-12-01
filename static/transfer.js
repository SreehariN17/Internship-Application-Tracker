"use strict";

const importDialog = document.getElementById("import-dialog");
const importFormat = document.getElementById("import-format");
const importError = document.getElementById("import-error");
const importConfirm = document.getElementById("import-confirm");
const importIncludeDuplicates = document.getElementById("import-include-duplicates");
let transferBusy = false;
let importPreview = null;
let importPayload = null;
let importMapping = null;
let importGeneration = 0;

function showImportError(error) {
  importError.textContent = managementError(error);
  importError.hidden = false;
  importError.focus();
}

function invalidateImport(resetMapping = false) {
  importGeneration += 1;
  importPayload = null;
  importConfirm.disabled = true;
  document.getElementById("import-preview-section").hidden = true;
  document.getElementById("import-message").textContent = "Source or mapping changed. Read & Preview again before importing.";
  if (resetMapping) {
    importMapping = null;
    importPreview = null;
    document.getElementById("import-mapping-section").hidden = true;
  }
}

function setTransferBusy(value) {
  transferBusy = value;
  for (const id of ["import-fields", "import-close", "import-cancel", "import-preview-button", "import-include-duplicates"]) {
    document.getElementById(id).disabled = value;
  }
  for (const checkbox of document.getElementById("import-preview-body").querySelectorAll("input")) {
    checkbox.disabled = value || checkbox.dataset.invalid === "true" || (checkbox.dataset.duplicate === "true" && !importIncludeDuplicates.checked);
  }
  importDialog.setAttribute("aria-busy", String(value));
  updateImportSelection();
}

function selectedImportRows() {
  return Array.from(document.getElementById("import-preview-body").querySelectorAll("input"))
    .filter(input => input.checked && input.dataset.invalid !== "true")
    .map(input => Number(input.dataset.row));
}

function updateImportSelection() {
  importConfirm.disabled = transferBusy || !importPayload || !selectedImportRows().length;
}

async function openImportDialog() {
  if (importDialog.open || transferBusy) return;
  // Never replace an unsaved/failed inline edit with a modal.
  if (!await finishInlineEditing()) return;
  if (importDialog.open) return;
  document.getElementById("import-source-form").reset();
  importFormat.value = "csv";
  importIncludeDuplicates.checked = false;
  importError.hidden = true;
  importMapping = null;
  importPreview = null;
  importPayload = null;
  importGeneration += 1;
  document.getElementById("import-preview-section").hidden = true;
  document.getElementById("import-mapping-section").hidden = true;
  document.getElementById("import-upload-field").hidden = false;
  document.getElementById("import-paste-field").hidden = true;
  document.getElementById("import-preview-body").replaceChildren();
  document.getElementById("import-message").textContent = "Choose a source, then read and preview it. No records have been saved.";
  document.getElementById("import-template").href = "/applications/import/template?local_date=" + todayLocalDate();
  setTransferBusy(false);
  importDialog.showModal();
  importFormat.focus();
}

function renderImportMapping(preview) {
  const container = document.getElementById("import-mapping");
  container.replaceChildren();
  const labels = {company_name: "Company (required)", position: "Position (required)", status: "Status", applied_date: "Applied Date", notes: "Notes", job_posting_url: "Job Posting URL", application_portal_url: "Application Portal URL"};
  importMapping = {...preview.mapping};
  for (const [field, labelText] of Object.entries(labels)) {
    const wrapper = document.createElement("div");
    wrapper.className = "form-field";
    const label = document.createElement("label");
    label.textContent = labelText;
    const select = document.createElement("select");
    select.id = "import-map-" + field;
    label.htmlFor = select.id;
    for (const [value, title] of [["", "Not mapped / ignored"], ...preview.headers.map((header, index) => [String(index), (index + 1) + ": " + (header || "Unnamed column")])]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = title;
      select.append(option);
    }
    select.value = preview.mapping[field] === null ? "" : String(preview.mapping[field]);
    select.addEventListener("change", () => {
      importMapping[field] = select.value === "" ? null : Number(select.value);
      invalidateImport();
    });
    wrapper.append(label, select);
    container.append(wrapper);
  }
  document.getElementById("import-mapping-section").hidden = false;
}

function renderImportPreview(preview) {
  const body = document.getElementById("import-preview-body");
  body.replaceChildren();
  const summary = preview.summary;
  document.getElementById("import-summary").textContent = "Total: " + summary.total + " · Valid: " + summary.valid + " · Invalid: " + summary.invalid + " · Potential duplicates: " + summary.duplicates + " · Rows with defaults: " + summary.defaulted;
  for (const row of preview.rows) {
    const tr = document.createElement("tr");
    const selectedCell = document.createElement("td");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.row = row.row;
    checkbox.dataset.invalid = String(!row.valid);
    checkbox.dataset.duplicate = String(row.duplicate);
    checkbox.checked = row.valid && (!row.duplicate || importIncludeDuplicates.checked);
    checkbox.disabled = !row.valid || (row.duplicate && !importIncludeDuplicates.checked);
    checkbox.setAttribute("aria-label", "Import spreadsheet row " + row.row);
    checkbox.addEventListener("change", updateImportSelection);
    selectedCell.append(checkbox);
    const details = [...row.errors];
    if (row.duplicate) details.push("Potential duplicate: " + row.duplicate_sources.join(", "));
    if (row.defaults.length) details.push("Defaulted: " + row.defaults.join(", "));
    tr.append(selectedCell, createCell(row.row));
    for (const field of ["company_name", "position", "status", "applied_date", "notes", "job_posting_url", "application_portal_url"]) tr.append(createCell(row.application[field]));
    tr.append(createCell(details.join("; ") || "Valid", row.valid ? "" : "import-invalid"));
    body.append(tr);
  }
  document.getElementById("import-preview-section").hidden = false;
  updateImportSelection();
}

async function previewSpreadsheet(event) {
  event.preventDefault();
  if (transferBusy) return;
  importPayload = null;
  importError.hidden = true;
  const generation = importGeneration;
  setTransferBusy(true);
  document.getElementById("import-message").textContent = "Parsing and validating spreadsheet…";
  try {
    let text;
    if (importFormat.value === "csv") {
      const file = document.getElementById("import-file").files[0];
      if (!file) throw new Error("Choose a UTF-8 CSV file first.");
      if (file.size > 2 * 1024 * 1024) throw new Error("Use a file no larger than 2 MB.");
      // Fatal decoding rejects legacy encodings instead of silently replacing characters.
      const buffer = await file.arrayBuffer();
      try { text = new TextDecoder("utf-8", {fatal: true}).decode(buffer); }
      catch (error) { throw new Error("Use a valid UTF-8 CSV file, or paste spreadsheet cells instead."); }
    } else text = document.getElementById("import-paste").value;
    if (new Blob([text]).size > 2 * 1024 * 1024) throw new Error("Use no more than 2 MB of input.");
    const payload = {text, format: importFormat.value, local_date: todayLocalDate()};
    if (importMapping !== null) payload.mapping = {...importMapping};
    const result = await managementRequest("/applications/import/preview", {method: "POST", body: JSON.stringify(payload)});
    if (generation !== importGeneration || !importDialog.open) return;
    importPreview = result;
    importPayload = payload;
    renderImportMapping(result);
    importIncludeDuplicates.checked = false; // Every new preview starts with safe skip defaults.
    renderImportPreview(result);
    document.getElementById("import-message").textContent = "Review normalized rows, defaults, duplicates, and errors. Adjust source or mappings and preview again as needed. Nothing has been saved.";
  } catch (error) {
    showImportError(error);
    document.getElementById("import-message").textContent = "Preview failed. Correct the source and try again; no records were saved.";
  } finally {
    setTransferBusy(false);
  }
}

async function commitSpreadsheetImport() {
  if (transferBusy || !importPayload) return;
  const selected = selectedImportRows();
  if (!selected.length) return;
  setTransferBusy(true);
  importError.hidden = true;
  document.getElementById("import-message").textContent = "Rechecking and importing selected applications…";
  let result;
  try {
    result = await managementRequest("/applications/import", {method: "POST", body: JSON.stringify({
      ...importPayload, selected_rows: selected, include_duplicates: importIncludeDuplicates.checked,
    })});
  } catch (error) {
    showImportError(error);
    document.getElementById("import-message").textContent = "Import was not confirmed. Your preview and source are retained. Review the error before retrying.";
    return;
  } finally {
    setTransferBusy(false);
  }
  importDialog.close();
  importPayload = null;
  document.getElementById("import-source-form").reset();
  managementNotification("Imported " + result.imported + " applications; skipped " + result.skipped + ".");
  await Promise.all([loadApplications(), loadStatistics(), loadUpcomingInterviews(), loadInsights()]);
  if (applicationsState !== "error") {
    const visible = new Set(Array.from(tableBody.children, row => Number(row.dataset.applicationId)));
    const hidden = result.imported_ids.filter(id => !visible.has(id)).length;
    if (hidden) notification.textContent += " " + hidden + " imported applications are hidden by active filters. Clear filters to view them.";
  } else notification.textContent += " Refresh the page to reload the application list.";
}

let exportBusy = false;
async function exportSpreadsheet() {
  if (exportBusy || !await finishInlineEditing()) return;
  if (exportBusy) return;
  const button = document.getElementById("export-applications");
  const scope = document.getElementById("export-scope").value;
  if (scope !== "all" && ["loading", "error"].includes(applicationsState)) {
    managementNotification("Wait for a successful application list load before exporting the current view.");
    return;
  }
  const payload = {local_date: todayLocalDate()};
  if (scope !== "all") payload.application_ids = Array.from(tableBody.children, row => Number(row.dataset.applicationId));
  exportBusy = true;
  button.disabled = true;
  try {
    const response = await fetch("/applications/export", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || "Couldn’t export applications.");
    }
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "scarlettrack-applications-" + payload.local_date + ".csv";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    managementNotification("CSV downloaded. It contains flat application fields only, not interviews or saved emails; it is not a full database backup.");
  } catch (error) {
    managementNotification("Export failed: " + managementError(error));
  } finally {
    exportBusy = false;
    button.disabled = false;
  }
}

document.getElementById("open-import").addEventListener("click", openImportDialog);
document.getElementById("import-source-form").addEventListener("submit", previewSpreadsheet);
importConfirm.addEventListener("click", commitSpreadsheetImport);
for (const id of ["import-close", "import-cancel"]) document.getElementById(id).addEventListener("click", () => { if (!transferBusy) importDialog.close(); });
importDialog.addEventListener("cancel", event => { if (transferBusy) event.preventDefault(); });
importDialog.addEventListener("close", () => {
  importGeneration += 1;
  importPayload = null;
  document.getElementById("open-import").focus();
});
importFormat.addEventListener("change", () => {
  document.getElementById("import-upload-field").hidden = importFormat.value !== "csv";
  document.getElementById("import-paste-field").hidden = importFormat.value !== "tsv";
  invalidateImport(true);
});
document.getElementById("import-file").addEventListener("change", () => invalidateImport(true));
document.getElementById("import-paste").addEventListener("input", () => invalidateImport(true));
importIncludeDuplicates.addEventListener("change", () => {
  for (const checkbox of document.getElementById("import-preview-body").querySelectorAll("input")) {
    if (checkbox.dataset.duplicate === "true" && checkbox.dataset.invalid !== "true") {
      checkbox.checked = importIncludeDuplicates.checked;
      checkbox.disabled = !importIncludeDuplicates.checked;
    }
  }
  updateImportSelection();
});
document.getElementById("export-applications").addEventListener("click", exportSpreadsheet);
