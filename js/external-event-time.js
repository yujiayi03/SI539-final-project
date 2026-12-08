import { addDays, parseLocalDate } from "./session-manager.js";

export function getExternalInterval(event, date) {
  if (event.allDay) {
    return event.startDate <= date && date <= event.endDate ? [0, 1440] : null;
  }

  const start = new Date(event.startAt);
  const end = new Date(event.endAt);
  const midnight = parseLocalDate(date);
  const nextMidnight = addDays(midnight, 1);
  if (start >= nextMidnight || end <= midnight || !(end > start)) return null;

  const startMinutes = start <= midnight ? 0 : start.getHours() * 60 + start.getMinutes();
  const endMinutes = end >= nextMidnight ? 1440 : end.getHours() * 60 + end.getMinutes()
    + Number(end.getSeconds() > 0 || end.getMilliseconds() > 0);
  return [startMinutes, Math.max(startMinutes + 1, endMinutes)];
}
