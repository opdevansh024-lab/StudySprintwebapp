/**
 * storage.js
 * Handles LocalStorage persistence, safe local date utilities,
 * CRUD operations for study entries/exams/settings, and fictional sample data.
 */

const Storage = (() => {
  const KEYS = {
    ENTRIES: "studysprint_entries_v1",
    SETTINGS: "studysprint_settings_v1",
    EXAMS: "studysprint_exams_v1",
    PLAN: "studysprint_plan_v1",
    DAILY_PLANS: "studysprint_daily_plans_v1",
    DAILY_PREFS: "studysprint_daily_prefs_v1",
    REVISIONS: "studysprint_revisions_v1",
    TIMER_STATE: "studysprint_timer_v1",
    FOCUS_HISTORY: "studysprint_focus_history_v1",
    FOCUS_PREFS: "studysprint_focus_prefs_v1",
    INITIALIZED: "studysprint_initialized_v1"
  };

  const DEFAULT_SETTINGS = {
    weeklyGoalHours: 15,
    theme: "light"
  };

  /**
   * Formats a Date object as local YYYY-MM-DD without UTC timezone shifts.
   */
  function toLocalISODate(dateObj = new Date()) {
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, "0");
    const day = String(dateObj.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  /**
   * Returns a local Date object offset by `deltaDays` from today.
   */
  function getOffsetDateISO(deltaDays) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + deltaDays);
    return toLocalISODate(d);
  }

  /**
   * Parses a YYYY-MM-DD string into a local midnight Date object.
   */
  function parseLocalDate(isoStr) {
    if (!isoStr || typeof isoStr !== "string") return null;
    const parts = isoStr.split("-");
    if (parts.length !== 3) return null;
    const year = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const d = new Date(year, month, day);
    d.setHours(0, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /**
   * Returns integer day difference (isoB - isoA). Positive if isoB is after isoA.
   */
  function daysBetween(isoA, isoB) {
    const a = parseLocalDate(isoA);
    const b = parseLocalDate(isoB);
    if (!a || !b) return 0;
    const msPerDay = 24 * 60 * 60 * 1000;
    return Math.round((b.getTime() - a.getTime()) / msPerDay);
  }

  function safeReadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (err) {
      console.error(`Failed to read ${key} from LocalStorage:`, err);
      return fallback;
    }
  }

  function safeWriteJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.error(`Failed to write ${key} to LocalStorage:`, err);
    }
  }

  function generateId(prefix = "id") {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /* -------------------- Study Entries -------------------- */

  function getEntries() {
    const entries = safeReadJSON(KEYS.ENTRIES, []);
    if (!Array.isArray(entries)) return [];
    // Sort newest date first, then newest createdAt
    return entries.slice().sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function saveEntries(entries) {
    safeWriteJSON(KEYS.ENTRIES, entries);
  }

  function addEntry({ date, subject, minutes, confidence, notes, focusSessionId }) {
    const entries = getEntries();
    const existing = focusSessionId && entries.find(e => e.focusSessionId === focusSessionId);
    if (existing) return existing;
    const newEntry = {
      id: generateId("sess"),
      date,
      subject: subject.trim(),
      minutes: Number(minutes),
      confidence: Number(confidence),
      notes: (notes || "").trim(),
      createdAt: Date.now(),
      ...(focusSessionId ? { focusSessionId } : {})
    };
    entries.push(newEntry);
    saveEntries(entries);
    return newEntry;
  }

  function updateEntry(id, updates) {
    const entries = getEntries();
    const idx = entries.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    entries[idx] = {
      ...entries[idx],
      date: updates.date,
      subject: updates.subject.trim(),
      minutes: Number(updates.minutes),
      confidence: Number(updates.confidence),
      notes: (updates.notes || "").trim()
    };
    saveEntries(entries);
    return entries[idx];
  }

  function deleteEntry(id) {
    const entries = getEntries().filter((e) => e.id !== id);
    saveEntries(entries);
  }

  /* -------------------- Settings -------------------- */

  function getSettings() {
    const saved = safeReadJSON(KEYS.SETTINGS, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved
    };
  }

  function updateSettings(partial) {
    const current = getSettings();
    const next = { ...current, ...partial };
    safeWriteJSON(KEYS.SETTINGS, next);
    return next;
  }

  /* -------------------- Exams -------------------- */

  function getExams() {
    const exams = safeReadJSON(KEYS.EXAMS, []);
    if (!Array.isArray(exams)) return [];
    return exams.slice().sort((a, b) => a.date.localeCompare(b.date));
  }

  function addExam({ subject, title, date }) {
    const exams = getExams();
    const newExam = {
      id: generateId("exam"),
      subject: subject.trim(),
      title: title.trim(),
      date
    };
    exams.push(newExam);
    safeWriteJSON(KEYS.EXAMS, exams);
    return newExam;
  }

  function deleteExam(id) {
    const exams = getExams().filter((e) => e.id !== id);
    safeWriteJSON(KEYS.EXAMS, exams);
  }

  /* -------------------- 7-Day Study Plan -------------------- */

  function getPlan() {
    const plan = safeReadJSON(KEYS.PLAN, []);
    if (!Array.isArray(plan)) return [];
    return plan.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  }

  function savePlan(planItems) {
    safeWriteJSON(KEYS.PLAN, planItems);
  }

  function addPlanItem({ date, subject, minutes, reason, source = "manual" }) {
    const plan = getPlan();
    const item = {
      id: generateId("plan"),
      date,
      subject: subject.trim(),
      minutes: Math.round(Number(minutes)),
      reason: (reason || "").trim(),
      source,
      completed: false,
      completedAt: null,
      loggedEntryId: null,
      createdAt: Date.now()
    };
    plan.push(item);
    savePlan(plan);
    return item;
  }

  function updatePlanItem(id, updates) {
    const plan = getPlan();
    const idx = plan.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    plan[idx] = {
      ...plan[idx],
      ...updates,
      subject: updates.subject !== undefined ? updates.subject.trim() : plan[idx].subject,
      minutes: updates.minutes !== undefined ? Math.round(Number(updates.minutes)) : plan[idx].minutes,
      reason: updates.reason !== undefined ? updates.reason.trim() : plan[idx].reason
    };
    savePlan(plan);
    return plan[idx];
  }

  function deletePlanItem(id) {
    const plan = getPlan().filter((p) => p.id !== id);
    savePlan(plan);
  }

  /* -------------------- Smart Daily Planner -------------------- */

  const DEFAULT_DAILY_PREFS = {
    availableMinutes: 180,
    sessionDuration: 45,
    breakDuration: 10,
    startTime: "09:00",
    subjects: [
      { id: "subj_def_1", subject: "Mathematics", priority: "high", examDate: "" },
      { id: "subj_def_2", subject: "Science", priority: "medium", examDate: "" }
    ]
  };

  function getDailyPreferences() {
    const saved = safeReadJSON(KEYS.DAILY_PREFS, null);
    if (!saved || typeof saved !== "object") {
      return {
        ...DEFAULT_DAILY_PREFS,
        subjects: DEFAULT_DAILY_PREFS.subjects.map((s) => ({ ...s }))
      };
    }
    return {
      ...DEFAULT_DAILY_PREFS,
      ...saved,
      subjects: Array.isArray(saved.subjects) ? saved.subjects : []
    };
  }

  function saveDailyPreferences(prefs) {
    safeWriteJSON(KEYS.DAILY_PREFS, prefs);
    return prefs;
  }

  function getDailyPlans() {
    const plans = safeReadJSON(KEYS.DAILY_PLANS, []);
    if (!Array.isArray(plans)) return [];
    return plans.slice().sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  function getDailyPlanById(id) {
    return getDailyPlans().find((p) => p.id === id) || null;
  }

  function saveDailyPlan(planObj) {
    const plans = getDailyPlans();
    const idx = plans.findIndex((p) => p.id === planObj.id);
    const record = {
      ...planObj,
      updatedAt: Date.now()
    };
    if (idx === -1) {
      plans.unshift(record);
    } else {
      plans[idx] = record;
    }
    safeWriteJSON(KEYS.DAILY_PLANS, plans);
    return record;
  }

  function deleteDailyPlan(id) {
    const plans = getDailyPlans().filter((p) => p.id !== id);
    safeWriteJSON(KEYS.DAILY_PLANS, plans);
  }

  /* -------------------- Persistent Revision Reminders -------------------- */

  function getRevisions() {
    const revs = safeReadJSON(KEYS.REVISIONS, []);
    if (!Array.isArray(revs)) return [];
    return revs.slice().sort((a, b) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }

  function addRevision({ subject, topic, dueDate }) {
    const revs = getRevisions();
    const item = {
      id: generateId("rev"),
      subject: subject.trim(),
      topic: (topic || "").trim(),
      dueDate,
      completed: false,
      completedAt: null,
      createdAt: Date.now()
    };
    revs.push(item);
    safeWriteJSON(KEYS.REVISIONS, revs);
    return item;
  }

  function toggleRevisionComplete(id) {
    const revs = getRevisions().map((r) =>
      r.id === id
        ? { ...r, completed: !r.completed, completedAt: !r.completed ? Date.now() : null }
        : r
    );
    safeWriteJSON(KEYS.REVISIONS, revs);
  }

  function deleteRevision(id) {
    const revs = getRevisions().filter((r) => r.id !== id);
    safeWriteJSON(KEYS.REVISIONS, revs);
  }

  /* -------------------- Focus Timer Persistence -------------------- */

  function getTimerState() {
    return safeReadJSON(KEYS.TIMER_STATE, null);
  }

  function saveTimerState(state) {
    safeWriteJSON(KEYS.TIMER_STATE, state);
  }

  function clearTimerState() {
    try {
      localStorage.removeItem(KEYS.TIMER_STATE);
    } catch (err) {
      console.error("Failed to clear timer state:", err);
    }
  }

  function getFocusHistory() {
    const value = safeReadJSON(KEYS.FOCUS_HISTORY, []);
    return Array.isArray(value) ? value : [];
  }

  function saveFocusHistory(value) { safeWriteJSON(KEYS.FOCUS_HISTORY, value); }
  function getFocusPrefs() { return safeReadJSON(KEYS.FOCUS_PREFS, {}); }
  function saveFocusPrefs(value) { safeWriteJSON(KEYS.FOCUS_PREFS, value); }

  /* -------------------- Sample Data & Reset -------------------- */

  function loadSampleData() {
    const sampleEntries = [
      {
        id: generateId("sess"),
        date: getOffsetDateISO(0),
        subject: "Mathematics",
        minutes: 75,
        confidence: 4,
        notes: "Practiced calculus integration by parts and definite integrals.",
        createdAt: Date.now() - 1000 * 60 * 60
      },
      {
        id: generateId("sess"),
        date: getOffsetDateISO(-1),
        subject: "Computer Science",
        minutes: 90,
        confidence: 5,
        notes: "Implemented binary search trees and graph BFS traversal.",
        createdAt: Date.now() - 1000 * 60 * 60 * 24
      },
      {
        id: generateId("sess"),
        date: getOffsetDateISO(-1),
        subject: "Physics",
        minutes: 50,
        confidence: 2,
        notes: "Reviewed electromagnetism Gauss's law problems; need more practice.",
        createdAt: Date.now() - 1000 * 60 * 60 * 26
      },
      {
        id: generateId("sess"),
        date: getOffsetDateISO(-2),
        subject: "English",
        minutes: 45,
        confidence: 4,
        notes: "Drafted argumentative essay outline and thesis statement.",
        createdAt: Date.now() - 1000 * 60 * 60 * 48
      },
      {
        id: generateId("sess"),
        date: getOffsetDateISO(-4),
        subject: "Science",
        minutes: 60,
        confidence: 3,
        notes: "Organic chemistry functional groups and reaction mechanisms.",
        createdAt: Date.now() - 1000 * 60 * 60 * 96
      },
      {
        id: generateId("sess"),
        date: getOffsetDateISO(-5),
        subject: "Mathematics",
        minutes: 60,
        confidence: 3,
        notes: "Linear algebra eigenvalues and matrix diagonalization.",
        createdAt: Date.now() - 1000 * 60 * 60 * 120
      },
      {
        id: generateId("sess"),
        date: getOffsetDateISO(-6),
        subject: "History",
        minutes: 40,
        confidence: 4,
        notes: "Summarized Industrial Revolution primary source documents.",
        createdAt: Date.now() - 1000 * 60 * 60 * 144
      }
    ];

    const sampleExams = [
      {
        id: generateId("exam"),
        subject: "Physics",
        title: "Electromagnetism Quiz",
        date: getOffsetDateISO(5)
      },
      {
        id: generateId("exam"),
        subject: "Mathematics",
        title: "Calculus II Midterm",
        date: getOffsetDateISO(12)
      }
    ];

    saveEntries(sampleEntries);
    safeWriteJSON(KEYS.EXAMS, sampleExams);
    localStorage.setItem(KEYS.INITIALIZED, "true");
    return { loaded: true };
  }

  function hasExistingData() {
    return getEntries().length > 0 || getExams().length > 0;
  }

  function loadSampleDataSafe() {
    if (hasExistingData()) {
      return {
        loaded: false,
        reason: "Sample data was not loaded because you already have saved data. Clear all data first to load samples."
      };
    }
    return loadSampleData();
  }

  function initFirstRun() {
    if (!localStorage.getItem(KEYS.INITIALIZED)) {
      localStorage.setItem(KEYS.INITIALIZED, "true");
    }
  }

  function clearAllData() {
    saveEntries([]);
    safeWriteJSON(KEYS.EXAMS, []);
    savePlan([]);
    safeWriteJSON(KEYS.DAILY_PLANS, []);
    safeWriteJSON(KEYS.REVISIONS, []);
    clearTimerState();
    saveFocusHistory([]);
    saveFocusPrefs({});
    saveDailyPreferences({
      ...DEFAULT_DAILY_PREFS,
      subjects: DEFAULT_DAILY_PREFS.subjects.map((s) => ({ ...s }))
    });
    updateSettings({ weeklyGoalHours: DEFAULT_SETTINGS.weeklyGoalHours });
    localStorage.setItem(KEYS.INITIALIZED, "true");
  }

  function isValidStrictISODate(isoStr) {
    if (typeof isoStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return false;
    const d = parseLocalDate(isoStr);
    return Boolean(d && toLocalISODate(d) === isoStr);
  }

  function validateImportPayload(rawData) {
    if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
      return { valid: false, error: "Backup file must contain a JSON object." };
    }

    if (!Array.isArray(rawData.entries)) {
      return { valid: false, error: "Backup file is missing a valid 'entries' array." };
    }

    const normalizedEntries = [];
    for (let i = 0; i < rawData.entries.length; i++) {
      const item = rawData.entries[i];
      const rowNum = i + 1;
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { valid: false, error: `Entry #${rowNum} is not a valid object.` };
      }
      if (!isValidStrictISODate(item.date)) {
        return { valid: false, error: `Entry #${rowNum} has an invalid date (expected YYYY-MM-DD).` };
      }
      if (typeof item.subject !== "string" || !item.subject.trim() || item.subject.trim().length > 60) {
        return { valid: false, error: `Entry #${rowNum} has an invalid or empty subject.` };
      }
      const mins = Number(item.minutes);
      if (!Number.isFinite(mins) || mins <= 0 || mins > 1440) {
        return { valid: false, error: `Entry #${rowNum} has invalid minutes (must be > 0 and <= 1440).` };
      }
      const conf = Number(item.confidence);
      if (!Number.isFinite(conf) || conf < 1 || conf > 5) {
        return { valid: false, error: `Entry #${rowNum} has invalid confidence (must be 1–5).` };
      }
      if (item.notes !== undefined && typeof item.notes !== "string") {
        return { valid: false, error: `Entry #${rowNum} has invalid notes field.` };
      }

      normalizedEntries.push({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : generateId("sess"),
        date: item.date,
        subject: item.subject.trim(),
        minutes: Math.round(mins),
        confidence: Math.round(conf),
        notes: (item.notes || "").trim().slice(0, 300),
        createdAt: typeof item.createdAt === "number" && Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
        ...(typeof item.focusSessionId === "string" ? { focusSessionId: item.focusSessionId } : {})
      });
    }

    const normalizedExams = [];
    if (rawData.exams !== undefined) {
      if (!Array.isArray(rawData.exams)) {
        return { valid: false, error: "'exams' must be an array when provided." };
      }
      for (let i = 0; i < rawData.exams.length; i++) {
        const ex = rawData.exams[i];
        const rowNum = i + 1;
        if (!ex || typeof ex !== "object" || Array.isArray(ex)) {
          return { valid: false, error: `Exam #${rowNum} is not a valid object.` };
        }
        if (typeof ex.subject !== "string" || !ex.subject.trim()) {
          return { valid: false, error: `Exam #${rowNum} is missing a valid subject.` };
        }
        if (typeof ex.title !== "string" || !ex.title.trim()) {
          return { valid: false, error: `Exam #${rowNum} is missing a valid title.` };
        }
        if (!isValidStrictISODate(ex.date)) {
          return { valid: false, error: `Exam #${rowNum} has an invalid date (expected YYYY-MM-DD).` };
        }
        normalizedExams.push({
          id: typeof ex.id === "string" && ex.id.trim() ? ex.id.trim() : generateId("exam"),
          subject: ex.subject.trim().slice(0, 50),
          title: ex.title.trim().slice(0, 60),
          date: ex.date
        });
      }
    }

    const currentSettings = getSettings();
    const normalizedSettings = { ...currentSettings };
    if (rawData.settings !== undefined) {
      if (!rawData.settings || typeof rawData.settings !== "object" || Array.isArray(rawData.settings)) {
        return { valid: false, error: "'settings' must be an object when provided." };
      }
      if (rawData.settings.weeklyGoalHours !== undefined) {
        const goal = Number(rawData.settings.weeklyGoalHours);
        if (!Number.isFinite(goal) || goal < 1 || goal > 168) {
          return { valid: false, error: "Settings 'weeklyGoalHours' must be between 1 and 168." };
        }
        normalizedSettings.weeklyGoalHours = goal;
      }
      if (rawData.settings.theme !== undefined) {
        if (rawData.settings.theme !== "light" && rawData.settings.theme !== "dark") {
          return { valid: false, error: "Settings 'theme' must be 'light' or 'dark'." };
        }
        normalizedSettings.theme = rawData.settings.theme;
      }
    }

    return {
      valid: true,
      normalized: {
        entries: normalizedEntries,
        exams: normalizedExams,
        settings: normalizedSettings,
        plan: Array.isArray(rawData.plan) ? rawData.plan : null,
        dailyPlans: Array.isArray(rawData.dailyPlans) ? rawData.dailyPlans : null,
        revisions: Array.isArray(rawData.revisions) ? rawData.revisions : null,
        dailyPrefs: rawData.dailyPrefs && typeof rawData.dailyPrefs === "object" && Array.isArray(rawData.dailyPrefs.subjects) ? rawData.dailyPrefs : null,
        focusHistory: Array.isArray(rawData.focusHistory) ? rawData.focusHistory.filter(r => r && typeof r.id === "string" && Number.isFinite(r.completedAt) && Number.isFinite(r.minutes) && r.minutes > 0) : null,
        focusPrefs: rawData.focusPrefs && typeof rawData.focusPrefs === "object" ? rawData.focusPrefs : null
      }
    };
  }

  function importAllData(normalized) {
    saveEntries(normalized.entries);
    safeWriteJSON(KEYS.EXAMS, normalized.exams);
    safeWriteJSON(KEYS.SETTINGS, normalized.settings);
    if (normalized.plan) savePlan(normalized.plan);
    if (normalized.dailyPlans) safeWriteJSON(KEYS.DAILY_PLANS, normalized.dailyPlans);
    if (normalized.revisions) safeWriteJSON(KEYS.REVISIONS, normalized.revisions);
    if (normalized.dailyPrefs) saveDailyPreferences(normalized.dailyPrefs);
    saveFocusHistory(normalized.focusHistory || []);
    saveFocusPrefs(normalized.focusPrefs || {});
    clearTimerState();
    localStorage.setItem(KEYS.INITIALIZED, "true");
  }

  function exportAllData() {
    return {
      exportedAt: new Date().toISOString(),
      settings: getSettings(),
      entries: getEntries(),
      exams: getExams(),
      plan: getPlan(),
      dailyPlans: getDailyPlans(),
      revisions: getRevisions(),
      dailyPrefs: getDailyPreferences(),
      focusHistory: getFocusHistory(),
      focusPrefs: getFocusPrefs()
    };
  }

  return {
    toLocalISODate,
    getOffsetDateISO,
    parseLocalDate,
    daysBetween,
    getEntries,
    addEntry,
    updateEntry,
    deleteEntry,
    getSettings,
    updateSettings,
    getExams,
    addExam,
    deleteExam,
    getPlan,
    savePlan,
    addPlanItem,
    updatePlanItem,
    deletePlanItem,
    getDailyPreferences,
    saveDailyPreferences,
    getDailyPlans,
    getDailyPlanById,
    saveDailyPlan,
    deleteDailyPlan,
    getRevisions,
    addRevision,
    toggleRevisionComplete,
    deleteRevision,
    getTimerState,
    saveTimerState,
    clearTimerState,
    getFocusHistory,
    saveFocusHistory,
    getFocusPrefs,
    saveFocusPrefs,
    hasExistingData,
    loadSampleData: loadSampleDataSafe,
    initFirstRun,
    clearAllData,
    validateImportPayload,
    importAllData,
    exportAllData
  };
})();
