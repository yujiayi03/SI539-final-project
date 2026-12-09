import {
  initializeCalendarStore,
  getCalendarImports,
  getExternalEvents,
  getStorageIssue,
  updateCalendarImport,
  removeCalendarImport,
} from "./calendar-import-store.js";

initializeCalendarStore();

export function loadCalendarConnections() {
  return { sources: getSources(), events: getExternalEvents(), syncIssue: getStorageIssue() };
}

export function refreshExternalEvents() {
  return getExternalEvents();
}

export function getSources() {
  return getCalendarImports();
}

export function getCalendarSourceHues(sources) {
  return new Map(sources.map((source, index) => [source.id, (205 + index * 137.508) % 360]));
}

export function getEvents() {
  const visibleIds = new Set(getSources().filter((source) => source.visible).map((source) => source.id));
  return getExternalEvents().filter((event) => visibleIds.has(event.sourceId));
}

export function getSchedulingEvents() {
  const enabledIds = new Set(getSources().filter((source) => source.includeInScheduling).map((source) => source.id));
  return getExternalEvents()
    .filter((event) => enabledIds.has(event.sourceId))
    .map((event) => {
      const source = getSources().find((item) => item.id === event.sourceId);
      return {
        ...event,
        blocksStudyTime: event.allDay
          ? Boolean(source?.allDayBlocksTime)
          : true,
      };
    });
}

export function getExternalCalendarIssue() {
  return getStorageIssue();
}

export async function updateCalendarSource(id, updates) {
  const result = updateCalendarImport(id, updates);
  if (!result.ok) throw new Error(result.errors?.form || "Calendar could not be updated.");
  return getCalendarImportSafe(id);
}

function getCalendarImportSafe(id) {
  return getSources().find((source) => source.id === id) || null;
}

export async function disconnectCalendarSource(id) {
  const result = removeCalendarImport(id);
  if (!result.ok) throw new Error(result.errors?.form || "Calendar could not be removed.");
}
