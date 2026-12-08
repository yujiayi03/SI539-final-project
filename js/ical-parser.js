const { default: ICAL } = await import("../vendor/ical.min.js");

export function parseIcsFile(text, sourceId) {
  if (text.length > 5 * 1024 * 1024) {
    throw new Error("The selected calendar file exceeds the 5 MB limit.");
  }
  if (!text.includes("BEGIN:VCALENDAR") || !text.includes("BEGIN:VEVENT")) {
    throw new Error("The selected file is not a valid iCalendar calendar.");
  }

  let jcal;
  try {
    jcal = ICAL.parse(text);
  } catch (error) {
    throw new Error("The iCalendar file could not be parsed.");
  }

  const component = new ICAL.Component(jcal);
  const vevents = component.getAllSubcomponents("vevent");
  const rangeStart = new Date();
  rangeStart.setDate(rangeStart.getDate() - 90);
  rangeStart.setHours(0, 0, 0, 0);
  const rangeEnd = new Date();
  rangeEnd.setDate(rangeEnd.getDate() + 365);
  rangeEnd.setHours(23, 59, 59, 999);

  const normalized = [];
  const skippedEvents = [];
  const recurrenceExceptions = new Map();
  let skipped = 0;
  let recurring = 0;
  let maxExceeded = false;

  vevents.forEach((vevent) => {
    const recurrenceIdProperty = vevent.getFirstProperty("recurrence-id");
    if (recurrenceIdProperty) {
      const uid = textProperty(vevent, "uid");
      const recurrenceId = recurrenceIdProperty.getFirstValue()?.toString();
      const exceptionEvent = new ICAL.Event(vevent);
      const status = textProperty(vevent, "status") || "";
      const key = `${uid}|${recurrenceId}`;
      if (status.toUpperCase() === "CANCELLED") recurrenceExceptions.set(key, { cancelled: true });
      else recurrenceExceptions.set(key, { event: exceptionEvent });
      return;
    }
    let event;
    try {
      event = new ICAL.Event(vevent);
    } catch (error) {
      skipped += 1;
      return;
    }
    const status = vevent.getFirstPropertyValue("status");
    if (typeof status === "string" && status.toUpperCase() === "CANCELLED") {
      skipped += 1;
      skippedEvents.push({ title: textProperty(vevent, "summary") || "Untitled event", reason: "Event is cancelled." });
      return;
    }

    const uid = textProperty(vevent, "uid") || `unnamed-${skipped}-${normalized.length}`;
    const title = textProperty(vevent, "summary") || "Untitled calendar event";
    const description = textProperty(vevent, "description");
    const location = textProperty(vevent, "location");
    const url = textProperty(vevent, "url");
    const modified = vevent.getFirstPropertyValue("last-modified");
    const dtstart = vevent.getFirstPropertyValue("dtstart");
    const dtend = vevent.getFirstPropertyValue("dtend");
    if (!dtstart) {
      skipped += 1;
      skippedEvents.push({ title, reason: "Missing event start time." });
      return;
    }

    const allDay = Boolean(dtstart.isDate);
    const originalStart = dtstart.toJSDate();
    const originalEnd = dtend ? dtend.toJSDate() : event.endDate.toJSDate();

    if (!event.isRecurring()) {
      if (!isWithinRange(originalStart, originalEnd, rangeStart, rangeEnd)) return;
      const record = normalizeRecord({
        sourceId,
        uid,
        recurrenceId: null,
        title,
        description,
        location,
        url,
        start: originalStart,
        end: originalEnd,
        allDay,
        modified,
        timeZone: timeZoneFor(vevent.getFirstProperty("dtstart")),
      });
      if (record) normalized.push(record);
      else skipped += 1;
      return;
    }

    recurring += 1;
    const iterator = event.iterator();
    let occurrence = iterator.next();
    let count = 0;
    while (occurrence && count < 5000) {
      if (normalized.length >= 5000) {
        maxExceeded = true;
        break;
      }
      if (!occurrence) break;
      const occurrenceStart = occurrence.toJSDate();
      if (occurrenceStart > rangeEnd) break;
      if (occurrenceStart >= rangeStart) {
        const duration = originalEnd.getTime() - originalStart.getTime();
        const occurrenceEnd = new Date(occurrenceStart.getTime() + duration);
        const record = normalizeRecord({
          sourceId,
          uid,
          recurrenceId: occurrence.toString(),
          title,
          description,
          location,
          url,
          start: occurrenceStart,
          end: occurrenceEnd,
          allDay,
          modified,
          timeZone: timeZoneFor(vevent.getFirstProperty("dtstart")),
        });
        if (record) normalized.push(record);
        else skipped += 1;
      }
      occurrence = iterator.next();
      count += 1;
    }
  });

  for (const [key, exception] of recurrenceExceptions) {
    const [uid, recurrenceId] = key.split("|");
    const index = normalized.findIndex((item) => item.externalUid === uid && item.recurrenceId === recurrenceId);
    if (index < 0) continue;
    if (exception.cancelled) normalized.splice(index, 1);
    else normalized[index] = normalizeException(normalized[index], exception.event);
  }

  const unique = new Map();
  normalized.forEach((record) => unique.set(record.id, record));
  const validEvents = [...unique.values()];
  const starts = validEvents.map((item) => item.allDay ? item.startDate : item.startAt.slice(0, 10)).sort();
  return {
    events: validEvents,
    skipped,
    recurring,
    maxExceeded,
    dateRange: starts.length ? { start: starts[0], end: starts[starts.length - 1] } : null,
    skippedEvents,
  };
}

function textProperty(component, name) {
  const value = component.getFirstPropertyValue(name);
  if (!value) return null;
  return typeof value === "string" ? value : String(value);
}

function isWithinRange(start, end, rangeStart, rangeEnd) {
  return end >= rangeStart && start <= rangeEnd;
}

function formatUtc(date) {
  return date.toISOString();
}

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function timeZoneFor(property) {
  return property?.getParameter("tzid") || (property?.getFirstValue()?.zone?.tzid === "UTC" ? "UTC" : null);
}

function normalizeException(original, event) {
  const start = event.startDate;
  const end = event.endDate;
  if (!start || !end || end.compare(start) <= 0) return original;
  return {
    ...original,
    title: event.summary || original.title,
    description: event.description || null,
    location: event.location || null,
    startAt: start.isDate ? null : start.toJSDate().toISOString(),
    endAt: end.isDate ? null : end.toJSDate().toISOString(),
    startDate: start.isDate ? formatDate(start.toJSDate()) : null,
    endDate: end.isDate ? formatDate(new Date(end.toJSDate().getTime() - 86400000)) : null,
    externalUrl: textProperty(event.component, "url"),
  };
}

function normalizeRecord({
  sourceId,
  uid,
  recurrenceId,
  title,
  description,
  location,
  url,
  start,
  end,
  allDay,
  modified,
  timeZone,
}) {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
  const recurrencePart = recurrenceId || "single";
  return {
    id: `${sourceId}:${uid}:${recurrencePart}`,
    sourceId,
    externalUid: uid,
    recurrenceId,
    title,
    description,
    location,
    startAt: allDay ? null : formatUtc(start),
    endAt: allDay ? null : formatUtc(end),
    startDate: allDay ? formatDate(start) : null,
    endDate: allDay ? formatDate(new Date(end.getTime() - 86400000)) : null,
    allDay,
    timeZone,
    blocksStudyTime: true,
    externalUrl: url,
    lastModified: modified ? formatUtc(modified.toJSDate()) : null,
    importedAt: new Date().toISOString(),
  };
}
