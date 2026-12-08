export const TASKS_STORAGE_KEY = "student-life-planner.tasks.v1";

let tasks = [];
let storageIssue = null;

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeOptional(value) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed || null;
}

function normalizeStoredTask(task) {
  if (!task || typeof task !== "object") return null;
  const now = new Date().toISOString();
  return {
    id: typeof task.id === "string" && task.id ? task.id : generateId(),
    title: typeof task.title === "string" ? task.title.trim().slice(0, 100) : "",
    description: normalizeOptional(task.description),
    course: normalizeOptional(task.course),
    dueDate: normalizeOptional(task.dueDate),
    dueTime: normalizeOptional(task.dueTime),
    priority: ["low", "medium", "high"].includes(task.priority) ? task.priority : "medium",
    status: ["todo", "in_progress", "completed"].includes(task.status) ? task.status : "todo",
    estimatedMinutes: Number.isFinite(Number(task.estimatedMinutes))
      ? Math.min(600, Math.max(5, Number(task.estimatedMinutes)))
      : 60,
    createdAt: typeof task.createdAt === "string" ? task.createdAt : now,
    updatedAt: typeof task.updatedAt === "string" ? task.updatedAt : now,
    completedAt: task.status === "completed"
      ? (typeof task.completedAt === "string" ? task.completedAt : now)
      : null,
    externalSource: task.externalSource && typeof task.externalSource === "object"
      ? { ...task.externalSource }
      : null,
  };
}

function notifyTasksChanged() {
  window.dispatchEvent(new CustomEvent("tasks:changed", { detail: { tasks: getAllTasks() } }));
}

function persistTasks(nextTasks) {
  try {
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(nextTasks));
    storageIssue = null;
    return true;
  } catch (error) {
    storageIssue = "Task changes could not be saved. LocalStorage is unavailable or full.";
    return false;
  }
}

export function initializeTaskStore() {
  let saved = null;
  try {
    saved = localStorage.getItem(TASKS_STORAGE_KEY);
    if (saved === null) {
      tasks = [];
      return;
    }

    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Malformed task data");
    tasks = parsed.map(normalizeStoredTask).filter(Boolean);

    const unique = new Map();
    tasks.forEach((task) => unique.set(task.id, task));
    tasks = [...unique.values()];
  } catch (error) {
    tasks = [];
    storageIssue = "Saved task data could not be read. It was not overwritten.";
    if (saved) {
      try {
        localStorage.setItem(`${TASKS_STORAGE_KEY}.corrupt-backup`, saved);
      } catch (backupError) {
        storageIssue = "Saved task data could not be read, and no backup could be created.";
      }
    }
  }
}

export function getStorageIssue() {
  return storageIssue;
}

export function getAllTasks() {
  return tasks.map((task) => ({ ...task }));
}

export function getTaskById(id) {
  const task = tasks.find((item) => item.id === id);
  return task ? { ...task } : null;
}

export function validateTask(taskData) {
  const errors = {};
  const title = typeof taskData.title === "string" ? taskData.title.trim() : "";
  const effort = Number(taskData.estimatedMinutes);

  if (!title) {
    errors.title = "Enter a task title.";
  } else if (title.length > 100) {
    errors.title = "The title must be 100 characters or fewer.";
  }

  if (!Number.isFinite(effort) || effort < 5 || effort > 600) {
    errors.estimatedMinutes = "Estimated effort must be between 5 and 600 minutes.";
  }

  if (taskData.dueTime && !taskData.dueDate) {
    errors.dueTime = "Choose a due date before adding a due time.";
  }

  return errors;
}

export function createTask(taskData) {
  const errors = validateTask(taskData);
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = new Date().toISOString();
  const status = ["todo", "in_progress", "completed"].includes(taskData.status)
    ? taskData.status
    : "todo";
  const task = {
    id: generateId(),
    title: taskData.title.trim(),
    description: normalizeOptional(taskData.description),
    course: normalizeOptional(taskData.course),
    dueDate: normalizeOptional(taskData.dueDate),
    dueTime: taskData.dueDate ? normalizeOptional(taskData.dueTime) : null,
    priority: ["low", "medium", "high"].includes(taskData.priority) ? taskData.priority : "medium",
    status,
    estimatedMinutes: Number(taskData.estimatedMinutes),
    createdAt: now,
    updatedAt: now,
    completedAt: status === "completed" ? now : null,
    externalSource: taskData.externalSource && typeof taskData.externalSource === "object"
      ? { ...taskData.externalSource }
      : null,
  };

  const previous = tasks;
  tasks = [...tasks, task];
  if (!persistTasks(tasks)) {
    tasks = previous;
    return { ok: false, errors: { form: storageIssue } };
  }

  notifyTasksChanged();
  return { ok: true, task: { ...task } };
}

export function updateTask(id, updates) {
  const index = tasks.findIndex((task) => task.id === id);
  if (index === -1) return { ok: false, errors: { form: "Task not found." } };

  const merged = { ...tasks[index], ...updates };
  const errors = validateTask(merged);
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = new Date().toISOString();
  const status = ["todo", "in_progress", "completed"].includes(merged.status)
    ? merged.status
    : "todo";
  const dueDate = normalizeOptional(merged.dueDate);
  const completedAt = status === "completed"
    ? (tasks[index].status === "completed" ? tasks[index].completedAt : now)
    : null;

  const updated = {
    ...tasks[index],
    title: merged.title.trim(),
    description: normalizeOptional(merged.description),
    course: normalizeOptional(merged.course),
    dueDate,
    dueTime: dueDate ? normalizeOptional(merged.dueTime) : null,
    priority: ["low", "medium", "high"].includes(merged.priority) ? merged.priority : "medium",
    status,
    estimatedMinutes: Number(merged.estimatedMinutes),
    updatedAt: now,
    completedAt,
  };

  const previous = tasks;
  tasks = tasks.map((task) => task.id === id ? updated : task);
  if (!persistTasks(tasks)) {
    tasks = previous;
    return { ok: false, errors: { form: storageIssue } };
  }

  notifyTasksChanged();
  return { ok: true, task: { ...updated } };
}

export function deleteTask(id) {
  if (!tasks.some((task) => task.id === id)) {
    return { ok: false, errors: { form: "Task not found." } };
  }

  const previous = tasks;
  tasks = tasks.filter((task) => task.id !== id);
  if (!persistTasks(tasks)) {
    tasks = previous;
    return { ok: false, errors: { form: storageIssue } };
  }

  notifyTasksChanged();
  return { ok: true };
}
