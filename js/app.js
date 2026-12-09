import { initializeNavigation, setActivePage, getCurrentPage } from "./navigation.js";
import { createStatCard, createEmptyState, showToast, openModal } from "./components.js";
import { initializeTaskStore, getAllTasks, getTaskById, getStorageIssue, deleteTask } from "./task-store.js";
import { getTaskSummary } from "./task-manager.js";
import {
  renderTasksPage,
  openTaskForm,
  openDeleteConfirmation,
  toggleTaskComplete,
  clearTaskFilters,
} from "./task-view.js";
import { initializeSessionStore, getStorageIssue as getSessionStorageIssue, getAllSessions, reconcileDeletedTaskLinks } from "./session-store.js";
import { renderPlannerPage } from "./planner-view.js";
import { timeToMinutes } from "./session-manager.js";
import { initializePreferencesStore, getPreferenceStorageIssue } from "./study-preferences-store.js";
import { initializeCalendarStore } from "./calendar-import-store.js";
import { exportBackup, validateBackup, previewBackup, restoreBackup, resetLocalData } from "./backup-manager.js";

const mainContent = document.querySelector("#main-content");

function renderDashboard() {
  const tasks = getAllTasks();
  const summary = getTaskSummary(tasks);
  const sessions = getAllSessions();
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const incomplete = tasks.filter((task) => task.status !== "completed");
  const dueToday = incomplete.filter((task) => task.dueDate === today).length;
  const upcoming = incomplete
    .filter((task) => task.dueDate)
    .sort((a, b) => `${a.dueDate}${a.dueTime || ""}`.localeCompare(`${b.dueDate}${b.dueTime || ""}`))
    .slice(0, 3);
  const todaySessions = sessions
    .filter((session) => session.date === today)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = weekStart.getDay();
  weekStart.setDate(weekStart.getDate() - (day === 0 ? 6 : day - 1));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekMinutes = sessions
    .filter((session) => {
      const sessionDate = new Date(`${session.date}T12:00`);
      return sessionDate >= weekStart && sessionDate < weekEnd;
    })
    .reduce((total, session) => total + Math.max(0, timeToMinutes(session.endTime) - timeToMinutes(session.startTime)), 0);
  const studyHours = weekMinutes >= 60
    ? (weekMinutes / 60).toFixed(weekMinutes % 60 === 0 ? 0 : 1)
    : "0";

  mainContent.innerHTML = `
    <section class="stats-grid" aria-label="Academic overview">
      ${createStatCard({ label: "Tasks due", value: String(incomplete.length), detail: `${dueToday} due today`, icon: "list-checks" })}
      ${createStatCard({ label: "Study hours", value: studyHours, detail: "This week", icon: "clock-3" })}
      ${createStatCard({ label: "Completed", value: String(summary.completed), detail: "Across all courses", icon: "circle-check-big" })}
      ${createStatCard({ label: "Current streak", value: "5 days", detail: "Keep it going", icon: "flame" })}
    </section>

    <div class="dashboard-grid">
      <section class="card task-card" aria-labelledby="upcoming-heading">
        <div class="card__header">
          <div>
            <h2 class="card__title" id="upcoming-heading">Upcoming tasks</h2>
            <p class="card__subtext">Your next deadlines</p>
          </div>
          <button class="button button--secondary" type="button" data-action="view-tasks">View all</button>
        </div>
        <div class="task-list">
          ${upcoming.length ? upcoming.map((task) => `
            <article class="task-row${task.status === "completed" ? " task-row--completed" : ""}">
              <button class="task-check" type="button" data-task-action="toggle-complete" data-task-id="${escapeDashboardText(task.id)}" aria-label="${task.status === "completed" ? "Reopen" : "Complete"} ${escapeDashboardText(task.title)}" aria-pressed="${task.status === "completed"}">
                <i data-lucide="${task.status === "completed" ? "check" : "square"}" aria-hidden="true"></i>
              </button>
              <div>
                <p class="task-row__title">${escapeDashboardText(task.title)}</p>
                <p class="task-row__meta">${task.course ? `<span class="course-badge">${escapeDashboardText(task.course)}</span> · ` : ""}Due ${escapeDashboardText(formatDashboardDate(task.dueDate))}</p>
              </div>
              <span class="badge badge--${task.priority}">${task.priority.charAt(0).toUpperCase() + task.priority.slice(1)} priority</span>
            </article>
          `).join("") : `<p class="card__subtext">No upcoming deadlines.</p>`}
        </div>
      </section>

      <aside class="card schedule-card" aria-labelledby="schedule-heading">
        <div class="card__header">
          <div>
            <h2 class="card__title" id="schedule-heading">Today's schedule</h2>
            <p class="card__subtext" id="today-label"></p>
          </div>
          <button class="icon-button" type="button" aria-label="Open weekly planner" data-action="open-planner">
            <i data-lucide="calendar-plus"></i>
          </button>
        </div>
        <div class="schedule-list">
          ${todaySessions.length ? todaySessions.map((session) => {
            const task = session.taskId ? getTaskById(session.taskId) : null;
            const title = session.customTitle || task?.title || session.title;
            const course = task?.course;
            return `
              <div class="schedule-item">
                <time class="schedule-item__time">${escapeDashboardText(formatDashboardTime(session.startTime))}</time>
                <span class="schedule-item__line" aria-hidden="true"></span>
                <div>
                  <p class="schedule-item__title">${escapeDashboardText(title)}</p>
                  <p class="schedule-item__course">${course ? `${escapeDashboardText(course)} · ` : ""}${escapeDashboardText(formatDashboardTime(session.startTime))}–${escapeDashboardText(formatDashboardTime(session.endTime))}</p>
                </div>
              </div>
            `;
          }).join("") : `<p class="card__subtext">No study sessions today.</p>`}
        </div>
      </aside>
    </div>
  `;

  document.querySelector("#today-label").textContent = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date());
}

function renderTasks() {
  renderTasksPage();
}

function renderPlanner() {
  renderPlannerPage();
}

function renderPage(pageName) {
  setActivePage(pageName);

  if (pageName === "tasks") {
    renderTasks();
  } else if (pageName === "planner") {
    renderPlanner();
  } else {
    renderDashboard();
  }

  window.lucide?.createIcons();
  document.querySelector("#main-content").focus({ preventScroll: true });
}

function initializeDate() {
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date());
  document.querySelector("#current-date").textContent = date;
}

function escapeDashboardText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDashboardDate(dateString) {
  if (!dateString) return "soon";
  const date = new Date(`${dateString}T12:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function formatDashboardTime(time) {
  if (!time) return "";
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function handleGlobalActions(event) {
  const taskTarget = event.target.closest("[data-task-action]");
  if (taskTarget) {
    const action = taskTarget.dataset.taskAction;
    if (action === "create") openTaskForm();
    if (action === "edit") openTaskForm(taskTarget.dataset.taskId);
    if (action === "delete") openDeleteConfirmation(taskTarget.dataset.taskId);
    if (action === "toggle-complete") toggleTaskComplete(taskTarget.dataset.taskId);
    if (action === "clear-filters") clearTaskFilters();
  }

  const confirmDelete = event.target.closest("[data-confirm-delete]");
  if (confirmDelete) {
    const result = deleteTask(confirmDelete.dataset.confirmDelete);
    if (result.ok) {
      document.querySelector("#app-modal").close();
      renderTasksPage();
      showToast("Task deleted.");
    } else {
      showToast(result.errors.form || "Task could not be deleted.", "error");
    }
  }

  const actionTarget = event.target.closest("[data-action]");
  if (actionTarget) {
    const action = actionTarget.dataset.action;

    if (action === "view-tasks") {
      window.location.hash = "tasks";
    } else if (action === "open-planner") {
      window.location.hash = "planner";
    } else if (action === "settings") {
      openModal("Settings", `
        <section class="data-management" aria-labelledby="data-management-heading">
          <h3 id="data-management-heading">Data Management</h3>
          <p>Back up or restore all locally stored tasks, sessions, preferences, and imported calendars.</p>
          <div class="modal-actions">
            <button class="button button--secondary" type="button" data-export-backup>Export Backup</button>
            <button class="button button--primary" type="button" data-open-restore>Restore Backup</button>
            <button class="button button--destructive" type="button" data-open-reset>Reset All Data</button>
          </div>
          <label class="visually-hidden" for="restore-backup-file">Select a Student Life Planner backup file</label>
          <input id="restore-backup-file" type="file" aria-label="Select a Student Life Planner backup file" accept=".json,application/json" hidden>
        </section>
        <div class="modal-actions"><button class="button button--secondary" type="button" data-modal-close>Close</button></div>
      `);
      document.querySelector("[data-export-backup]").addEventListener("click", () => {
        exportBackup();
        showToast("Application backup downloaded.");
      });
      document.querySelector("[data-open-restore]").addEventListener("click", () => {
        document.querySelector("#restore-backup-file").click();
      });
      document.querySelector("[data-open-reset]").addEventListener("click", () => {
        openModal("Reset all data", `
          <p>This permanently clears all locally stored tasks, study sessions, preferences, imported calendar events, and calendar metadata from this browser. Download a backup first if you may need this data.</p>
          <div class="modal-actions">
            <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
            <button class="button button--destructive" type="button" data-confirm-reset>Reset all data</button>
          </div>
        `);
        document.querySelector("[data-confirm-reset]").addEventListener("click", () => {
          try {
            resetLocalData();
            window.location.reload();
          } catch (error) {
            showToast("Could not reset planner data. Check this browser's storage settings and try again.", "error");
          }
        });
      });
      document.querySelector("#restore-backup-file").addEventListener("change", async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) {
          showToast("The backup file exceeds 10 MB.", "error");
          return;
        }
        try {
          const value = JSON.parse(await file.text());
          const validation = validateBackup(value);
          if (!validation.ok) {
            showToast(Object.values(validation.errors)[0], "error");
            return;
          }
          const preview = previewBackup(value);
          openModal("Restore backup", `
            <p>Restoring replaces the current local data.</p>
            <ul>
              <li>${preview.tasks} tasks</li>
              <li>${preview.sessions} study sessions</li>
              <li>${preview.preferences} preference settings</li>
              <li>${preview.externalEvents} imported events</li>
              <li>${preview.calendarImports} imported calendars</li>
            </ul>
            <div class="modal-actions">
              <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
              <button class="button button--destructive" type="button" data-confirm-restore>Replace and Restore</button>
            </div>
          `);
          document.querySelector("[data-confirm-restore]").addEventListener("click", () => {
            const result = restoreBackup(value);
            if (!result.ok) {
              showToast(result.errors.form || "Backup could not be restored.", "error");
              return;
            }
            document.querySelector("#app-modal").close();
            window.location.reload();
          });
        } catch (error) {
          showToast("The backup is not valid JSON.", "error");
        }
      });
    } else if (action === "profile") {
      openModal("My Profile", `
        <div class="profile-card" style="width: 100%; margin: 0 0 16px;">
          <span class="avatar" aria-hidden="true">U</span>
          <span class="profile-card__text"><strong>User</strong><span>Student</span></span>
        </div>
        <button class="button button--secondary" type="button" data-modal-close>Close</button>
      `);
    } else if (action === "notifications") {
      showToast("You are all caught up.");
    }
  }

  if (event.target.closest("[data-demo-action]")) {
    showToast(`${getCurrentPage() === "tasks" ? "Task tools" : "Planner"} preview opened.`);
  }

  if (event.target.closest("[data-modal-close]")) {
    document.querySelector("#app-modal").close();
  }
}

initializeTaskStore();
initializeSessionStore();
initializePreferencesStore();
initializeCalendarStore();
initializeDate();
initializeNavigation(renderPage);
document.addEventListener("click", handleGlobalActions);

window.addEventListener("tasks:changed", () => {
  reconcileDeletedTaskLinks(getAllTasks().map((task) => task.id));
  if (getCurrentPage() === "dashboard") renderDashboard();
  if (getCurrentPage() === "tasks") renderTasksPage();
  if (getCurrentPage() === "planner") renderPlannerPage();
});

window.addEventListener("sessions:changed", () => {
  if (getCurrentPage() === "dashboard") renderDashboard();
  if (getCurrentPage() === "planner") renderPlannerPage();
});

window.addEventListener("calendars:changed", () => {
  if (getCurrentPage() === "planner") renderPlannerPage();
});

const initialStorageIssue = getStorageIssue();
if (initialStorageIssue) {
  window.setTimeout(() => showToast(initialStorageIssue, "error"), 0);
}

const initialSessionStorageIssue = getSessionStorageIssue();
if (initialSessionStorageIssue) {
  window.setTimeout(() => showToast(initialSessionStorageIssue, "error"), 0);
}

const initialPreferenceStorageIssue = getPreferenceStorageIssue();
if (initialPreferenceStorageIssue) {
  window.setTimeout(() => showToast(initialPreferenceStorageIssue, "error"), 0);
}

const modal = document.querySelector("#app-modal");
modal.addEventListener("click", (event) => {
  if (event.target === modal) {
    modal.close();
  }
});
