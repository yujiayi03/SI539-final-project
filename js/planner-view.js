import { getAllTasks, getTaskById } from "./task-store.js";
import {
  getAllSessions,
  getSessionById,
  getSessionsForDate,
  createSession,
  updateSession,
  deleteSession,
} from "./session-store.js";
import {
  toLocalDateString,
  getMonday,
  getWeekDates,
  getWeekRange,
  addDays,
  timeToMinutes,
  formatTime,
  minutesToTime,
  parseLocalDate,
} from "./session-manager.js";
import { openModal, showToast } from "./components.js";
import {
  renderStudyAssistant,
  bindStudyAssistantEvents,
} from "./study-assistant-view.js";
import {
  renderConnectedCalendars,
  bindCalendarConnectionEvents,
} from "./calendar-import-view.js";
import { getSources, getEvents, getCalendarSourceHues } from "./external-calendar-store.js";
import { exportLocalSessions } from "./calendar-export.js";
import { openExternalEventDetails } from "./calendar-import-view.js";
import { getExternalInterval } from "./external-event-time.js";

const mainContent = document.querySelector("#main-content");
let selectedMonday = getMonday(new Date());
let mobileSelectedDate = toLocalDateString(new Date());
let viewportMode = window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop";
let calendarView = "week";
let selectedMonth = getMonthStart(new Date());
let suppressSessionClickUntil = 0;
let draggingController = null;

window.addEventListener("resize", () => {
  const nextMode = window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop";
  if (nextMode !== viewportMode) {
    viewportMode = nextMode;
    if (window.location.hash === "#planner") renderPlannerPage();
  }
});

window.addEventListener("planner:edit-session", (event) => {
  openSessionForm(event.detail?.sessionId);
});

window.addEventListener("preferences:changed", () => {
  if (window.location.hash === "#planner") renderPlannerPage();
});

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getSessionDisplay(session) {
  if (session.taskId) {
    const task = getTaskById(session.taskId);
    if (task) {
      return {
        title: session.customTitle || task.title,
        course: task.course,
        linked: true,
      };
    }
  }
  return {
    title: session.customTitle || session.title,
    course: null,
    linked: Boolean(session.taskId),
  };
}

function formatDayHeading(date) {
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

const HOUR_HEIGHT = 48;
const FIRST_MINUTE = 6 * 60;
const LAST_MINUTE = 24 * 60;

function getMonthStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function formatCalendarTime(minutes) {
  return formatTime(minutesToTime(minutes % 1440));
}

function renderDesktopCalendar() {
  const weekDates = getWeekDates(selectedMonday);
  const today = toLocalDateString(new Date());
  const hourHeight = HOUR_HEIGHT;
  const visibleStart = FIRST_MINUTE;
  const visibleEnd = LAST_MINUTE;
  const gridHeight = ((visibleEnd - visibleStart) / 60) * hourHeight;
  const hours = Array.from({ length: 19 }, (_, index) => index + FIRST_MINUTE / 60);
  const externalEvents = getEvents();
  const sources = new Map(getSources().map((source) => [source.id, source]));
  const sourceHues = getCalendarSourceHues([...sources.values()]);

  return `
    <div class="week-calendar-scroll">
      <div class="week-calendar">
        <div class="week-calendar__corner" aria-hidden="true"></div>
        ${weekDates.map((date) => {
          const dateString = toLocalDateString(date);
          return `
            <div class="week-calendar__day-head${dateString === today ? " week-calendar__day-head--today" : ""}">
              <span>${formatDayHeading(date)}</span>
              <strong>${date.getDate()}</strong>
              <button class="icon-button week-day-add" type="button" data-planner-action="create" data-date="${dateString}" aria-label="Add study session on ${escapeHtml(date.toLocaleDateString("en-US", { month: "long", day: "numeric" }))}">
                <i data-lucide="plus"></i>
              </button>
            </div>
          `;
        }).join("")}
        <div class="week-calendar__time-grid" style="height:${gridHeight}px">
          ${hours.map((hour) => `
            <div class="week-calendar__time-label" style="top:${(hour - FIRST_MINUTE / 60) * hourHeight}px">${new Date(2000, 0, 1, hour).toLocaleTimeString("en-US", { hour: "numeric" })}</div>
          `).join("")}
        </div>
        ${weekDates.map((date) => {
          const dateString = toLocalDateString(date);
          const sessions = getSessionsForDate(dateString);
          const dayExternalEvents = externalEvents.filter((event) => getExternalInterval(event, dateString));
          return `
            <div class="week-calendar__day-grid${dateString === today ? " week-calendar__day-grid--today" : ""}" style="height:${gridHeight}px" data-calendar-date="${dateString}">
              ${hours.map((hour) => `<div class="week-calendar__hour-line" style="top:${(hour - FIRST_MINUTE / 60) * hourHeight}px"></div>`).join("")}
              ${dayExternalEvents.map((event) => {
                const source = sources.get(event.sourceId);
                const color = `--calendar-source-hue:${sourceHues.get(event.sourceId) ?? 205}`;
                if (event.allDay) {
                  return `<button class="calendar-external-event calendar-external-event--all-day" style="${color}" type="button" data-external-event-id="${escapeHtml(event.id)}" aria-label="${escapeHtml(event.title)}, all-day external event"><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(source?.name || "External calendar")} · All day</span></button>`;
                }
                const [start, end] = getExternalInterval(event, dateString);
                if (end <= visibleStart || start >= visibleEnd) return "";
                const clampedStart = Math.max(visibleStart, Math.min(visibleEnd, start));
                const clampedEnd = Math.max(clampedStart, Math.min(visibleEnd, end));
                const top = ((clampedStart - visibleStart) / 60) * hourHeight;
                const height = Math.max(1, ((clampedEnd - clampedStart) / 60) * hourHeight);
                return `<button class="calendar-external-event" type="button" data-external-event-id="${escapeHtml(event.id)}" style="${color};top:${top}px;height:${height}px" aria-label="${escapeHtml(event.title)}, ${escapeHtml(formatCalendarTime(getExternalInterval(event, dateString)[0]))} to ${escapeHtml(formatCalendarTime(end))}"><strong>${escapeHtml(event.title)}</strong><span>${escapeHtml(source?.name || "External calendar")}</span></button>`;
              }).join("")}
              ${sessions.map((session) => {
                const start = timeToMinutes(session.startTime);
                const end = timeToMinutes(session.endTime);
                if (end <= visibleStart || start >= visibleEnd) return "";
                const clampedStart = Math.max(visibleStart, Math.min(visibleEnd, start));
                const clampedEnd = Math.max(clampedStart, Math.min(visibleEnd, end));
                const top = ((clampedStart - visibleStart) / 60) * hourHeight;
                const height = Math.max(1, ((clampedEnd - clampedStart) / 60) * hourHeight);
                const display = getSessionDisplay(session);
                return `
                  <button class="calendar-session${display.linked ? " calendar-session--linked" : ""}${height < 28 ? " calendar-session--compact" : ""}" type="button"
                    data-planner-action="edit" data-session-id="${escapeHtml(session.id)}"
                    style="top:${top}px;height:${height}px"
                    aria-label="Edit ${escapeHtml(display.title)}, ${escapeHtml(formatTime(session.startTime))} to ${escapeHtml(formatTime(session.endTime))}">
                    <strong>${escapeHtml(display.title)}</strong>
                    <span>${escapeHtml(formatTime(session.startTime))}–${escapeHtml(formatTime(session.endTime))}</span>
                    ${display.course ? `<span class="calendar-session__course">${escapeHtml(display.course)}</span>` : ""}
                    <span class="calendar-session__resize calendar-session__resize--start" data-resize-edge="start" aria-hidden="true"></span>
                    <span class="calendar-session__resize calendar-session__resize--end" data-resize-edge="end" aria-hidden="true"></span>
                  </button>
                `;
              }).join("")}
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function getMonthDates() {
  const firstMonday = getMonday(selectedMonth);
  return Array.from({ length: 42 }, (_, index) => addDays(firstMonday, index));
}

function renderMonthCalendar() {
  const dates = getMonthDates();
  const externalEvents = getEvents();
  const sourceHues = getCalendarSourceHues(getSources());
  const weekdayLabels = getWeekDates(getMonday(selectedMonth)).map((date) =>
    date.toLocaleDateString("en-US", { weekday: "short" })
  );

  return `
    <div class="month-calendar-scroll" tabindex="0" role="region" aria-label="Monthly calendar">
    <div class="month-calendar">
      ${weekdayLabels.map((label) => `<div class="month-calendar__weekday">${escapeHtml(label)}</div>`).join("")}
      ${dates.map((date) => {
        const dateString = toLocalDateString(date);
        const inMonth = date.getMonth() === selectedMonth.getMonth();
        const sessions = getSessionsForDate(dateString);
        const events = externalEvents.filter((event) => getExternalInterval(event, dateString));
        const entries = [
          ...sessions.map((session) => ({ kind: "session", session })),
          ...events.map((event) => ({ kind: "external", event })),
        ];
        return `
          <div class="month-calendar__day${inMonth ? "" : " month-calendar__day--outside"}" data-month-date="${dateString}">
            <div class="month-calendar__day-header">
              <strong>${date.getDate()}</strong>
              <button class="icon-button" type="button" data-planner-action="create" data-date="${dateString}" aria-label="Add study session on ${escapeHtml(date.toLocaleDateString("en-US", { month: "long", day: "numeric" }))}">
                <i data-lucide="plus"></i>
              </button>
            </div>
            <div class="month-calendar__events">
              ${entries.slice(0, 3).map((entry) => {
                if (entry.kind === "session") {
                  const display = getSessionDisplay(entry.session);
                  return `<button class="month-calendar__event month-calendar__event--session" type="button" data-planner-action="edit" data-session-id="${escapeHtml(entry.session.id)}" title="${escapeHtml(display.title)}">${escapeHtml(formatTime(entry.session.startTime))} ${escapeHtml(display.title)}</button>`;
                }
                const event = entry.event;
                return `<button class="month-calendar__event month-calendar__event--external" style="--calendar-source-hue:${sourceHues.get(event.sourceId) ?? 205}" type="button" data-external-event-id="${escapeHtml(event.id)}" title="${escapeHtml(event.title)}">${event.allDay ? "All day" : escapeHtml(formatCalendarTime(getExternalInterval(event, dateString)[0]))} ${escapeHtml(event.title)}</button>`;
              }).join("")}
              ${entries.length > 3 ? `<button class="month-calendar__more" type="button" data-planner-action="open-week" data-date="${dateString}">+${entries.length - 3} more</button>` : ""}
            </div>
          </div>
        `;
      }).join("")}
    </div>
    </div>
  `;
}

function renderMobileCalendar() {
  const weekDates = getWeekDates(selectedMonday);
  if (!weekDates.some((date) => toLocalDateString(date) === mobileSelectedDate)) {
    mobileSelectedDate = toLocalDateString(weekDates[0]);
  }
  const selectedDate = weekDates.find((date) => toLocalDateString(date) === mobileSelectedDate) || weekDates[0];
  const sessions = getSessionsForDate(mobileSelectedDate);
  const externalEvents = getEvents().filter((event) => getExternalInterval(event, mobileSelectedDate));
  const sources = new Map(getSources().map((source) => [source.id, source]));
  const sourceHues = getCalendarSourceHues([...sources.values()]);
  const today = toLocalDateString(new Date());

  return `
    <div class="mobile-agenda">
      <div class="mobile-agenda__days" aria-label="Choose a day">
        ${weekDates.map((date) => {
          const dateString = toLocalDateString(date);
          return `
            <button class="mobile-agenda__day${dateString === mobileSelectedDate ? " mobile-agenda__day--active" : ""}${dateString === today ? " mobile-agenda__day--today" : ""}"
              type="button" data-planner-action="select-day" data-date="${dateString}"
              aria-label="${escapeHtml(date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }))}"
              ${dateString === mobileSelectedDate ? 'aria-current="date"' : ""}>
              <span>${formatDayHeading(date)}</span>
              <strong>${date.getDate()}</strong>
            </button>
          `;
        }).join("")}
      </div>
      <div class="mobile-agenda__header">
        <button class="icon-button" type="button" data-planner-action="previous-day" aria-label="Previous day">
          <i data-lucide="chevron-left"></i>
        </button>
        <div>
          <strong>${escapeHtml(selectedDate.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }))}</strong>
        </div>
        <button class="icon-button" type="button" data-planner-action="next-day" aria-label="Next day">
          <i data-lucide="chevron-right"></i>
        </button>
      </div>
      ${sessions.length || externalEvents.length ? `
        <div class="mobile-agenda__list">
          ${externalEvents.map((event) => {
            const source = sources.get(event.sourceId);
            return `
              <button class="mobile-agenda__session mobile-agenda__session--external" style="--calendar-source-hue:${sourceHues.get(event.sourceId) ?? 205}"
                type="button" data-external-event-id="${escapeHtml(event.id)}">
                <time>${event.allDay ? "All day" : escapeHtml(formatCalendarTime(getExternalInterval(event, mobileSelectedDate)[0]))}</time>
                <div>
                  <strong>${escapeHtml(event.title)}</strong>
                  <span>${escapeHtml(source?.name || "External calendar")} · Read-only</span>
                  ${event.location ? `<p>${escapeHtml(event.location)}</p>` : ""}
                </div>
              </button>
            `;
          }).join("")}
          ${sessions.map((session) => {
            const display = getSessionDisplay(session);
            return `
              <button class="mobile-agenda__session${display.linked ? " mobile-agenda__session--linked" : ""}"
                type="button" data-planner-action="edit" data-session-id="${escapeHtml(session.id)}">
                <time>${escapeHtml(formatTime(session.startTime))}</time>
                <div>
                  <strong>${escapeHtml(display.title)}</strong>
                  ${display.course ? `<span>${escapeHtml(display.course)}</span>` : `<span>Independent study</span>`}
                  ${session.notes ? `<p>${escapeHtml(session.notes)}</p>` : ""}
                  <small>${escapeHtml(formatTime(session.startTime))}–${escapeHtml(formatTime(session.endTime))}</small>
                </div>
              </button>
            `;
          }).join("")}
        </div>
      ` : `
        <section class="card empty-state mobile-agenda__empty" aria-label="No sessions">
          <div>
            <span class="empty-state__icon" aria-hidden="true"><i data-lucide="calendar-plus"></i></span>
            <h2>No study sessions</h2>
            <p>Plan a session for this day.</p>
            <button class="button button--primary" type="button" data-planner-action="create" data-date="${mobileSelectedDate}">
              <i data-lucide="plus"></i>Add session
            </button>
          </div>
        </section>
      `}
    </div>
  `;
}

export function renderPlannerPage() {
  if (!getWeekDates(selectedMonday).some((date) => toLocalDateString(date) === mobileSelectedDate)) {
    mobileSelectedDate = toLocalDateString(selectedMonday);
  }
  const previousScroll = mainContent.querySelector(".week-calendar-scroll");
  const scrollTop = previousScroll?.scrollTop ?? 0;
  const scrollLeft = previousScroll?.scrollLeft ?? 0;

  mainContent.innerHTML = `
    <section class="planner-page" aria-label="Weekly Planner">
      <div class="planner-page-header">
        <div>
          <p>Plan your study time and stay ahead of deadlines.</p>
        </div>
        <button class="button button--primary" type="button" data-planner-action="create" data-date="${mobileSelectedDate}">
          <i data-lucide="plus"></i>New Study Session
        </button>
      </div>
      <div class="planner-toolbar card">
        <div class="planner-toolbar__navigation">
          <button class="icon-button" type="button" data-planner-action="previous-week" aria-label="${calendarView === "month" ? "Previous month" : "Previous week"}">
            <i data-lucide="chevron-left"></i>
          </button>
          <button class="icon-button" type="button" data-planner-action="next-week" aria-label="${calendarView === "month" ? "Next month" : "Next week"}">
            <i data-lucide="chevron-right"></i>
          </button>
          <button class="button button--secondary" type="button" data-planner-action="today">Today</button>
        </div>
        <strong class="planner-toolbar__range">${escapeHtml(calendarView === "week" ? getWeekRange(selectedMonday) : selectedMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" }))}</strong>
        <div class="planner-view-toggle" role="group" aria-label="Calendar view">
          <button class="button button--secondary${calendarView === "week" ? " is-active" : ""}" type="button" data-planner-action="set-view" data-view="week" aria-pressed="${calendarView === "week"}">Week</button>
          <button class="button button--secondary${calendarView === "month" ? " is-active" : ""}" type="button" data-planner-action="set-view" data-view="month" aria-pressed="${calendarView === "month"}">Month</button>
        </div>
        <div class="planner-export-actions">
          <button class="button button--secondary" type="button" data-planner-action="export-week">Export Week</button>
          <button class="button button--secondary" type="button" data-planner-action="export-future">Export Future</button>
        </div>
      </div>
      <p class="planner-drag-hint"${calendarView !== "week" || viewportMode === "mobile" ? " hidden" : ""}>Drag a study session to move it, or drag its top or bottom handle to change its duration. Imported events are read-only.</p>
      ${calendarView === "month"
        ? renderMonthCalendar()
        : viewportMode === "mobile"
          ? renderMobileCalendar()
          : renderDesktopCalendar()}
      ${renderConnectedCalendars()}
      ${renderStudyAssistant(selectedMonday)}
    </section>
  `;
  bindPlannerEvents();
  bindStudyAssistantEvents(selectedMonday, renderPlannerPage);
  bindCalendarConnectionEvents(renderPlannerPage);
  bindExternalEventActions();
  const calendarScroll = mainContent.querySelector(".week-calendar-scroll");
  if (calendarScroll) {
    calendarScroll.scrollTop = scrollTop;
    calendarScroll.scrollLeft = scrollLeft;
  }
  bindSessionDragging();
  window.lucide?.createIcons();
}

function bindPlannerEvents() {
  document.querySelectorAll("[data-planner-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.plannerAction;
      const date = button.dataset.date;
      const view = button.dataset.view;
      const redraw = () => {
        renderPlannerPage();
        const replacement = [...mainContent.querySelectorAll("[data-planner-action]")].find((item) =>
          item.dataset.plannerAction === action && item.dataset.date === date && item.dataset.view === view
        );
        (replacement || mainContent.querySelector('[data-planner-action="set-view"][aria-pressed="true"]'))?.focus({ preventScroll: true });
      };
      if (action === "create") openSessionForm(null, button.dataset.date);
      if (action === "edit") {
        if (Date.now() < suppressSessionClickUntil) return;
        openSessionForm(button.dataset.sessionId);
      }
      if (action === "previous-week") {
        if (calendarView === "month") {
          selectedMonth = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() - 1, 1);
          selectedMonday = getMonday(selectedMonth);
          mobileSelectedDate = toLocalDateString(selectedMonth);
        } else {
          selectedMonday = addDays(selectedMonday, -7);
          mobileSelectedDate = parseAndKeepMobileDate(-7);
        }
        redraw();
      }
      if (action === "next-week") {
        if (calendarView === "month") {
          selectedMonth = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 1);
          selectedMonday = getMonday(selectedMonth);
          mobileSelectedDate = toLocalDateString(selectedMonth);
        } else {
          selectedMonday = addDays(selectedMonday, 7);
          mobileSelectedDate = parseAndKeepMobileDate(7);
        }
        redraw();
      }
      if (action === "today") {
        selectedMonday = getMonday(new Date());
        selectedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        mobileSelectedDate = toLocalDateString(new Date());
        redraw();
      }
      if (action === "set-view") {
        if (calendarView === button.dataset.view) return;
        calendarView = button.dataset.view;
        if (calendarView === "month") selectedMonth = getMonthStart(parseLocalDate(mobileSelectedDate));
        redraw();
      }
      if (action === "open-week") {
        calendarView = "week";
        mobileSelectedDate = button.dataset.date;
        selectedMonday = getMonday(parseLocalDate(mobileSelectedDate));
        redraw();
      }
      if (action === "select-day") {
        mobileSelectedDate = button.dataset.date;
        redraw();
      }
      if (action === "previous-day") {
        mobileSelectedDate = toLocalDateString(addDays(new Date(`${mobileSelectedDate}T12:00`), -1));
        selectedMonday = getMonday(new Date(`${mobileSelectedDate}T12:00`));
        redraw();
      }
      if (action === "next-day") {
        mobileSelectedDate = toLocalDateString(addDays(new Date(`${mobileSelectedDate}T12:00`), 1));
        selectedMonday = getMonday(new Date(`${mobileSelectedDate}T12:00`));
        redraw();
      }
      if (action === "export-week") {
        const count = exportLocalSessions("week", toLocalDateString(selectedMonday));
        showToast(`${count} study session${count === 1 ? "" : "s"} exported.`);
      }
      if (action === "export-future") {
        const count = exportLocalSessions("future", null);
        showToast(`${count} future study session${count === 1 ? "" : "s"} exported.`);
      }
    });
  });
}

function bindSessionDragging() {
  const calendar = document.querySelector(".week-calendar");
  if (!calendar || viewportMode === "mobile" || calendarView !== "week") return;
  draggingController?.abort();
  draggingController = new AbortController();
  const { signal } = draggingController;
  const visibleStart = FIRST_MINUTE;
  const visibleEnd = LAST_MINUTE - 1;
  let drag = null;

  function getResizedTimes(interaction, pointerY) {
    const { start, end, edge, originY } = interaction;
    const delta = (pointerY - originY) * 60 / HOUR_HEIGHT;
    const minimumDuration = Math.min(15, end - start);
    if (edge === "start") {
      const earliest = Math.min(visibleStart, start);
      const latest = end - minimumDuration;
      return [Math.min(latest, Math.max(earliest, Math.round((start + delta) / 15) * 15)), end];
    }
    const earliest = start + minimumDuration;
    return [start, Math.min(visibleEnd, Math.max(earliest, Math.round((end + delta) / 15) * 15))];
  }

  calendar.addEventListener("pointerdown", (event) => {
    const sessionButton = event.target.closest(".calendar-session[data-session-id]");
    if (!sessionButton || event.button !== 0 || drag) return;
    const session = getSessionById(sessionButton.dataset.sessionId);
    if (!session) return;
    drag = {
      pointerId: event.pointerId,
      session,
      element: sessionButton,
      edge: event.target.closest("[data-resize-edge]")?.dataset.resizeEdge,
      start: timeToMinutes(session.startTime),
      end: timeToMinutes(session.endTime),
      originX: event.clientX,
      originY: event.clientY,
      grabOffsetY: event.clientY - sessionButton.getBoundingClientRect().top,
      moved: false,
    };
    sessionButton.setPointerCapture(event.pointerId);
  }, { signal });

  calendar.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.originX;
    const deltaY = event.clientY - drag.originY;
    const distance = drag.edge ? Math.abs(deltaY) : Math.hypot(deltaX, deltaY);
    if (!drag.moved && distance < 5) return;
    drag.moved = true;
    if (drag.edge) {
      const [start, end] = getResizedTimes(drag, event.clientY);
      const clippedStart = Math.max(visibleStart, start);
      drag.element.classList.add("is-resizing");
      drag.element.style.top = `${(clippedStart - visibleStart) * HOUR_HEIGHT / 60}px`;
      drag.element.style.height = `${(end - clippedStart) * HOUR_HEIGHT / 60}px`;
    } else {
      drag.element.classList.add("is-dragging");
      drag.element.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
    }
    event.preventDefault();
  }, { signal });

  const finishDrag = (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const currentDrag = drag;
    drag = null;
    currentDrag.element.classList.remove("is-dragging");
    currentDrag.element.style.removeProperty("transform");
    if (!currentDrag.moved) return;

    suppressSessionClickUntil = Date.now() + 600;
    if (currentDrag.edge) {
      const [start, end] = getResizedTimes(currentDrag, event.clientY);
      if (start !== currentDrag.start || end !== currentDrag.end) {
        const result = updateSession(currentDrag.session.id, {
          startTime: minutesToTime(start),
          endTime: minutesToTime(end),
        });
        showToast(result.ok ? "Study session duration updated." : result.errors.form || result.errors.endTime || "Study session could not be resized.", result.ok ? "success" : "error");
      }
      renderPlannerPage();
      return;
    }

    const target = document.elementFromPoint(event.clientX, event.clientY);
    const dayGrid = target?.closest(".week-calendar__day-grid");
    if (!dayGrid) {
      renderPlannerPage();
      return;
    }

    const duration = timeToMinutes(currentDrag.session.endTime) - timeToMinutes(currentDrag.session.startTime);
    if (duration <= 0 || duration > visibleEnd - visibleStart) {
      showToast("This study session cannot fit in the visible calendar hours.", "error");
      renderPlannerPage();
      return;
    }

    const rect = dayGrid.getBoundingClientRect();
    const localY = event.clientY - rect.top;
    const pointerOffset = Math.max(0, Math.min(duration, currentDrag.grabOffsetY));
    const rawStart = visibleStart + ((localY - pointerOffset) / HOUR_HEIGHT) * 60;
    const startMinutes = Math.min(
      visibleEnd - duration,
      Math.max(visibleStart, Math.round(rawStart / 15) * 15)
    );
    const result = updateSession(currentDrag.session.id, {
      date: dayGrid.dataset.calendarDate,
      startTime: minutesToTime(startMinutes),
      endTime: minutesToTime(startMinutes + duration),
    });
    showToast(result.ok ? "Study session rescheduled." : result.errors.form || result.errors.endTime || "Study session could not be rescheduled.", result.ok ? "success" : "error");
    renderPlannerPage();
  };

  calendar.addEventListener("pointerup", finishDrag, { signal });
  calendar.addEventListener("pointercancel", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.element.classList.remove("is-dragging");
    drag.element.style.removeProperty("transform");
    drag = null;
    renderPlannerPage();
  }, { signal });
}

function bindExternalEventActions() {
  document.querySelectorAll("[data-external-event-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const event = getEvents().find((item) => item.id === button.dataset.externalEventId);
      if (!event) return;
      const source = getSources().find((item) => item.id === event.sourceId);
      openExternalEventDetails(event, source?.name || "External calendar");
    });
  });
}

function parseAndKeepMobileDate(amount) {
  return toLocalDateString(addDays(new Date(`${mobileSelectedDate}T12:00`), amount));
}

function sessionForm(session = null) {
  const tasks = getAllTasks();
  const editing = Boolean(session);
  const selectedTaskId = session?.taskId || "";

  return `
    <form id="session-form" novalidate>
      <div class="form-field">
        <label for="session-task">Associated task</label>
        <select id="session-task" name="taskId">
          <option value="">Independent study session</option>
          ${tasks.map((task) => `<option value="${escapeHtml(task.id)}"${selectedTaskId === task.id ? " selected" : ""}>${escapeHtml(task.title)}${task.course ? ` — ${escapeHtml(task.course)}` : ""}</option>`).join("")}
        </select>
      </div>
      <div class="form-field">
        <label for="session-title">Title</label>
        <input id="session-title" name="title" type="text" maxlength="100" value="${escapeHtml(session ? getSessionDisplay(session).title : "")}" aria-describedby="session-title-hint session-title-error">
        <p id="session-title-hint" class="field-hint">Leave blank to use the associated task’s title.</p>
        <p class="field-error" id="session-title-error"></p>
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label for="session-date">Date <span aria-hidden="true">*</span></label>
          <input id="session-date" name="date" type="date" required value="${escapeHtml(session?.date || mobileSelectedDate)}" aria-describedby="session-date-error">
          <p class="field-error" id="session-date-error"></p>
        </div>
        <div class="form-grid planner-time-grid">
          <div class="form-field">
            <label for="session-start">Start time <span aria-hidden="true">*</span></label>
            <input id="session-start" name="startTime" type="time" required value="${escapeHtml(session?.startTime || "09:00")}" aria-describedby="session-time-error">
          </div>
          <div class="form-field">
            <label for="session-end">End time <span aria-hidden="true">*</span></label>
            <input id="session-end" name="endTime" type="time" required value="${escapeHtml(session?.endTime || "10:00")}" aria-describedby="session-time-error">
          </div>
        </div>
      </div>
      <p class="field-error" id="session-time-error"></p>
      <div class="form-field">
        <label for="session-notes">Notes</label>
        <textarea id="session-notes" name="notes" rows="3">${escapeHtml(session?.notes || "")}</textarea>
      </div>
      <p class="field-error form-error" id="session-form-error"></p>
      <div class="modal-actions">
        ${editing ? `<button class="button button--destructive planner-delete-session" type="button" data-session-delete="${escapeHtml(session.id)}">Delete</button>` : ""}
        <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
        <button class="button button--primary" type="submit">${editing ? "Save changes" : "Create session"}</button>
      </div>
    </form>
  `;
}

export function openSessionForm(sessionId = null, date = null) {
  const session = sessionId ? getSessionById(sessionId) : null;
  if (date) mobileSelectedDate = date;

  openModal(session ? "Edit study session" : "Create study session", sessionForm(session));
  const form = document.querySelector("#session-form");
  const taskSelect = form.querySelector("#session-task");
  const titleInput = form.querySelector("#session-title");
  const titleHint = form.querySelector("#session-title-hint");

  function syncTitleHint() {
    titleHint.hidden = !taskSelect.value;
    titleInput.placeholder = getTaskById(taskSelect.value)?.title || "";
    titleInput.required = !taskSelect.value;
  }

  taskSelect.addEventListener("change", syncTitleHint);
  syncTitleHint();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());

    if (data.taskId) {
      const task = getTaskById(data.taskId);
      const title = data.title.trim();
      data.customTitle = title === task?.title ? "" : title;
      data.title = task?.title || session?.title || "";
    }

    const result = session
      ? updateSession(session.id, data)
      : createSession(data);

    if (!result.ok) {
      document.querySelector("#session-title-error").textContent = result.errors.title || "";
      document.querySelector("#session-date-error").textContent = result.errors.date || "";
      document.querySelector("#session-time-error").textContent =
        result.errors.startTime || result.errors.endTime || result.errors.form || "";
      document.querySelector("#session-form-error").textContent = result.errors.form || "";
      if (result.errors.title) titleInput.focus();
      else if (result.errors.date) form.querySelector("#session-date").focus();
      else if (result.errors.startTime || result.errors.endTime) form.querySelector("#session-start").focus();
      return;
    }

    mobileSelectedDate = data.date;
    document.querySelector("#app-modal").close();
    renderPlannerPage();
    showToast(session ? "Study session updated." : "Study session created.");
  });

  form.querySelector("[data-session-delete]")?.addEventListener("click", (event) => {
    const sessionId = event.currentTarget.dataset.sessionDelete;
    const result = deleteSession(sessionId);
    if (result.ok) {
      document.querySelector("#app-modal").close();
      renderPlannerPage();
      showToast("Study session deleted.");
    } else {
      showToast(result.errors.form || "Study session could not be deleted.", "error");
    }
  });
}
