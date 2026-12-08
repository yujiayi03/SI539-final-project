import { getExternalInterval } from "./external-event-time.js";
import { getAllTasks } from "./task-store.js";
import { getAllSessions } from "./session-store.js";
import { getPreferences } from "./study-preferences-store.js";
import { toLocalDateString, addDays, timeToMinutes, minutesToTime } from "./session-manager.js";

const priorityRank = { high: 0, medium: 1, low: 2 };

function parseDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateDifference(dateString, today) {
  const deadline = parseDate(dateString);
  const current = parseDate(today);
  return Math.round((deadline - current) / 86400000);
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

export function findSessionConflicts(sessions) {
  const conflicts = [];
  for (let i = 0; i < sessions.length; i += 1) {
    for (let j = i + 1; j < sessions.length; j += 1) {
      const a = sessions[i];
      const b = sessions[j];
      if (a.date !== b.date) continue;
      if (overlaps(timeToMinutes(a.startTime), timeToMinutes(a.endTime),
        timeToMinutes(b.startTime), timeToMinutes(b.endTime))) {
        conflicts.push({ a, b });
      }
    }
  }
  return conflicts;
}

export function generateStudyPlan({
  tasks = getAllTasks(),
  sessions = getAllSessions(),
  externalEvents = [],
  planningMonday,
  preferences = getPreferences(),
  now = new Date(),
} = {}) {
  const today = toLocalDateString(now);
  const weekStart = planningMonday ? toLocalDateString(planningMonday) : today;
  const weekEndDate = addDays(parseDate(weekStart), 6);
  const planningEnd = toLocalDateString(weekEndDate);
  const planningEndWithBuffer = toLocalDateString(addDays(parseDate(planningEnd), 7));
  const candidates = [];
  const unscheduledTasks = [];

  tasks.filter((task) => task.status === "todo" || task.status === "in_progress").forEach((task) => {
    const existingFutureMinutes = sessions
      .filter((session) => session.taskId === task.id && session.date >= weekStart)
      .reduce((total, session) => total + Math.max(0, timeToMinutes(session.endTime) - timeToMinutes(session.startTime)), 0);
    const estimated = Number(task.estimatedMinutes);
    if (!Number.isFinite(estimated) || estimated < 5) {
      unscheduledTasks.push({
        taskId: task.id,
        title: task.title,
        reason: "This task has no usable estimated workload.",
      });
      return;
    }

    const remaining = Math.max(0, estimated - existingFutureMinutes);
    if (remaining === 0) {
      unscheduledTasks.push({
        taskId: task.id,
        title: task.title,
        reason: "The estimated workload for this task is already scheduled.",
      });
      return;
    }

    const urgency = task.dueDate ? classifyUrgency(task.dueDate, today) : "No deadline";
    candidates.push({
      ...task,
      remainingMinutes: remaining,
      existingFutureMinutes,
      urgency,
    });
  });

  candidates.sort((a, b) => {
    if (!a.dueDate && b.dueDate) return 1;
    if (a.dueDate && !b.dueDate) return -1;
    if (a.dueDate && b.dueDate) {
      const deadlineDifference = a.dueDate.localeCompare(b.dueDate);
      if (deadlineDifference !== 0) return deadlineDifference;
    }
    const priorityDifference = priorityRank[a.priority] - priorityRank[b.priority];
    if (priorityDifference !== 0) return priorityDifference;
    if (b.remainingMinutes !== a.remainingMinutes) return b.remainingMinutes - a.remainingMinutes;
    return (a.createdAt || "").localeCompare(b.createdAt || "") || a.title.localeCompare(b.title);
  });

  const proposals = [];
  const dayUsage = new Map();
  const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

  candidates.forEach((task) => {
    let remaining = task.remainingMinutes;
    if (task.dueDate) {
      const deadline = parseDate(task.dueDate);
      const deadlineDate = toLocalDateString(deadline);
      if (deadlineDate < weekStart) {
        // Overdue tasks are scheduled in available future time in the selected week.
      }
    }

    const schedulingHorizon = task.dueDate ? 14 : 7;
    for (let offset = 0; offset < schedulingHorizon && remaining > 0; offset += 1) {
      const date = addDays(parseDate(weekStart), offset);
      const dateString = toLocalDateString(date);
      if (dateString > planningEndWithBuffer) break;
      if (task.dueDate && dateString > task.dueDate) break;

      const dayName = dayNames[date.getDay()];
      const availability = preferences.availability[dayName];
      if (!availability || !availability.enabled) continue;

      let cursor = timeToMinutes(availability.startTime);
      const availabilityEnd = timeToMinutes(availability.endTime);
      let used = dayUsage.get(dateString) || 0;
      const existingMinutes = sessions
        .filter((session) => session.date === dateString)
        .reduce((total, session) => total + Math.max(0, timeToMinutes(session.endTime) - timeToMinutes(session.startTime)), 0);

      if (dateString === today) {
        const nowMinutes = now.getHours() * 60 + now.getMinutes();
        cursor = Math.max(cursor, nowMinutes);
      }

      while (cursor < availabilityEnd && remaining > 0 && used < preferences.maxStudyMinutesPerDay) {
        const occupied = [
          ...sessions.filter((session) => session.date === dateString)
            .map((session) => [timeToMinutes(session.startTime), timeToMinutes(session.endTime)]),
          ...proposals.filter((proposal) => proposal.date === dateString)
            .map((proposal) => [timeToMinutes(proposal.startTime), timeToMinutes(proposal.endTime)]),
          ...externalEvents.filter((event) => event.blocksStudyTime !== false)
            .map((event) => getExternalInterval(event, dateString)).filter(Boolean),
        ].sort((a, b) => a[0] - b[0]);

        let nextCursor = cursor;
        let blocked = false;
        for (const [occupiedStart, occupiedEnd] of occupied) {
          if (overlaps(nextCursor, nextCursor + 25, occupiedStart, occupiedEnd)) {
            nextCursor = occupiedEnd + preferences.breakMinutes;
            blocked = true;
          }
        }
        if (blocked) {
          cursor = nextCursor;
          continue;
        }

        const nextCommitment = occupied
          .filter(([occupiedStart]) => occupiedStart >= cursor)
          .map(([occupiedStart]) => occupiedStart)
          .sort((a, b) => a - b)[0] ?? availabilityEnd;

        const freeMinutes = Math.min(availabilityEnd, nextCommitment) - cursor;
        const remainingDaily = preferences.maxStudyMinutesPerDay - used - existingMinutes;
        if (freeMinutes <= 0 || remainingDaily <= 0) break;

        let duration = Math.min(preferences.preferredDuration, remaining, freeMinutes, remainingDaily);
        if (duration < 25) {
          if (duration >= 5) duration = duration;
          else break;
        }
        if (duration <= 0) break;

        const end = cursor + duration;
        const proposal = {
          id: `proposal-${task.id}-${dateString}-${minutesToTime(cursor)}`,
          taskId: task.id,
          title: task.title,
          course: task.course,
          date: dateString,
          startTime: minutesToTime(cursor),
          endTime: minutesToTime(end),
          durationMinutes: duration,
          priority: task.priority,
          dueDate: task.dueDate,
          urgency: task.urgency,
          explanation: buildExplanation(task),
        };
        proposals.push(proposal);
        remaining -= duration;
        used += duration;
        dayUsage.set(dateString, used);
        cursor = end + preferences.breakMinutes;
      }
    }

    if (remaining > 0) {
      unscheduledTasks.push({
        taskId: task.id,
        title: task.title,
        reason: task.dueDate
          ? "No suitable time slots remain before the deadline."
          : "No suitable time slots remain in the planning week.",
        remainingMinutes: remaining,
      });
    }
  });

  const existingLinkedMinutes = sessions
    .filter((session) => session.taskId && session.date >= weekStart)
    .reduce((total, session) => total + Math.max(0, timeToMinutes(session.endTime) - timeToMinutes(session.startTime)), 0);
  const totalRemaining = candidates.reduce((total, task) => total + task.remainingMinutes, 0);
  const proposedMinutes = proposals.reduce((total, proposal) => total + proposal.durationMinutes, 0);
  const fullyScheduledTaskIds = new Set(
    candidates
      .filter((task) => !unscheduledTasks.some((item) => item.taskId === task.id))
      .map((task) => task.id)
  );

  return {
    proposals,
    unscheduledTasks,
    summary: {
      totalRemainingMinutes: totalRemaining,
      existingScheduledMinutes: existingLinkedMinutes,
      proposedMinutes,
      tasksConsidered: candidates.length,
      tasksFullyScheduled: fullyScheduledTaskIds.size,
      tasksRequiringTime: unscheduledTasks.length,
    },
  };
}

function classifyUrgency(dueDate, today) {
  const days = dateDifference(dueDate, today);
  if (days < 0) return "Overdue";
  if (days === 0) return "Due today";
  if (days <= 3) return "Due within 3 days";
  if (days <= 7) return "Due within 7 days";
  return "Due later";
}

function buildExplanation(task) {
  if (task.urgency === "Overdue") return "This task is overdue and needs attention.";
  if (task.existingFutureMinutes > 0) {
    return `${task.existingFutureMinutes} of ${task.estimatedMinutes} estimated minutes are already scheduled.`;
  }
  if (!task.dueDate) return "This task has no deadline and is scheduled after more urgent work.";
  const days = dateDifference(task.dueDate, toLocalDateString(new Date()));
  const priorityText = `${task.priority.charAt(0).toUpperCase()}${task.priority.slice(1)} priority`;
  if (days === 1) return `${priorityText} and due tomorrow.`;
  if (days >= 0) return `${priorityText} and due in ${days} days.`;
  return "This deadline has been missed.";
}
