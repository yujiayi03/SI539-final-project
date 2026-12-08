export const PREFERENCES_STORAGE_KEY = "student-life-planner.preferences.v1";

export function getDefaultPreferences() {
  return {
    availability: {
      monday: { enabled: true, startTime: "16:00", endTime: "21:00" },
      tuesday: { enabled: true, startTime: "16:00", endTime: "21:00" },
      wednesday: { enabled: true, startTime: "16:00", endTime: "21:00" },
      thursday: { enabled: true, startTime: "16:00", endTime: "21:00" },
      friday: { enabled: true, startTime: "16:00", endTime: "21:00" },
      saturday: { enabled: true, startTime: "10:00", endTime: "18:00" },
      sunday: { enabled: true, startTime: "10:00", endTime: "18:00" },
    },
    preferredDuration: 50,
    breakMinutes: 10,
    maxStudyMinutesPerDay: 180,
  };
}

let preferences = getDefaultPreferences();
let storageIssue = null;

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function initializePreferencesStore() {
  let saved = null;
  try {
    saved = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (saved === null) {
      preferences = getDefaultPreferences();
      return;
    }
    const parsed = JSON.parse(saved);
    const valid = validatePreferences(parsed);
    if (!valid.ok) throw new Error("Malformed preference data");
    preferences = deepClone(parsed);
  } catch (error) {
    preferences = getDefaultPreferences();
    storageIssue = "Saved study preferences could not be read. Starter preferences were used.";
    if (saved) {
      try {
        localStorage.setItem(`${PREFERENCES_STORAGE_KEY}.corrupt-backup`, saved);
      } catch (backupError) {
        storageIssue = "Saved study preferences could not be read, and no backup could be created.";
      }
    }
  }
}

export function getPreferences() {
  return deepClone(preferences);
}

export function getPreferenceStorageIssue() {
  return storageIssue;
}

export function validatePreferences(value) {
  const errors = {};
  if (!value || typeof value !== "object") return { ok: false, errors: { form: "Invalid preferences." } };

  if (![25, 50, 60, 75, 90].includes(Number(value.preferredDuration))) {
    errors.preferredDuration = "Choose a supported preferred session duration.";
  }
  if (![0, 5, 10, 15].includes(Number(value.breakMinutes))) {
    errors.breakMinutes = "Choose a supported break duration.";
  }
  const dailyLimit = Number(value.maxStudyMinutesPerDay);
  if (!Number.isFinite(dailyLimit) || dailyLimit < 25 || dailyLimit > 720) {
    errors.maxStudyMinutesPerDay = "Daily study limit must be between 25 and 720 minutes.";
  }

  if (!value.availability || typeof value.availability !== "object") {
    errors.availability = "Study availability is missing.";
  } else {
    ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].forEach((day) => {
      const window = value.availability[day];
      if (!window || typeof window !== "object") {
        errors[day] = "Configure this day's availability.";
      } else if (window.enabled && (!window.startTime || !window.endTime || window.endTime <= window.startTime)) {
        errors[day] = "End time must be later than start time.";
      }
    });
  }

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
}

export function savePreferences(nextPreferences) {
  const result = validatePreferences(nextPreferences);
  if (!result.ok) return result;

  const normalized = deepClone(nextPreferences);
  normalized.preferredDuration = Number(normalized.preferredDuration);
  normalized.breakMinutes = Number(normalized.breakMinutes);
  normalized.maxStudyMinutesPerDay = Number(normalized.maxStudyMinutesPerDay);

  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(normalized));
    preferences = normalized;
    storageIssue = null;
    window.dispatchEvent(new CustomEvent("preferences:changed", { detail: { preferences: getPreferences() } }));
    return { ok: true };
  } catch (error) {
    storageIssue = "Study preferences could not be saved. LocalStorage is unavailable or full.";
    return { ok: false, errors: { form: storageIssue } };
  }
}
