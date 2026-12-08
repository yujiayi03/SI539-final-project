import {
  getAllTasks,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  getStorageIssue,
} from "./task-store.js";
import { applyTaskFilters, getTaskSummary, getTaskGroups } from "./task-manager.js";
import { openModal, showToast } from "./components.js";

const mainContent = document.querySelector("#main-content");

const filters = {
  search: "",
  status: "all",
  priority: "all",
  course: "all",
  sort: "due_earliest",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatStatus(status) {
  return {
    todo: "To Do",
    in_progress: "In Progress",
    completed: "Completed",
  }[status] || "To Do";
}

function formatPriority(priority) {
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

function formatDueDate(task) {
  if (!task.dueDate) return "No due date";
  const date = new Date(`${task.dueDate}T${task.dueTime || "12:00"}`);
  if (Number.isNaN(date.getTime())) return task.dueDate;
  const dateText = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
  if (!task.dueTime) return dateText;
  return `${dateText}, ${new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(date)}`;
}

function formatEffort(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function renderTaskCard(task) {
  const isCompleted = task.status === "completed";
  return `
    <article class="task-management-card${isCompleted ? " task-management-card--completed" : ""}" data-task-id="${escapeHtml(task.id)}">
      <button
        class="task-complete-button"
        type="button"
        data-task-action="toggle-complete"
        data-task-id="${escapeHtml(task.id)}"
        aria-label="${isCompleted ? "Reopen" : "Complete"} ${escapeHtml(task.title)}"
        aria-pressed="${isCompleted}"
      >
        <i data-lucide="${isCompleted ? "circle-check" : "circle"}" aria-hidden="true"></i>
      </button>
      <div class="task-management-card__body">
        <div class="task-management-card__title-row">
          <h3>${escapeHtml(task.title)}</h3>
          <div class="task-management-card__badges">
            <span class="badge badge--${escapeHtml(task.priority)}">${formatPriority(task.priority)} priority</span>
            <span class="badge badge--${task.status === "in_progress" ? "in-progress" : task.status === "completed" ? "completed" : "low"}">${formatStatus(task.status)}</span>
          </div>
        </div>
        ${task.description ? `<p class="task-management-card__description">${escapeHtml(task.description)}</p>` : ""}
        <div class="task-management-card__meta">
          ${task.course ? `<span class="course-badge">${escapeHtml(task.course)}</span>` : ""}
          <span><i data-lucide="calendar" aria-hidden="true"></i>${escapeHtml(formatDueDate(task))}</span>
          <span><i data-lucide="clock-3" aria-hidden="true"></i>${escapeHtml(formatEffort(task.estimatedMinutes))}</span>
        </div>
      </div>
      <div class="task-management-card__actions">
        <button class="icon-button" type="button" data-task-action="edit" data-task-id="${escapeHtml(task.id)}" aria-label="Edit ${escapeHtml(task.title)}">
          <i data-lucide="pencil"></i>
        </button>
        <button class="icon-button task-delete-button" type="button" data-task-action="delete" data-task-id="${escapeHtml(task.id)}" aria-label="Delete ${escapeHtml(task.title)}">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </article>
  `;
}

function renderTaskSection(title, tasks) {
  if (!tasks.length) return "";
  return `
    <section class="task-section" aria-labelledby="task-section-${title.toLowerCase().replaceAll(" ", "-")}">
      <div class="task-section__header">
        <h2 id="task-section-${title.toLowerCase().replaceAll(" ", "-")}">${escapeHtml(title)}</h2>
        <span>${tasks.length}</span>
      </div>
      <div class="task-management-list">
        ${tasks.map(renderTaskCard).join("")}
      </div>
    </section>
  `;
}

export function renderTasksPage() {
  const allTasks = getAllTasks();
  const summary = getTaskSummary(allTasks);
  const filtered = applyTaskFilters(allTasks, filters);
  const groups = getTaskGroups(filtered);
  const courses = [...new Set(allTasks.map((task) => task.course).filter(Boolean))].sort();

  mainContent.innerHTML = `
    <section class="tasks-page" aria-label="My Tasks">
      <div class="tasks-page-header">
        <div>
          <p>Keep track of your assignments and deadlines.</p>
        </div>
        <button class="button button--primary" type="button" data-task-action="create">
          <i data-lucide="plus"></i>New Task
        </button>
      </div>

      <section class="task-summary-grid" aria-label="Task summary">
        <article class="card task-summary-card"><span>Total tasks</span><strong>${summary.total}</strong></article>
        <article class="card task-summary-card"><span>To-do</span><strong>${summary.todo}</strong></article>
        <article class="card task-summary-card"><span>In progress</span><strong>${summary.inProgress}</strong></article>
        <article class="card task-summary-card"><span>Completed</span><strong>${summary.completed}</strong></article>
      </section>

      <section class="task-toolbar card" aria-label="Task search and filters">
        <div class="task-search">
          <label for="task-search">Search tasks</label>
          <div class="task-search__input">
            <i data-lucide="search" aria-hidden="true"></i>
            <input id="task-search" type="search" aria-label="Search tasks by title, course, or description" placeholder="Search title, course, or description" value="${escapeHtml(filters.search)}" />
          </div>
        </div>
        <div class="task-filter">
          <label for="status-filter">Status</label>
          <select id="status-filter">
            <option value="all"${filters.status === "all" ? " selected" : ""}>All</option>
            <option value="todo"${filters.status === "todo" ? " selected" : ""}>To Do</option>
            <option value="in_progress"${filters.status === "in_progress" ? " selected" : ""}>In Progress</option>
            <option value="completed"${filters.status === "completed" ? " selected" : ""}>Completed</option>
          </select>
        </div>
        <div class="task-filter">
          <label for="priority-filter">Priority</label>
          <select id="priority-filter">
            <option value="all"${filters.priority === "all" ? " selected" : ""}>All</option>
            <option value="high"${filters.priority === "high" ? " selected" : ""}>High</option>
            <option value="medium"${filters.priority === "medium" ? " selected" : ""}>Medium</option>
            <option value="low"${filters.priority === "low" ? " selected" : ""}>Low</option>
          </select>
        </div>
        <div class="task-filter">
          <label for="course-filter">Course</label>
          <select id="course-filter">
            <option value="all">All courses</option>
            ${courses.map((course) => `<option value="${escapeHtml(course)}"${filters.course === course ? " selected" : ""}>${escapeHtml(course)}</option>`).join("")}
          </select>
        </div>
        <div class="task-filter">
          <label for="sort-filter">Sort</label>
          <select id="sort-filter">
            <option value="due_earliest"${filters.sort === "due_earliest" ? " selected" : ""}>Due date: earliest</option>
            <option value="due_latest"${filters.sort === "due_latest" ? " selected" : ""}>Due date: latest</option>
            <option value="priority"${filters.sort === "priority" ? " selected" : ""}>Priority</option>
            <option value="recent"${filters.sort === "recent" ? " selected" : ""}>Recently created</option>
          </select>
        </div>
      </section>

      <div class="task-results">
        ${allTasks.length === 0
          ? `
            <section class="card empty-state" aria-label="No tasks">
              <div>
                <span class="empty-state__icon" aria-hidden="true"><i data-lucide="list-checks"></i></span>
                <h2>No tasks yet</h2>
                <p>Create your first task to start organizing assignments and deadlines.</p>
                <button class="button button--primary" type="button" data-task-action="create">Create a task</button>
              </div>
            </section>
          `
          : filtered.length === 0
            ? `
              <section class="card empty-state" aria-label="No matching tasks">
                <div>
                  <span class="empty-state__icon" aria-hidden="true"><i data-lucide="search-x"></i></span>
                  <h2>No matching tasks</h2>
                  <p>Try clearing or changing your search and filters.</p>
                  <button class="button button--secondary" type="button" data-task-action="clear-filters">Clear filters</button>
                </div>
              </section>
            `
            : `
              ${renderTaskSection("Overdue", groups.overdue)}
              ${renderTaskSection("Due today", groups.today)}
              ${renderTaskSection("Upcoming", groups.upcoming)}
              ${renderTaskSection("No due date", groups.noDueDate)}
            `}
      </div>
    </section>
  `;

  bindTaskPageEvents();
  window.lucide?.createIcons();
}

function bindTaskPageEvents() {
  document.querySelector("#task-search")?.addEventListener("input", (event) => {
    filters.search = event.target.value;
    renderTasksPage();
    const search = document.querySelector("#task-search");
    search?.focus();
    if (search) search.setSelectionRange(search.value.length, search.value.length);
  });

  document.querySelector("#status-filter")?.addEventListener("change", (event) => {
    filters.status = event.target.value;
    renderTasksPage();
  });
  document.querySelector("#priority-filter")?.addEventListener("change", (event) => {
    filters.priority = event.target.value;
    renderTasksPage();
  });
  document.querySelector("#course-filter")?.addEventListener("change", (event) => {
    filters.course = event.target.value;
    renderTasksPage();
  });
  document.querySelector("#sort-filter")?.addEventListener("change", (event) => {
    filters.sort = event.target.value;
    renderTasksPage();
  });
}

function taskForm(task = null) {
  const editing = Boolean(task);
  return `
    <form id="task-form" novalidate>
      <div class="form-field">
        <label for="task-title">Task title <span aria-hidden="true">*</span></label>
                <input id="task-title" name="title" type="text" maxlength="100" required value="${escapeHtml(task?.title || "")}" aria-describedby="title-error" />
        <p class="field-error" id="title-error"></p>
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label for="task-course">Course</label>
          <input id="task-course" name="course" type="text" value="${escapeHtml(task?.course || "")}" />
        </div>
        <div class="form-field">
          <label for="task-priority">Priority</label>
          <select id="task-priority" name="priority">
            <option value="low"${task?.priority === "low" ? " selected" : ""}>Low</option>
            <option value="medium"${!task || task.priority === "medium" ? " selected" : ""}>Medium</option>
            <option value="high"${task?.priority === "high" ? " selected" : ""}>High</option>
          </select>
        </div>
      </div>
      <div class="form-field">
        <label for="task-description">Description</label>
        <textarea id="task-description" name="description" rows="3">${escapeHtml(task?.description || "")}</textarea>
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label for="task-due-date">Due date</label>
          <input id="task-due-date" name="dueDate" type="date" value="${escapeHtml(task?.dueDate || "")}" />
        </div>
        <div class="form-field">
          <label for="task-due-time">Due time</label>
          <input id="task-due-time" name="dueTime" type="time" value="${escapeHtml(task?.dueTime || "")}" ${task?.dueDate ? "" : "disabled"} aria-describedby="due-time-error" />
          <p class="field-error" id="due-time-error"></p>
        </div>
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label for="task-effort">Estimated effort (minutes)</label>
          <input id="task-effort" name="estimatedMinutes" type="number" min="5" max="600" value="${task?.estimatedMinutes || 60}" aria-describedby="effort-error" />
          <p class="field-error" id="effort-error"></p>
        </div>
        <div class="form-field">
          <label for="task-status">Status</label>
          <select id="task-status" name="status">
            <option value="todo"${!task || task.status === "todo" ? " selected" : ""}>To Do</option>
            <option value="in_progress"${task?.status === "in_progress" ? " selected" : ""}>In Progress</option>
            <option value="completed"${task?.status === "completed" ? " selected" : ""}>Completed</option>
          </select>
        </div>
      </div>
      <p class="field-error form-error" id="form-error"></p>
      <div class="modal-actions">
        <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
        <button class="button button--primary" type="submit">${editing ? "Save changes" : "Create task"}</button>
      </div>
    </form>
  `;
}

export function openTaskForm(taskId = null) {
  const task = taskId ? getTaskById(taskId) : null;
  openModal(task ? "Edit task" : "Create task", taskForm(task));

  const form = document.querySelector("#task-form");
  const dueDate = form.querySelector("#task-due-date");
  const dueTime = form.querySelector("#task-due-time");

  dueDate.addEventListener("change", () => {
    dueTime.disabled = !dueDate.value;
    if (!dueDate.value) dueTime.value = "";
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    data.estimatedMinutes = Number(data.estimatedMinutes);

    const result = task
      ? updateTask(task.id, data)
      : createTask(data);

    if (!result.ok) {
      document.querySelector("#title-error").textContent = result.errors.title || "";
      document.querySelector("#effort-error").textContent = result.errors.estimatedMinutes || "";
      document.querySelector("#due-time-error").textContent = result.errors.dueTime || "";
      document.querySelector("#form-error").textContent = result.errors.form || "";
      if (result.errors.title) form.querySelector("#task-title").focus();
      else if (result.errors.estimatedMinutes) form.querySelector("#task-effort").focus();
      else if (result.errors.dueTime) dueTime.focus();
      return;
    }

    document.querySelector("#app-modal").close();
    renderTasksPage();
    showToast(task ? "Task updated." : "Task created.");
  });

  form.querySelector("#task-title")?.focus();
}

export function openDeleteConfirmation(taskId) {
  const task = getTaskById(taskId);
  if (!task) return;

  openModal("Delete task", `
    <p>Are you sure you want to delete <strong>${escapeHtml(task.title)}</strong>? This action cannot be undone.</p>
    <div class="modal-actions">
      <button class="button button--secondary" type="button" data-modal-close>Cancel</button>
      <button class="button button--destructive" type="button" data-confirm-delete="${escapeHtml(task.id)}">Delete task</button>
    </div>
  `);
}

export function toggleTaskComplete(taskId) {
  const task = getTaskById(taskId);
  if (!task) return;
  const status = task.status === "completed" ? "todo" : "completed";
  const result = updateTask(taskId, { ...task, status });
  if (result.ok) {
    showToast(status === "completed" ? "Task completed." : "Task reopened.");
  } else {
    showToast(result.errors.form || "Task could not be updated.", "error");
  }
}

export function clearTaskFilters() {
  filters.search = "";
  filters.status = "all";
  filters.priority = "all";
  filters.course = "all";
  filters.sort = "due_earliest";
  renderTasksPage();
}
