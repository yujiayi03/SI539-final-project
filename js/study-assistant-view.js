import { getExternalInterval } from "./external-event-time.js";
import { getAllTasks, getTaskById } from "./task-store.js";
import { getAllSessions, createSession, findSessionConflicts } from "./session-store.js";
import { generateStudyPlan, findSessionConflicts as findEngineConflicts } from "./scheduling-engine.js";
import {
  getPreferences,
  getDefaultPreferences,
  initializePreferencesStore,
  savePreferences,
} from "./study-preferences-store.js";
import { toLocalDateString, getMonday, getWeekRange } from "./session-manager.js";
import { openModal, showToast } from "./components.js";
import { getSchedulingEvents } from "./external-calendar-store.js";
import { timeToMinutes } from "./session-manager.js";

let suggestions = [];
let planResult = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function getAssistantSuggestionCount() {
  return suggestions.length;
}

export function renderStudyAssistant(planningMonday) {
  const tasks = getAllTasks().filter((task) => task.status === "todo" || task.status === "in_progress");
  const preferences = getPreferences();
  const enabledDays = Object.values(preferences.availability).filter((day) => day.enabled).length;
  const conflicts = [...findSessionConflicts()];
  const busyEvents = getSchedulingEvents();
  for (const session of getAllSessions()) {
    for (const event of busyEvents) {
      if (overlapsExternalEvent(session, event)) conflicts.push({ a: session, b: event });
    }
  }
  const weekLabel = getWeekRange(getMonday(planningMonday));

  return `
    <section class="study-assistant card" aria-labelledby="study-assistant-heading">
      <div class="study-assistant__header">
        <div class="study-assistant__title">
          <span class="study-assistant__icon" aria-hidden="true"><i data-lucide="sparkles"></i></span>
          <div>
            <h2 id="study-assistant-heading">Smart Study Assistant</h2>
            <p>Find the best times to work on your upcoming assignments.</p>
          </div>
        </div>
        <div class="study-assistant__actions">
          <button class="button button--secondary" type="button" data-assistant-action="preferences">
            <i data-lucide="sliders-horizontal"></i>Study Preferences
          </button>
          <button class="button button--primary" type="button" data-assistant-action="generate">
            <i data-lucide="wand-sparkles"></i>Generate Study Plan
          </button>
        </div>
      </div>
      <div class="study-assistant__summary">
        <span><strong>${tasks.length}</strong> tasks need attention</span>
        <span><strong>${enabledDays}</strong> study days enabled</span>
        <span>Planning week: <strong>${escapeHtml(weekLabel)}</strong></span>
      </div>
      ${conflicts.length ? renderConflictWarning(conflicts) : ""}
      ${suggestions.length || planResult ? renderSuggestions() : ""}
    </section>
  `;
}

function renderConflictWarning(conflicts) {
  return `
    <div class="conflict-warning" role="status">
      <i data-lucide="triangle-alert" aria-hidden="true"></i>
      <div>
        <strong>${conflicts.length} overlapping session${conflicts.length === 1 ? "" : "s"} found</strong>
        ${conflicts.map((conflict) => `
          <p>
            ${escapeHtml(conflict.a.title || "Study session")} and ${escapeHtml(conflict.b.title || "Study session")}
            overlap on ${escapeHtml(formatDate(conflict.a.date))}.
            <button class="text-button" type="button" data-assistant-action="edit-conflict" data-session-id="${escapeHtml(conflict.a.id)}">Edit session</button>
          </p>
        `).join("")}
      </div>
    </div>
  `;
}

function renderSuggestions() {
  if (!planResult) return "";
  const summary = planResult.summary;
  return `
    <div class="study-assistant__results">
      <div class="workload-summary" aria-label="Workload summary">
        <div><span>Remaining workload</span><strong>${formatMinutes(summary.totalRemainingMinutes)}</strong></div>
        <div><span>Already scheduled</span><strong>${formatMinutes(summary.existingScheduledMinutes)}</strong></div>
        <div><span>Newly proposed</span><strong>${formatMinutes(summary.proposedMinutes)}</strong></div>
        <div><span>Fully scheduled</span><strong>${summary.tasksFullyScheduled} / ${summary.tasksConsidered}</strong></div>
      </div>
      ${suggestions.length ? `
        <div class="assistant-results-header">
          <div>
            <h3>Proposed study sessions</h3>
            <p>These are suggestions only until you add them to the calendar.</p>
          </div>
          <button class="button button--primary" type="button" data-assistant-action="accept-all">
            Add All Suggestions
          </button>
        </div>
        <div class="suggestion-list">
          ${suggestions.map((proposal) => {
            const task = getTaskById(proposal.taskId);
            return `
              <article class="suggestion-card" data-suggestion-id="${escapeHtml(proposal.id)}">
                <div class="suggestion-card__main">
                  <div class="suggestion-card__badges">
                    <span class="badge badge--${escapeHtml(proposal.priority)}">${escapeHtml(proposal.priority)} priority</span>
                    <span class="suggestion-proposal-label">Proposed</span>
                  </div>
                  <h4>${escapeHtml(task?.title || proposal.title)}</h4>
                  ${task?.course || proposal.course ? `<p class="suggestion-card__course">${escapeHtml(task?.course || proposal.course)}</p>` : ""}
                  <p class="suggestion-card__time">
                    <i data-lucide="calendar" aria-hidden="true"></i>${escapeHtml(formatDate(proposal.date))}
                    <span>|</span>
                    ${escapeHtml(formatTime(proposal.startTime))} &ndash; ${escapeHtml(formatTime(proposal.endTime))}
                                        <span>|</span>${proposal.durationMinutes} min
                  </p>
                  ${proposal.dueDate ? `<p class="suggestion-card__deadline">Deadline: ${escapeHtml(formatDate(proposal.dueDate))}</p>` : "<p>No deadline</p>"}
                  <p class="suggestion-card__explanation">${escapeHtml(proposal.explanation)}</p>
                </div>
                <div class="suggestion-card__actions">
                  <button class="button button--primary" type="button" data-assistant-action="accept" data-suggestion-id="${escapeHtml(proposal.id)}">Add to Calendar</button>
                  <button class="icon-button" type="button" data-assistant-action="dismiss" data-suggestion-id="${escapeHtml(proposal.id)}" aria-label="Dismiss suggestion for ${escapeHtml(proposal.title)}">
                    <i data-lucide="x"></i>
                  </button>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      ` : `
        <section class="empty-state suggestion-empty" aria-label="No suggestions">
          <div>
            <span class="empty-state__icon" aria-hidden="true"><i data-lucide="circle-check"></i></span>
            <h3>No suggested sessions remain</h3>
            <p>Generate a new plan after making changes to tasks or availability.</p>
          </div>
        </section>
      `}
      ${planResult.unscheduledTasks.length ? `
        <section class="unscheduled-section" aria-labelledby="unscheduled-heading">
          <h3 id="unscheduled-heading">Tasks needing more available time</h3>
          ${planResult.unscheduledTasks.map((item) => `
            <div class="unscheduled-item">
              <i data-lucide="clock-alert" aria-hidden="true"></i>
              <div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.reason)}</p></div>
            </div>
          `).join("")}
        </section>
      ` : ""}
    </div>
  `;
}

function formatMinutes(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

export function bindStudyAssistantEvents(planningMonday, rerender) {
  document.querySelectorAll("[data-assistant-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.assistantAction;
      if (action === "preferences") openPreferences();
      if (action === "generate") {
        planResult = generateStudyPlan({
          tasks: getAllTasks(),
          sessions: getAllSessions(),
          externalEvents: getSchedulingEvents(),
          planningMonday,
          preferences: getPreferences(),
          now: new Date(),
        });
        suggestions = [...planResult.proposals];
        rerender();
        showToast(`${suggestions.length} study suggestion${suggestions.length === 1 ? "" : "s"} generated.`);
      }
      if (action === "dismiss") {
        suggestions = suggestions.filter((item) => item.id !== button.dataset.suggestionId);
        rerender();
      }
      if (action === "accept") acceptSuggestion(button.dataset.suggestionId, rerender);
      if (action === "accept-all") confirmAcceptAll(rerender);
      if (action === "edit-conflict") {
        window.dispatchEvent(new CustomEvent("planner:edit-session", {
          detail: { sessionId: button.dataset.sessionId },
        }));
      }
    });
  });
}

function overlapsExternalEvent(session, event) {
  if (event.blocksStudyTime === false) return false;
  const interval = getExternalInterval(event, session.date);
  return Boolean(interval && timeToMinutes(session.startTime) < interval[1]
    && timeToMinutes(session.endTime) > interval[0]);
}

function acceptSuggestion(suggestionId, rerender) {
  const suggestion = suggestions.find((item) => item.id === suggestionId);
  if (!suggestion) return;
  const task = getTaskById(suggestion.taskId);
  if (!task || !["todo", "in_progress"].includes(task.status)) {
    showToast("This task is no longer eligible for study planning.", "error");
    suggestions = suggestions.filter((item) => item.id !== suggestionId);
    rerender();
    return;
  }

  const latestSessions = getAllSessions();
  const conflict = latestSessions.find((session) =>
    session.date === suggestion.date &&
    suggestion.startTime < session.endTime &&
    suggestion.endTime > session.startTime
  );
  if (conflict || getSchedulingEvents().some((event) => overlapsExternalEvent(suggestion, event))) {
    showToast("This time conflicts with a calendar session. Regenerate the plan.", "error");
    return;
  }

  const result = createSession({
    taskId: task.id,
    title: task.title,
    date: suggestion.date,
    startTime: suggestion.startTime,
    endTime: suggestion.endTime,
    notes: "Scheduled by Smart Study Assistant",
  });
  if (!result.ok) {
    showToast(result.errors.endTime || result.errors.form || "Suggestion could not be added.", "error");
    return;
  }

  suggestions = suggestions.filter((item) => item.id !== suggestionId);
  rerender();
  showToast("Study session added to the calendar.");
}

function confirmAcceptAll(rerender) {
  if (!suggestions.length) return;
  const totalMinutes = suggestions.reduce((total, item) => total + item.durationMinutes, 0);
  openModal("Add all suggestions", `
    <p>Add <strong>${suggestions.length} study sessions</strong> totaling <strong>${formatMinutes(totalMinutes)}</strong> to the calendar?</p>
    <div class="modal-actions">
      <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
      <button class="button button--primary" type="button" data-assistant-confirm-all>Confirm and Add All</button>
    </div>
  `);
  document.querySelector("[data-assistant-confirm-all]").addEventListener("click", () => {
    const before = getAllSessions();
    const busyEvents = getSchedulingEvents();
    let savedCount = 0;
    const latestSuggestions = [...suggestions];
    const proposedIntervals = [];

    latestSuggestions.forEach((suggestion) => {
      const task = getTaskById(suggestion.taskId);
      if (!task || !["todo", "in_progress"].includes(task.status)) return;

      const conflicts = [...before, ...proposedIntervals].some((session) =>
        session.date === suggestion.date &&
        suggestion.startTime < session.endTime &&
        suggestion.endTime > session.startTime
      );
      if (conflicts || busyEvents.some((event) => overlapsExternalEvent(suggestion, event))) return;

      const result = createSession({
        taskId: task.id,
        title: task.title,
        date: suggestion.date,
        startTime: suggestion.startTime,
        endTime: suggestion.endTime,
        notes: "Scheduled by Smart Study Assistant",
      });
      if (result.ok) {
        savedCount += 1;
        proposedIntervals.push(result.session);
      }
    });

    document.querySelector("#app-modal").close();
    if (savedCount === latestSuggestions.length) {
      suggestions = [];
      showToast(`${savedCount} study sessions added.`);
    } else {
      suggestions = suggestions.filter((item) =>
        !proposedIntervals.some((session) =>
          session.taskId === item.taskId &&
          session.date === item.date &&
          session.startTime === item.startTime
        )
      );
      showToast(`${savedCount} of ${latestSuggestions.length} sessions added; others conflicted or became unavailable.`, "error");
    }
    rerender();
  });
}

export function openPreferences() {
  const preferences = getPreferences();
  const days = [
    ["monday", "Monday"],
    ["tuesday", "Tuesday"],
    ["wednesday", "Wednesday"],
    ["thursday", "Thursday"],
    ["friday", "Friday"],
    ["saturday", "Saturday"],
    ["sunday", "Sunday"],
  ];

  openModal("Study preferences", `
    <form id="study-preferences-form" novalidate>
      <p class="preferences-intro">These starter preferences are editable and only affect generated suggestions.</p>
      <div class="availability-grid">
        ${days.map(([key, label]) => {
          const day = preferences.availability[key];
          return `
            <fieldset class="availability-row">
              <legend>${label}</legend>
              <label class="availability-toggle">
                <input type="checkbox" name="${key}-enabled" ${day.enabled ? "checked" : ""} />
                Available
              </label>
              <label>Start
                <input type="time" name="${key}-start" value="${escapeHtml(day.startTime)}" />
              </label>
              <label>End
                <input type="time" name="${key}-end" value="${escapeHtml(day.endTime)}" />
              </label>
              <p class="field-error" id="${key}-error"></p>
            </fieldset>
          `;
        }).join("")}
      </div>
      <div class="form-grid preference-settings">
        <div class="form-field">
          <label for="preferred-duration">Preferred session duration</label>
          <select id="preferred-duration" name="preferredDuration">
            ${[25, 50, 60, 75, 90].map((value) => `<option value="${value}"${preferences.preferredDuration === value ? " selected" : ""}>${value} minutes</option>`).join("")}
          </select>
        </div>
        <div class="form-field">
          <label for="break-minutes">Break between sessions</label>
          <select id="break-minutes" name="breakMinutes">
            ${[0, 5, 10, 15].map((value) => `<option value="${value}"${preferences.breakMinutes === value ? " selected" : ""}>${value} minutes</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="form-field">
        <label for="daily-limit">Maximum study time per day</label>
        <input id="daily-limit" name="maxStudyMinutesPerDay" type="number" min="25" max="720" value="${preferences.maxStudyMinutesPerDay}" />
        <p class="field-error" id="daily-limit-error"></p>
      </div>
      <p class="field-error form-error" id="preferences-form-error"></p>
      <div class="modal-actions">
        <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
        <button class="button button--primary" type="submit">Save preferences</button>
      </div>
    </form>
  `);

  const form = document.querySelector("#study-preferences-form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const next = getDefaultPreferences();
    ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].forEach((day) => {
      next.availability[day] = {
        enabled: data[`${day}-enabled`] === "on",
        startTime: data[`${day}-start`] || "",
        endTime: data[`${day}-end`] || "",
      };
    });
    next.preferredDuration = Number(data.preferredDuration);
    next.breakMinutes = Number(data.breakMinutes);
    next.maxStudyMinutesPerDay = Number(data.maxStudyMinutesPerDay);

    const result = savePreferences(next);
    if (!result.ok) {
      Object.entries(result.errors).forEach(([key, message]) => {
        const target = document.querySelector(`#${key}-error`);
        if (target) target.textContent = message;
      });
      document.querySelector("#preferences-form-error").textContent = result.errors.form || "";
      return;
    }
    document.querySelector("#app-modal").close();
    showToast("Study preferences saved.");
  });
}
