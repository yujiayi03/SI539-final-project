import {
  getSources,
  getCalendarSourceStyles,
  CALENDAR_COLOR_PALETTE,
  getCalendarColor,
  getEvents,
  updateCalendarSource,
  disconnectCalendarSource,
} from "./external-calendar-store.js";
import { persistImportedCalendar, getCalendarImport } from "./calendar-import-store.js";
import { parseIcsFile } from "./ical-parser.js";
import { openModal, showToast } from "./components.js";
import { getAllTasks, createTask } from "./task-store.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function renderConnectedCalendars() {
  const sources = getSources();
  const sourceStyles = getCalendarSourceStyles(sources);
  return `
    <section class="connected-calendars card" aria-labelledby="connected-calendars-heading">
      <div class="connected-calendars__header">
        <div>
          <h2 id="connected-calendars-heading">Imported Calendars</h2>
          <p>Local .ics file imports</p>
        </div>
        <button class="button button--secondary" type="button" data-calendar-action="import">
          <i data-lucide="upload"></i>Import Calendar
        </button>
      </div>
      ${sources.length ? `
        <div class="calendar-source-list">
          ${sources.map((source) => `
            <article class="calendar-source" style="${sourceStyles.get(source.id)}">
              <span class="calendar-source__icon" aria-hidden="true"><i data-lucide="${source.type === "canvas" ? "graduation-cap" : "calendar"}"></i></span>
              <div class="calendar-source__body">
                <div class="calendar-source__title"><strong>${escapeHtml(source.name)}</strong></div>
                <p>${source.type === "canvas" ? "Canvas" : "iCalendar"} | ${source.eventCount || 0} events | Imported ${escapeHtml(new Date(source.importedAt).toLocaleDateString())}</p>
              </div>
              <div class="calendar-source__controls">
                <label class="source-toggle"><input type="checkbox" data-calendar-action="toggle-visible" data-source-id="${escapeHtml(source.id)}" ${source.visible ? "checked" : ""}> Visible</label>
                <label class="source-toggle"><input type="checkbox" data-calendar-action="toggle-scheduling" data-source-id="${escapeHtml(source.id)}" ${source.includeInScheduling ? "checked" : ""}> Schedule around</label>
                <button class="icon-button" type="button" data-calendar-action="replace" data-source-id="${escapeHtml(source.id)}" aria-label="Replace ${escapeHtml(source.name)}">
                  <i data-lucide="refresh-cw"></i>
                </button>
                <button class="icon-button" type="button" data-calendar-action="edit" data-source-id="${escapeHtml(source.id)}" aria-label="Calendar settings for ${escapeHtml(source.name)}">
                  <i data-lucide="pencil"></i>
                </button>
                <button class="icon-button task-delete-button" type="button" data-calendar-action="remove" data-source-id="${escapeHtml(source.id)}" aria-label="Remove ${escapeHtml(source.name)}">
                  <i data-lucide="trash-2"></i>
                </button>
              </div>
            </article>
          `).join("")}
        </div>
      ` : `<div class="connected-calendars__empty"><p>No calendars imported. Your data remains in this browser.</p></div>`}
      <p class="privacy-note">Your imported calendars and planner information are processed and stored in this browser. They are not uploaded to an external server.</p>
    </section>
  `;
}

export function bindCalendarConnectionEvents(rerender) {
  document.querySelectorAll("[data-calendar-action]").forEach((button) => {
    button.addEventListener("change", async () => {
      const action = button.dataset.calendarAction;
      if (action === "toggle-visible") {
        await updateCalendarSource(button.dataset.sourceId, { visible: button.checked });
        rerender();
      }
      if (action === "toggle-scheduling") {
        await updateCalendarSource(button.dataset.sourceId, { includeInScheduling: button.checked });
        rerender();
      }
    });
    button.addEventListener("click", () => {
      const action = button.dataset.calendarAction;
      if (action === "import") openImportModal(null, rerender);
      if (action === "replace") openImportModal(button.dataset.sourceId, rerender);
      if (action === "edit") openEditCalendar(button.dataset.sourceId, rerender);
      if (action === "remove") openRemoveCalendar(button.dataset.sourceId, rerender);
    });
  });
}

function openImportModal(existingId, rerender) {
  const existing = existingId ? getCalendarImport(existingId) : null;
  openModal(existing ? "Replace calendar" : "Import calendar", `
    <form id="calendar-import-form" novalidate>
      <p class="calendar-instructions">Download an .ics file from Canvas or another calendar app, then select it below. Private calendar URLs are not needed.</p>
      <div class="form-grid">
        <div class="form-field">
          <label for="calendar-import-name">Calendar name</label>
          <input id="calendar-import-name" name="name" maxlength="100" value="${escapeHtml(existing?.name || "")}">
        </div>
      </div>
      <div class="form-field">
        <label for="calendar-import-file">ICS file</label>
        <input id="calendar-import-file" name="file" type="file" accept=".ics,text/calendar">
        <p class="field-error" id="calendar-import-error"></p>
      </div>
      <label class="source-toggle"><input type="checkbox" name="includeInScheduling" ${existing?.includeInScheduling !== false ? "checked" : ""}> Consider for scheduling</label>
      <label class="source-toggle"><input type="checkbox" name="allDayBlocksTime" ${existing?.allDayBlocksTime ? "checked" : ""}> All-day events block study time</label>
      <div id="calendar-import-preview" aria-live="polite"></div>
      <div class="modal-actions">
        <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
        <button class="button button--primary" type="submit" id="confirm-calendar-import" disabled>Confirm Import</button>
      </div>
    </form>
  `);

  let parsed = null;
  const form = document.querySelector("#calendar-import-form");
  const fileInput = form.querySelector("#calendar-import-file");
  const preview = form.querySelector("#calendar-import-preview");
  const confirm = form.querySelector("#confirm-calendar-import");
  const sourceId = existingId || `calendar_${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    parsed = null;
    confirm.disabled = true;
    preview.innerHTML = "";
    document.querySelector("#calendar-import-error").textContent = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".ics") && file.type !== "text/calendar") {
      document.querySelector("#calendar-import-error").textContent = "Select an .ics or text/calendar file.";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      document.querySelector("#calendar-import-error").textContent = "The selected file exceeds 5 MB.";
      return;
    }
    document.querySelector("#calendar-import-error").textContent = "";
    try {
      const text = await file.text();
      parsed = parseIcsFile(text, sourceId);
      if (!existingId) {
        const signature = parsed.events.map((item) => `${item.externalUid}|${item.recurrenceId || ""}`).sort().join(";");
        const duplicateSource = getSources().find((source) => {
          const existingSignature = getEvents().filter((item) => item.sourceId === source.id)
            .map((item) => `${item.externalUid}|${item.recurrenceId || ""}`).sort().join(";");
          return signature && existingSignature === signature;
        });
        if (duplicateSource) {
          parsed = null;
          document.querySelector("#calendar-import-error").textContent = `This file appears to match "${duplicateSource.name}". Use Replace on that calendar to update it.`;
          return;
        }
      }
      const range = parsed.dateRange
        ? `${parsed.dateRange.start} to ${parsed.dateRange.end}`
        : "No valid dated events";
      preview.innerHTML = `
        <section class="import-preview" aria-label="Calendar import preview">
          <h3>Import preview</h3>
          <p><strong>${parsed.events.length}</strong> valid events | <strong>${parsed.skipped}</strong> skipped</p>
          <p>Date range: ${escapeHtml(range)}</p>
          ${parsed.recurring ? `<p>${parsed.recurring} recurring event source(s); past 90 days and future 365 days are included.</p>` : ""}
          ${parsed.maxExceeded ? "<p>Some expanded recurring events were limited for browser performance.</p>" : ""}
          ${parsed.skippedEvents?.length ? `<details><summary>Skipped event details</summary><ul>${parsed.skippedEvents.slice(0, 10).map((item) => `<li>${escapeHtml(item.title)}: ${escapeHtml(item.reason)}</li>`).join("")}</ul></details>` : ""}
          <ul>${parsed.events.slice(0, 5).map((event) => `<li>${escapeHtml(event.title)}</li>`).join("")}</ul>
        </section>
      `;
      confirm.disabled = parsed.events.length === 0;
    } catch (error) {
      document.querySelector("#calendar-import-error").textContent = error.message;
      preview.innerHTML = "";
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!parsed) return;
    const data = Object.fromEntries(new FormData(form).entries());
    const sourceEvents = parsed.events.map((event) => ({ ...event, sourceId, blocksStudyTime: true }));
    const result = persistImportedCalendar({
      id: sourceId,
      name: data.name || "Imported Calendar",
      type: existing?.type || "ical",
      visible: existing?.visible ?? true,
      includeInScheduling: data.includeInScheduling === "on",
      allDayBlocksTime: data.allDayBlocksTime === "on",
    }, sourceEvents);
    if (!result.ok) {
      document.querySelector("#calendar-import-error").textContent = result.errors.form;
      return;
    }
    document.querySelector("#app-modal").close();
    rerender();
    showToast(existingId ? "Calendar replaced." : "Calendar imported.");
  });
}

function openEditCalendar(sourceId, rerender) {
  const source = getCalendarImport(sourceId);
  if (!source) return;
  const selectedColor = getCalendarColor(source, getSources());
  openModal("Calendar settings", `
    <form id="calendar-settings-form" novalidate>
      <div class="form-field"><label for="calendar-edit-name">Display name</label><input id="calendar-edit-name" name="name" maxlength="100" value="${escapeHtml(source.name)}"></div>
      <div class="form-field">
        <label for="calendar-edit-color">Calendar color</label>
        <select id="calendar-edit-color" name="color">
          ${CALENDAR_COLOR_PALETTE.map((color) => `<option value="${color.id}"${selectedColor === color.id ? " selected" : ""}>${color.label}</option>`).join("")}
        </select>
      </div>
      <label class="source-toggle"><input type="checkbox" name="visible" ${source.visible ? "checked" : ""}> Visible in planner</label>
      <label class="source-toggle"><input type="checkbox" name="includeInScheduling" ${source.includeInScheduling ? "checked" : ""}> Consider for scheduling</label>
      <label class="source-toggle"><input type="checkbox" name="allDayBlocksTime" ${source.allDayBlocksTime ? "checked" : ""}> All-day events block study time</label>
      <p id="calendar-settings-error" class="field-error" role="status"></p>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-modal-close>Cancel</button><button class="button button--primary" type="submit">Save settings</button></div>
    </form>
  `);
  document.querySelector("#calendar-settings-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await updateCalendarSource(sourceId, {
        name: data.name,
        color: data.color,
        visible: data.visible === "on",
        includeInScheduling: data.includeInScheduling === "on",
        allDayBlocksTime: data.allDayBlocksTime === "on",
      });
    } catch (error) {
      document.querySelector("#calendar-settings-error").textContent = error.message;
      return;
    }
    document.querySelector("#app-modal").close();
    rerender();
    showToast("Calendar settings saved.");
  });
}

function openRemoveCalendar(sourceId, rerender) {
  const source = getCalendarImport(sourceId);
  if (!source) return;
  openModal("Remove imported calendar", `
    <p>Remove <strong>${escapeHtml(source.name)}</strong> and its imported events? Personal tasks and study sessions will remain unchanged.</p>
    <div class="modal-actions"><button class="button button--secondary" type="button" data-modal-close>Cancel</button><button class="button button--destructive" type="button" data-confirm-remove-calendar="${escapeHtml(sourceId)}">Remove calendar</button></div>
  `);
  document.querySelector("[data-confirm-remove-calendar]").addEventListener("click", async (event) => {
    await disconnectCalendarSource(event.currentTarget.dataset.confirmRemoveCalendar);
    document.querySelector("#app-modal").close();
    rerender();
    showToast("Imported calendar removed.");
  });
}

export function openExternalEventDetails(event) {
  const source = getSources().find((item) => item.id === event.sourceId);
  openModal("Imported calendar event", `
    <div class="external-event-details">
      <span class="external-event-label">${escapeHtml(source?.name || "Imported calendar")}</span>
      <h3>${escapeHtml(event.title)}</h3>
      ${event.location ? `<p><strong>Location:</strong> ${escapeHtml(event.location)}</p>` : ""}
      ${event.description ? `<p>${escapeHtml(event.description)}</p>` : ""}
      ${event.allDay
        ? `<p><strong>Dates:</strong> ${escapeHtml(event.startDate)} &ndash; ${escapeHtml(event.endDate || event.startDate)} (All day)</p>`
        : `<p><strong>Time:</strong> ${escapeHtml(new Date(event.startAt).toLocaleString())} &ndash; ${escapeHtml(new Date(event.endAt).toLocaleString())}</p>`}
      ${event.externalUrl ? `<p><a class="text-button" href="${escapeHtml(event.externalUrl)}" target="_blank" rel="noopener noreferrer">Open original event</a></p>` : ""}
      <p class="read-only-note">Read-only imported event</p>
    </div>
    <div class="modal-actions">
      <button class="button button--secondary" type="button" data-create-task-from-import="${escapeHtml(event.id)}">Create Task</button>
      <button class="button button--primary" type="button" data-modal-close>Close</button>
    </div>
  `);

  document.querySelector("[data-create-task-from-import]")?.addEventListener("click", () => {
    openCreateTaskFromImportedEvent(event, source);
  });
}

function openCreateTaskFromImportedEvent(event, source) {
  openModal("Create task from event", `
    <p>Create a task from <strong>${escapeHtml(event.title)}</strong>? Review it before saving.</p>
    <form id="imported-task-form" novalidate>
      <div class="form-field"><label for="imported-task-title">Title</label><input id="imported-task-title" name="title" aria-label="Task title" maxlength="100" value="${escapeHtml(event.title)}"></div>
      <div class="form-field"><label for="imported-task-description">Description</label><textarea id="imported-task-description" name="description" rows="3">${escapeHtml(event.description || "")}</textarea></div>
      <div class="form-field"><label for="imported-task-due">Due date</label><input id="imported-task-due" name="dueDate" type="date" value="${escapeHtml(event.allDay ? event.startDate : event.startAt.slice(0, 10))}"></div>
      <p class="field-error" id="imported-task-error"></p>
      <div class="modal-actions"><button class="button button--secondary" type="button" data-modal-close>Cancel</button><button class="button button--primary" type="submit">Create Task</button></div>
    </form>
  `);
  document.querySelector("#imported-task-form").addEventListener("submit", (submitEvent) => {
    submitEvent.preventDefault();
    const existing = getAllTasks().some((task) =>
      task.externalSource?.sourceId === event.sourceId &&
      task.externalSource?.externalUid === event.externalUid
    );
    if (existing) {
      document.querySelector("#imported-task-error").textContent = "A task for this event already exists.";
      return;
    }
    const data = Object.fromEntries(new FormData(submitEvent.currentTarget).entries());
    const result = createTask({
      ...data,
      course: source?.name || null,
      priority: "medium",
      estimatedMinutes: 60,
      status: "todo",
      externalSource: {
        sourceId: event.sourceId,
        externalUid: event.externalUid,
        recurrenceId: event.recurrenceId,
      },
    });
    if (!result.ok) {
      document.querySelector("#imported-task-error").textContent = result.errors.title || "Task could not be created.";
      return;
    }
    document.querySelector("#app-modal").close();
    showToast("Task created from imported event.");
  });
}
