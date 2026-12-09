export const EXTERNAL_EVENTS_KEY = "student-life-planner.external-events.v1";
export const CALENDAR_IMPORTS_KEY = "student-life-planner.calendar-imports.v1";

let imports = [];
let events = [];
let storageIssue = null;

function normalizeOptional(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readArray(key) {
  const saved = localStorage.getItem(key);
  if (saved === null) return [];
  const parsed = JSON.parse(saved);
  if (!Array.isArray(parsed)) throw new Error(`Malformed data in ${key}`);
  return parsed;
}

function writeCalendarState(nextImports, nextEvents) {
  const keys = [CALENDAR_IMPORTS_KEY, EXTERNAL_EVENTS_KEY];
  const previous = keys.map((key) => localStorage.getItem(key));
  try {
    localStorage.setItem(CALENDAR_IMPORTS_KEY, JSON.stringify(nextImports));
    localStorage.setItem(EXTERNAL_EVENTS_KEY, JSON.stringify(nextEvents));
    return true;
  } catch (error) {
    keys.forEach((key, index) => {
      try {
        if (previous[index] === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous[index]);
      } catch (rollbackError) {}
    });
    return false;
  }
}

export function initializeCalendarStore() {
  try {
    imports = readArray(CALENDAR_IMPORTS_KEY);
    events = readArray(EXTERNAL_EVENTS_KEY);
    storageIssue = null;
  } catch (error) {
    try {
      const raw = localStorage.getItem(CALENDAR_IMPORTS_KEY);
      if (raw) localStorage.setItem(`${CALENDAR_IMPORTS_KEY}.corrupt-backup`, raw);
      const rawEvents = localStorage.getItem(EXTERNAL_EVENTS_KEY);
      if (rawEvents) localStorage.setItem(`${EXTERNAL_EVENTS_KEY}.corrupt-backup`, rawEvents);
    } catch (backupError) {}
    imports = [];
    events = [];
    storageIssue = "Imported calendar data could not be read. Existing data was preserved.";
  }
}

export function getStorageIssue() {
  return storageIssue;
}

export function getCalendarImports() {
  return imports.map((item) => ({ ...item }));
}

export function getExternalEvents() {
  return events.map((item) => ({ ...item }));
}

export function getCalendarImport(id) {
  const source = imports.find((item) => item.id === id);
  return source ? { ...source } : null;
}

export function persistImportedCalendar(source, sourceEvents) {
  const existing = imports.find((item) => item.id === source.id);
  const now = new Date().toISOString();
  const metadata = {
    id: source.id,
    name: normalizeOptional(source.name) || "Imported Calendar",
    type: source.type === "canvas" ? "canvas" : "ical",
    color: source.color || existing?.color || null,
    importedAt: existing?.importedAt || now,
    updatedAt: now,
    eventCount: sourceEvents.length,
    visible: source.visible !== false,
    includeInScheduling: source.includeInScheduling !== false,
    allDayBlocksTime: source.allDayBlocksTime === true,
  };
  const nextImports = existing
    ? imports.map((item) => item.id === source.id ? metadata : item)
    : [...imports, metadata];
  const nextEvents = [...events.filter((event) => event.sourceId !== source.id), ...sourceEvents];
  if (!writeCalendarState(nextImports, nextEvents)) {
    storageIssue = "The imported calendar could not be saved. Available storage may be full.";
    return { ok: false, errors: { form: storageIssue } };
  }
  imports = nextImports;
  events = nextEvents;
  storageIssue = null;
  window.dispatchEvent(new CustomEvent("calendars:changed"));
  return { ok: true, source: { ...metadata } };
}

export function updateCalendarImport(id, updates) {
  const index = imports.findIndex((item) => item.id === id);
  if (index === -1) return { ok: false };
  const nextImports = imports.map((item, itemIndex) => itemIndex === index
    ? {
        ...item,
        ...updates,
        color: updates.color || item.color || null,
        name: normalizeOptional(updates.name) || item.name,
        updatedAt: new Date().toISOString(),
      }
    : item
  );
  try {
    localStorage.setItem(CALENDAR_IMPORTS_KEY, JSON.stringify(nextImports));
    imports = nextImports;
    window.dispatchEvent(new CustomEvent("calendars:changed"));
    return { ok: true };
  } catch (error) {
    return { ok: false, errors: { form: "Calendar settings could not be saved." } };
  }
}

export function removeCalendarImport(id) {
  const nextImports = imports.filter((item) => item.id !== id);
  const nextEvents = events.filter((event) => event.sourceId !== id);
  if (!writeCalendarState(nextImports, nextEvents)) {
    return { ok: false, errors: { form: "Calendar could not be removed." } };
  }
  imports = nextImports;
  events = nextEvents;
  window.dispatchEvent(new CustomEvent("calendars:changed"));
  return { ok: true };
}
