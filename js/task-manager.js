export function applyTaskFilters(tasks, filters) {
  const query = (filters.search || "").trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (filters.status && filters.status !== "all" && task.status !== filters.status) return false;
    if (filters.priority && filters.priority !== "all" && task.priority !== filters.priority) return false;
    if (filters.course && filters.course !== "all" && task.course !== filters.course) return false;

    if (query) {
      const searchable = `${task.title || ""} ${task.description || ""} ${task.course || ""}`.toLowerCase();
      if (!searchable.includes(query)) return false;
    }
    return true;
  });

  const priorityRank = { high: 0, medium: 1, low: 2 };
  return [...filtered].sort((a, b) => {
    if (filters.sort === "due_latest") {
      return compareDueDates(b, a);
    }
    if (filters.sort === "priority") {
      return priorityRank[a.priority] - priorityRank[b.priority];
    }
    if (filters.sort === "recent") {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    return compareDueDates(a, b);
  });
}

function compareDueDates(a, b) {
  const aValue = a.dueDate ? `${a.dueDate}T${a.dueTime || "23:59"}` : "9999-12-31T23:59";
  const bValue = b.dueDate ? `${b.dueDate}T${b.dueTime || "23:59"}` : "9999-12-31T23:59";
  return new Date(aValue).getTime() - new Date(bValue).getTime();
}

export function getTaskSummary(tasks) {
  return {
    total: tasks.length,
    todo: tasks.filter((task) => task.status === "todo").length,
    inProgress: tasks.filter((task) => task.status === "in_progress").length,
    completed: tasks.filter((task) => task.status === "completed").length,
  };
}

export function getTaskGroups(tasks) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const groups = { overdue: [], today: [], upcoming: [], noDueDate: [] };

  tasks.forEach((task) => {
    if (!task.dueDate) {
      groups.noDueDate.push(task);
      return;
    }
    if (task.status === "completed") {
      groups.upcoming.push(task);
      return;
    }

    if (task.dueDate < today) {
      groups.overdue.push(task);
    } else if (task.dueDate === today) {
      groups.today.push(task);
    } else {
      groups.upcoming.push(task);
    }
  });
  return groups;
}
