export const BACKUP_SCHEMA_VERSION = 1;

export function createBackup() {
  const keys = {
    tasks: "student-life-planner.tasks.v1",
    sessions: "student-life-planner.sessions.v1",
    preferences: "student-life-planner.preferences.v1",
    externalEvents: "student-life-planner.external-events.v1",
    calendarImports: "student-life-planner.calendar-imports.v1",
  };
  const data = {};
  Object.entries(keys).forEach(([name, key]) => {
    const raw = localStorage.getItem(key);
    if (!raw) {
      data[name] = name === "preferences" ? {} : [];
      return;
    }
    try {
      data[name] = JSON.parse(raw);
    } catch (error) {
      data[name] = name === "preferences" ? {} : [];
    }
  });
  return {
    app: "Student Life Planner",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function exportBackup() {
  const backup = createBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `student-life-planner-backup-${stamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function validateBackup(value) {
  const errors = {};
  if (!value || typeof value !== "object") return { ok: false, errors: { form: "The backup is not valid JSON." } };
  if (value.app !== "Student Life Planner") errors.app = "This is not a Student Life Planner backup.";
  if (value.schemaVersion !== BACKUP_SCHEMA_VERSION) errors.schemaVersion = "This backup schema version is not supported.";
  if (!value.data || typeof value.data !== "object") errors.data = "The backup data section is missing.";
  if (value.data) {
    ["tasks", "sessions", "externalEvents", "calendarImports"].forEach((key) => {
      if (!Array.isArray(value.data[key])) errors[key] = `The backup ${key} collection is invalid.`;
    });
    if (!value.data.preferences || typeof value.data.preferences !== "object" || Array.isArray(value.data.preferences)) {
      errors.preferences = "The backup preferences object is invalid.";
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
}

export function previewBackup(value) {
  const data = value.data;
  return {
    tasks: data.tasks.length,
    sessions: data.sessions.length,
    preferences: Object.keys(data.preferences).length,
    externalEvents: data.externalEvents.length,
    calendarImports: data.calendarImports.length,
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validTask(task) {
  return isPlainObject(task) && typeof task.id === "string" && typeof task.title === "string"
    && ["todo", "in_progress", "completed"].includes(task.status)
    && ["low", "medium", "high"].includes(task.priority)
    && Number.isFinite(Number(task.estimatedMinutes));
}

function validSession(session) {
  return isPlainObject(session) && typeof session.id === "string" && typeof session.title === "string"
    && typeof session.date === "string" && typeof session.startTime === "string" && typeof session.endTime === "string";
}

function validCalendarImport(source) {
  return isPlainObject(source) && typeof source.id === "string" && typeof source.name === "string"
    && ["canvas", "ical"].includes(source.type);
}

function validExternalEvent(event) {
  return isPlainObject(event) && typeof event.id === "string" && typeof event.sourceId === "string"
    && typeof event.title === "string" && typeof event.allDay === "boolean"
    && (event.allDay ? typeof event.startDate === "string" : typeof event.startAt === "string");
}

export function restoreBackup(value) {
  const validation = validateBackup(value);
  if (!validation.ok) return validation;
  if (!value.data.tasks.every(validTask)) return { ok: false, errors: { tasks: "The backup contains an invalid task." } };
  if (!value.data.sessions.every(validSession)) return { ok: false, errors: { sessions: "The backup contains an invalid study session." } };
  if (!value.data.calendarImports.every(validCalendarImport)) return { ok: false, errors: { calendarImports: "The backup contains an invalid calendar source." } };
  if (!value.data.externalEvents.every(validExternalEvent)) return { ok: false, errors: { externalEvents: "The backup contains an invalid external event." } };

  const keys = {
    tasks: "student-life-planner.tasks.v1",
    sessions: "student-life-planner.sessions.v1",
    preferences: "student-life-planner.preferences.v1",
    externalEvents: "student-life-planner.external-events.v1",
    calendarImports: "student-life-planner.calendar-imports.v1",
  };
  const encoded = Object.fromEntries(Object.entries(keys).map(([name, key]) => [key, JSON.stringify(value.data[name])]));
  const previous = Object.fromEntries(Object.values(keys).map((key) => [key, localStorage.getItem(key)]));

  try {
    Object.entries(encoded).forEach(([key, content]) => localStorage.setItem(key, content));
    window.dispatchEvent(new CustomEvent("backup:restored"));
    return { ok: true };
  } catch (error) {
    Object.entries(previous).forEach(([key, raw]) => {
      try {
        if (raw === null) localStorage.removeItem(key);
        else localStorage.setItem(key, raw);
      } catch (rollbackError) {}
    });
    return { ok: false, errors: { form: "Backup restoration could not be saved; previous data was retained." } };
  }
}
