export const SESSIONS_STORAGE_KEY = "student-life-planner.sessions.v1";

let sessions = [];
let storageIssue = null;

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeOptional(value) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed || null;
}

function normalizeStoredSession(session) {
  if (!session || typeof session !== "object") return null;
  const now = new Date().toISOString();
  return {
    id: typeof session.id === "string" && session.id ? session.id : generateId(),
    taskId: normalizeOptional(session.taskId),
    title: typeof session.title === "string" ? session.title.trim() : "",
    customTitle: normalizeOptional(session.customTitle),
    date: normalizeOptional(session.date),
    startTime: normalizeOptional(session.startTime),
    endTime: normalizeOptional(session.endTime),
    notes: normalizeOptional(session.notes),
    createdAt: typeof session.createdAt === "string" ? session.createdAt : now,
    updatedAt: typeof session.updatedAt === "string" ? session.updatedAt : now,
  };
}

function notifySessionsChanged() {
  window.dispatchEvent(new CustomEvent("sessions:changed", { detail: { sessions: getAllSessions() } }));
}

function persistSessions(nextSessions) {
  try {
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(nextSessions));
    storageIssue = null;
    return true;
  } catch (error) {
    storageIssue = "Session changes could not be saved. LocalStorage is unavailable or full.";
    return false;
  }
}

export function initializeSessionStore() {
  let saved = null;
  try {
    saved = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (saved === null) {
      sessions = [];
      return;
    }
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Malformed session data");
    sessions = parsed.map(normalizeStoredSession).filter(Boolean);

    const unique = new Map();
    sessions.forEach((session) => unique.set(session.id, session));
    sessions = [...unique.values()];
  } catch (error) {
    sessions = [];
    storageIssue = "Saved study sessions could not be read. They were not overwritten.";
    if (saved) {
      try {
        localStorage.setItem(`${SESSIONS_STORAGE_KEY}.corrupt-backup`, saved);
      } catch (backupError) {
        storageIssue = "Saved study sessions could not be read, and no backup could be created.";
      }
    }
  }
}

export function getStorageIssue() {
  return storageIssue;
}

export function getAllSessions() {
  return sessions.map((session) => ({ ...session }));
}

export function getSessionsForDate(date) {
  return sessions
    .filter((session) => session.date === date)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function getSessionById(id) {
  const session = sessions.find((item) => item.id === id);
  return session ? { ...session } : null;
}

export function validateSession(sessionData) {
  const errors = {};
  const title = typeof sessionData.title === "string" ? sessionData.title.trim() : "";
  const taskId = normalizeOptional(sessionData.taskId);

  if (!normalizeOptional(sessionData.date)) errors.date = "Choose a study session date.";
  if (!normalizeOptional(sessionData.startTime)) errors.startTime = "Choose a start time.";
  if (!normalizeOptional(sessionData.endTime)) errors.endTime = "Choose an end time.";

  if (sessionData.startTime && sessionData.endTime &&
      sessionData.endTime <= sessionData.startTime) {
    errors.endTime = "End time must be later than start time.";
  }

  if (!taskId && !title) {
    errors.title = "Enter a title for an independent study session.";
  }

  return errors;
}

export function createSession(sessionData) {
  const errors = validateSession(sessionData);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (hasSessionConflict(sessionData)) {
    return { ok: false, errors: { endTime: "This time overlaps an existing study session." } };
  }

  const now = new Date().toISOString();
  const taskId = normalizeOptional(sessionData.taskId);
  const session = {
    id: generateId(),
    taskId,
    title: taskId ? normalizeOptional(sessionData.title) : sessionData.title.trim(),
    customTitle: taskId ? normalizeOptional(sessionData.customTitle) : null,
    date: normalizeOptional(sessionData.date),
    startTime: normalizeOptional(sessionData.startTime),
    endTime: normalizeOptional(sessionData.endTime),
    notes: normalizeOptional(sessionData.notes),
    createdAt: now,
    updatedAt: now,
  };

  const previous = sessions;
  sessions = [...sessions, session];
  if (!persistSessions(sessions)) {
    sessions = previous;
    return { ok: false, errors: { form: storageIssue } };
  }

  notifySessionsChanged();
  return { ok: true, session: { ...session } };
}

export function updateSession(id, updates) {
  const index = sessions.findIndex((session) => session.id === id);
  if (index === -1) return { ok: false, errors: { form: "Study session not found." } };

  const merged = { ...sessions[index], ...updates };
  const errors = validateSession(merged);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (hasSessionConflict(merged, id)) {
    return { ok: false, errors: { endTime: "This time overlaps another study session." } };
  }

  const taskId = normalizeOptional(merged.taskId);
  const updated = {
    ...sessions[index],
    taskId,
    title: taskId ? normalizeOptional(merged.title) : merged.title.trim(),
    customTitle: taskId ? normalizeOptional(merged.customTitle) : null,
    date: normalizeOptional(merged.date),
    startTime: normalizeOptional(merged.startTime),
    endTime: normalizeOptional(merged.endTime),
    notes: normalizeOptional(merged.notes),
    updatedAt: new Date().toISOString(),
  };

  const previous = sessions;
  sessions = sessions.map((session) => session.id === id ? updated : session);
  if (!persistSessions(sessions)) {
    sessions = previous;
    return { ok: false, errors: { form: storageIssue } };
  }

  notifySessionsChanged();
  return { ok: true, session: { ...updated } };
}

export function deleteSession(id) {
  if (!sessions.some((session) => session.id === id)) {
    return { ok: false, errors: { form: "Study session not found." } };
  }

  const previous = sessions;
  sessions = sessions.filter((session) => session.id !== id);
  if (!persistSessions(sessions)) {
    sessions = previous;
    return { ok: false, errors: { form: storageIssue } };
  }

  notifySessionsChanged();
  return { ok: true };
}

export function findSessionConflicts(excludeId = null) {
  const conflicts = [];
  const candidates = sessions.filter((session) => session.id !== excludeId);
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) {
      const a = candidates[i];
      const b = candidates[j];
      if (a.date !== b.date) continue;
      const aStart = timeStringToMinutes(a.startTime);
      const aEnd = timeStringToMinutes(a.endTime);
      const bStart = timeStringToMinutes(b.startTime);
      const bEnd = timeStringToMinutes(b.endTime);
      if (aStart < bEnd && aEnd > bStart) conflicts.push({ a, b });
    }
  }
  return conflicts;
}

export function hasSessionConflict(sessionData, excludeId = null) {
  if (!sessionData.date || !sessionData.startTime || !sessionData.endTime) return null;
  const start = timeStringToMinutes(sessionData.startTime);
  const end = timeStringToMinutes(sessionData.endTime);
  return sessions.find((session) => {
    if (excludeId && session.id === excludeId) return false;
    if (session.date !== sessionData.date) return false;
    const sessionStart = timeStringToMinutes(session.startTime);
    const sessionEnd = timeStringToMinutes(session.endTime);
    return start < sessionEnd && end > sessionStart;
  }) || null;
}

function timeStringToMinutes(time) {
  if (!time) return 0;
  const [hours, minutes] = time.split(":").map(Number);
  return (hours * 60) + minutes;
}

export function reconcileDeletedTaskLinks(activeTaskIds) {
  const active = new Set(activeTaskIds);
  let changed = false;
  sessions = sessions.map((session) => {
    if (!session.taskId || active.has(session.taskId)) return session;
    changed = true;
    return {
      ...session,
      taskId: null,
      title: session.customTitle || session.title,
      customTitle: null,
      updatedAt: new Date().toISOString(),
    };
  });
  if (changed) {
    persistSessions(sessions);
    notifySessionsChanged();
  }
}
