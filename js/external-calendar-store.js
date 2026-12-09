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

export const CALENDAR_COLOR_PALETTE = [
  { id: "purple", label: "Purple", background: "#F0EBFF", text: "#5A3BB4", accent: "#7655E8" },
  { id: "blue", label: "Blue", background: "#E8F2FF", text: "#245A9A", accent: "#60A5FA" },
  { id: "coral", label: "Coral / Pink", background: "#FFE8EC", text: "#A83B52", accent: "#FB7185" },
  { id: "mint", label: "Mint / Green", background: "#DDF8ED", text: "#126B4B", accent: "#34C98A" },
  { id: "orange", label: "Warm Orange", background: "#FFF0E4", text: "#9A4F0A", accent: "#F59E42" },
];

const LEGACY_CALENDAR_COLORS = new Map([["lavender", "purple"], ["teal", "mint"], ["gold", "orange"], ["plum", "purple"]]);

export function getCalendarColor(source, sources) {
  const selected = LEGACY_CALENDAR_COLORS.get(source.color) ?? source.color;
  if (CALENDAR_COLOR_PALETTE.some((color) => color.id === selected)) return selected;
  const index = sources.findIndex((item) => item.id === source.id);
  return CALENDAR_COLOR_PALETTE[(index < 0 ? 0 : index) % CALENDAR_COLOR_PALETTE.length].id;
}

export function getCalendarSourceStyles(sources) {
  return new Map(sources.map((source) => {
    const selected = CALENDAR_COLOR_PALETTE.find((color) => color.id === getCalendarColor(source, sources));
    return [source.id, `--calendar-source-background:${selected.background};--calendar-source-text:${selected.text};--calendar-source-accent:${selected.accent}`];
  }));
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
