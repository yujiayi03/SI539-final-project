import { getAllSessions } from "./session-store.js";

function pad(value) {
  return String(value).padStart(2, "0");
}

function toUtcIcs(dateString, timeString) {
  const [year, month, day] = dateString.split("-").map(Number);
  const [hour, minute] = timeString.split(":").map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldLine(line) {
  const encoder = new TextEncoder();
  let result = "";
  let current = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += `${current}\r\n `;
      current = character;
      bytes = size + 1;
    } else {
      current += character;
      bytes += size;
    }
  }
  return result + current;
}

export function exportLocalSessions(scope, startDate) {
  let sessions = getAllSessions();
  if (scope === "week" && startDate) {
    const [year, month, day] = startDate.split("-").map(Number);
    const end = new Date(year, month - 1, day);
    end.setDate(end.getDate() + 6);
    const endString = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
    sessions = sessions.filter((session) => session.date >= startDate && session.date <= endString);
  } else if (scope === "future") {
    const now = new Date();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    sessions = sessions.filter((session) => session.date >= today);
  }

  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Student Life Planner//Study Sessions//EN",
    "CALSCALE:GREGORIAN",
  ];

  sessions.forEach((session) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeText(session.id)}@student-life-planner.local`,
      `DTSTAMP:${now}`,
      `DTSTART:${toUtcIcs(session.date, session.startTime)}`,
      `DTEND:${toUtcIcs(session.date, session.endTime)}`,
      `SUMMARY:${escapeText(session.customTitle || session.title || "Study session")}`,
      `DESCRIPTION:${escapeText(session.notes || "Student Life Planner study session")}`
    );
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR");

  const blob = new Blob([lines.map(foldLine).join("\r\n") + "\r\n"], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "student-life-planner-schedule.ics";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return sessions.length;
}
