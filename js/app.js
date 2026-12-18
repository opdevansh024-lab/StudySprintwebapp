/**
 * app.js
 * Main controller for StudySprint – Smart Study Planner.
 * Coordinates navigation, form validation, CRUD modals, filters,
 * dashboard/analytics rendering, focus timer, exam countdown, and theme.
 */

document.addEventListener("DOMContentLoaded", () => {
  Storage.initFirstRun();

  const SECTION_META = {
    dashboard: {
      title: "Dashboard",
      subtitle: "Your 7-day study overview and smart reminders"
    },
    add: {
      title: "Add Study Session",
      subtitle: "Log a new study block with duration and confidence"
    },
    history: {
      title: "Study History",
      subtitle: "Search, filter, edit, or delete your recorded sessions"
    },
    analytics: {
      title: "Analytics",
      subtitle: "Trends, subject confidence, and revision priorities"
    },
    goals: {
      title: "Goals & Exams",
      subtitle: "Manage your weekly study target and upcoming exams"
    },
    plan: {
      title: "Study Plan",
      subtitle: "Locally calculated 7-day study schedule with quick timer & logging"
    },
    daily: {
      title: "Smart Daily Planner",
      subtitle: "Build an intelligent daily timetable within your available study time"
    },
    timer: {
      title: "Focus Timer",
      subtitle: "Run timed study sprints and log elapsed minutes"
    },
    settings: {
      title: "Settings",
      subtitle: "Theme preferences, sample data, and JSON backup"
    }
  };

  let activeSection = "dashboard";
  let pendingConfirmAction = null;
  let activePlanTimerId = null;

  /* -------------------- Utilities -------------------- */

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  function getConfidenceBadge(level) {
    const num = Number(level);
    if (num <= 2) return `<span class="badge badge-low">${num}/5 Low</span>`;
    if (num === 3) return `<span class="badge badge-mid">${num}/5 Good</span>`;
    return `<span class="badge badge-high">${num}/5 Strong</span>`;
  }

  /* -------------------- Theme Management -------------------- */

  function applyTheme(theme) {
    const normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    const icon = document.getElementById("theme-icon");
    const label = document.getElementById("theme-label");
    if (icon && label) {
      icon.textContent = normalized === "dark" ? "☀️" : "🌙";
      label.textContent = normalized === "dark" ? "Light Mode" : "Dark Mode";
    }
  }

  function toggleTheme() {
    const current = Storage.getSettings().theme;
    const next = current === "dark" ? "light" : "dark";
    Storage.updateSettings({ theme: next });
    applyTheme(next);
    refreshAllViews();
  }

  /* -------------------- Navigation & Sidebar -------------------- */

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");

  function closeMobileSidebar() {
    sidebar.classList.remove("open");
    backdrop.classList.remove("open");
  }

  function openMobileSidebar() {
    sidebar.classList.add("open");
    backdrop.classList.add("open");
  }

  function navigateTo(sectionKey) {
    if (!SECTION_META[sectionKey]) return;
    FocusScene.setVisible(sectionKey === "timer");
    if (sectionKey === "timer") FocusTimer.refreshInsights();
    if (sectionKey === "timer") FocusMotion.play();
    if (sectionKey !== "timer" && document.body.classList.contains("ambient-focus")) {
      FocusTimer.setAmbient(false);
    }
    activeSection = sectionKey;

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === sectionKey);
    });

    document.querySelectorAll(".app-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `section-${sectionKey}`);
    });

    document.getElementById("page-title").textContent = SECTION_META[sectionKey].title;
    document.getElementById("page-subtitle").textContent = SECTION_META[sectionKey].subtitle;

    closeMobileSidebar();
    refreshAllViews();
  }

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.dataset.section));
  });

  document.addEventListener("click", (e) => {
    const navTarget = e.target.closest("[data-navigate]");
    if (navTarget) {
      navigateTo(navTarget.dataset.navigate);
    }
  });

  document.getElementById("open-sidebar-btn").addEventListener("click", openMobileSidebar);
  document.getElementById("close-sidebar-btn").addEventListener("click", closeMobileSidebar);
  backdrop.addEventListener("click", closeMobileSidebar);

  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
  document.getElementById("settings-theme-btn").addEventListener("click", toggleTheme);

  /* -------------------- F1: Add Study Session -------------------- */

  const addForm = document.getElementById("add-session-form");
  const entryDateInput = document.getElementById("entry-date");
  const entrySubjectInput = document.getElementById("entry-subject");
  const entryMinutesInput = document.getElementById("entry-minutes");
  const entryConfidenceInput = document.getElementById("entry-confidence");
  const entryNotesInput = document.getElementById("entry-notes");

  function setDefaultAddDate() {
    entryDateInput.value = Storage.toLocalISODate();
  }
  setDefaultAddDate();

  document.querySelectorAll("#add-confidence-selector .conf-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#add-confidence-selector .conf-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      entryConfidenceInput.value = btn.dataset.value;
    });
  });

  function clearAddErrors() {
    ["error-date", "error-subject", "error-minutes", "error-confidence"].forEach((id) => {
      document.getElementById(id).textContent = "";
    });
  }

  function validateSessionInputs({ date, subject, minutes, confidence }, errorPrefix = "error") {
    let valid = true;
    const setErr = (field, msg) => {
      const el = document.getElementById(`${errorPrefix}-${field}`);
      if (el) el.textContent = msg;
      valid = false;
    };

    if (!date || !Storage.parseLocalDate(date)) {
      setErr("date", "Please enter a valid study date.");
    }
    if (!subject || !subject.trim()) {
      setErr("subject", "Subject is required.");
    }
    const minsNum = Number(minutes);
    if (!minutes || Number.isNaN(minsNum) || minsNum <= 0 || !Number.isFinite(minsNum)) {
      setErr("minutes", "Minutes studied must be greater than 0.");
    } else if (minsNum > 1440) {
      setErr("minutes", "Minutes cannot exceed 1440 (24 hours) in one session.");
    }
    const confNum = Number(confidence);
    if (Number.isNaN(confNum) || confNum < 1 || confNum > 5) {
      setErr("confidence", "Confidence must be between 1 and 5.");
    }

    return valid;
  }

  addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    clearAddErrors();

    const payload = {
      date: entryDateInput.value,
      subject: entrySubjectInput.value,
      minutes: entryMinutesInput.value,
      confidence: entryConfidenceInput.value,
      notes: entryNotesInput.value
    };

    if (!validateSessionInputs(payload, "error")) return;

    Storage.addEntry(payload);
    addForm.reset();
    setDefaultAddDate();
    entryConfidenceInput.value = "3";
    document.querySelectorAll("#add-confidence-selector .conf-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.value === "3");
    });

    showToast("Study session saved!");
    refreshAllViews();
    navigateTo("dashboard");
  });

  document.getElementById("reset-add-form-btn").addEventListener("click", () => {
    clearAddErrors();
    setTimeout(() => {
      setDefaultAddDate();
      entryConfidenceInput.value = "3";
      document.querySelectorAll("#add-confidence-selector .conf-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.value === "3");
      });
    }, 0);
  });

  /* -------------------- F2, F3, F4: Study History, Filters, Edit & Delete -------------------- */

  const filterSearch = document.getElementById("filter-search");
  const filterSubject = document.getElementById("filter-subject");
  const filterExactDate = document.getElementById("filter-exact-date");
  const filterStartDate = document.getElementById("filter-start-date");
  const filterEndDate = document.getElementById("filter-end-date");
  const clearFiltersBtn = document.getElementById("clear-filters-btn");

  [filterSearch, filterSubject, filterExactDate, filterStartDate, filterEndDate].forEach((el) => {
    el.addEventListener("input", renderHistory);
    el.addEventListener("change", renderHistory);
  });

  clearFiltersBtn.addEventListener("click", () => {
    filterSearch.value = "";
    filterSubject.value = "";
    filterExactDate.value = "";
    filterStartDate.value = "";
    filterEndDate.value = "";
    renderHistory();
  });

  function populateSubjectFilterOptions(entries) {
    const currentVal = filterSubject.value;
    const subjects = Array.from(new Set(entries.map((e) => e.subject))).sort((a, b) => a.localeCompare(b));
    filterSubject.innerHTML = `<option value="">All Subjects</option>` +
      subjects.map((s) => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join("");
    if (subjects.includes(currentVal)) {
      filterSubject.value = currentVal;
    }
  }

  function renderHistory() {
    const allEntries = Storage.getEntries();
    populateSubjectFilterOptions(allEntries);

    const filtered = Analytics.filterEntries(allEntries, {
      search: filterSearch.value,
      subject: filterSubject.value,
      exactDate: filterExactDate.value,
      startDate: filterStartDate.value,
      endDate: filterEndDate.value
    });

    const tbody = document.getElementById("history-tbody");
    const tableWrapper = document.getElementById("history-table-wrapper");
    const emptyState = document.getElementById("history-empty-state");
    const emptyMsg = document.getElementById("history-empty-message");
    const sampleBtn = document.getElementById("history-sample-btn");
    const countLabel = document.getElementById("history-count-label");

    countLabel.textContent = `Showing ${filtered.length} of ${allEntries.length} session${allEntries.length === 1 ? "" : "s"} (newest first)`;

    if (filtered.length === 0) {
      tbody.innerHTML = "";
      tableWrapper.classList.add("hidden");
      emptyState.classList.remove("hidden");
      emptyMsg.textContent = allEntries.length === 0
        ? "No study sessions recorded yet. Add your first session or load sample data."
        : "No study sessions match your current search or filter criteria.";
      sampleBtn.classList.toggle("hidden", allEntries.length > 0);
      return;
    }

    tableWrapper.classList.remove("hidden");
    emptyState.classList.add("hidden");

    tbody.innerHTML = filtered
      .map(
        (entry) => `
        <tr>
          <td>${escapeHTML(entry.date)}</td>
          <td><strong>${escapeHTML(entry.subject)}</strong></td>
          <td>${Analytics.formatMinutes(entry.minutes)} <span class="subject-meta">(${entry.minutes}m)</span></td>
          <td>${getConfidenceBadge(entry.confidence)}</td>
          <td><div class="table-notes" title="${escapeHTML(entry.notes || "")}">${escapeHTML(entry.notes || "—")}</div></td>
          <td class="text-right">
            <div class="row-actions">
              <button type="button" class="btn btn-secondary btn-sm js-edit-entry" data-id="${escapeHTML(entry.id)}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm js-delete-entry" data-id="${escapeHTML(entry.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `
      )
      .join("");
  }

  // Edit Modal (F3)
  const editModal = document.getElementById("edit-modal");
  const editForm = document.getElementById("edit-session-form");

  function openEditModal(id) {
    const entry = Storage.getEntries().find((e) => e.id === id);
    if (!entry) return;

    document.getElementById("edit-id").value = entry.id;
    document.getElementById("edit-date").value = entry.date;
    document.getElementById("edit-subject").value = entry.subject;
    document.getElementById("edit-minutes").value = entry.minutes;
    document.getElementById("edit-confidence").value = String(entry.confidence);
    document.getElementById("edit-notes").value = entry.notes || "";

    ["error-edit-date", "error-edit-subject", "error-edit-minutes"].forEach((errId) => {
      document.getElementById(errId).textContent = "";
    });

    editModal.classList.remove("hidden");
  }

  function closeEditModal() {
    editModal.classList.add("hidden");
  }

  document.getElementById("close-edit-modal").addEventListener("click", closeEditModal);
  document.getElementById("cancel-edit-btn").addEventListener("click", closeEditModal);

  editForm.addEventListener("submit", (e) => {
    e.preventDefault();
    ["error-edit-date", "error-edit-subject", "error-edit-minutes"].forEach((errId) => {
      document.getElementById(errId).textContent = "";
    });

    const id = document.getElementById("edit-id").value;
    const payload = {
      date: document.getElementById("edit-date").value,
      subject: document.getElementById("edit-subject").value,
      minutes: document.getElementById("edit-minutes").value,
      confidence: document.getElementById("edit-confidence").value,
      notes: document.getElementById("edit-notes").value
    };

    if (!validateSessionInputs(payload, "error-edit")) return;

    Storage.updateEntry(id, payload);
    closeEditModal();
    showToast("Study session updated!");
    refreshAllViews();
  });

  // Confirm Modal (F3 Delete & Clear Data)
  const confirmModal = document.getElementById("confirm-modal");
  const confirmTitle = document.getElementById("confirm-modal-title");
  const confirmMessage = document.getElementById("confirm-modal-message");
  const confirmOkBtn = document.getElementById("confirm-ok-btn");

  function openConfirmModal({ title, message, okText = "Delete", onConfirm }) {
    confirmTitle.textContent = title;
    confirmMessage.textContent = message;
    confirmOkBtn.textContent = okText;
    pendingConfirmAction = onConfirm;
    confirmModal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    confirmModal.classList.add("hidden");
    pendingConfirmAction = null;
  }

  document.getElementById("confirm-cancel-btn").addEventListener("click", closeConfirmModal);
  confirmOkBtn.addEventListener("click", () => {
    if (typeof pendingConfirmAction === "function") {
      pendingConfirmAction();
    }
    closeConfirmModal();
  });

  document.getElementById("history-tbody").addEventListener("click", (e) => {
    const editBtn = e.target.closest(".js-edit-entry");
    if (editBtn) {
      openEditModal(editBtn.dataset.id);
      return;
    }

    const delBtn = e.target.closest(".js-delete-entry");
    if (delBtn) {
      const id = delBtn.dataset.id;
      openConfirmModal({
        title: "Delete Study Session",
        message: "Are you sure you want to delete this study session? This action cannot be undone.",
        okText: "Delete",
        onConfirm: () => {
          Storage.deleteEntry(id);
          showToast("Study session deleted.");
          refreshAllViews();
        }
      });
    }
  });

  /* -------------------- F5 & F6: Dashboard, Weekly Goal & Smart Alerts -------------------- */

  function renderDashboard() {
    const allEntries = Storage.getEntries();
    const settings = Storage.getSettings();
    const exams = Storage.getExams();

    const last7Entries = Analytics.getLast7DaysEntries(allEntries);
    const total7Minutes = last7Entries.reduce((sum, e) => sum + e.minutes, 0);
    const total7Hours = Analytics.minutesToHours(total7Minutes);
    const goalHours = Number(settings.weeklyGoalHours) || 15;
    const goalPercent = Math.min(100, Math.round(((total7Minutes / 60) / goalHours) * 100));

    // KPI 1: Total Hours
    document.getElementById("kpi-total-hours").textContent = `${total7Hours.toFixed(1)} hrs`;
    document.getElementById("kpi-total-minutes").textContent =
      `${total7Minutes} minutes across ${last7Entries.length} session${last7Entries.length === 1 ? "" : "s"}`;

    // KPI 2: Weekly Goal
    document.getElementById("kpi-goal-percent").textContent = `${goalPercent}%`;
    const goalBar = document.getElementById("kpi-goal-bar");
    goalBar.style.width = `${goalPercent}%`;
    goalBar.classList.toggle("complete", goalPercent >= 100);
    document.getElementById("kpi-goal-text").textContent = `${total7Hours.toFixed(1)} / ${goalHours.toFixed(1)} hrs target`;

    // KPI 3: Weakest Subject
    const weakest = Analytics.getWeakestSubject(allEntries);
    if (weakest) {
      document.getElementById("kpi-weakest-subject").textContent = weakest.subject;
      document.getElementById("kpi-weakest-confidence").textContent =
        `Avg confidence: ${weakest.avgConfidence}/5 (lowest recorded: ${weakest.minConfidence}/5)`;
    } else {
      document.getElementById("kpi-weakest-subject").textContent = "—";
      document.getElementById("kpi-weakest-confidence").textContent = "Log sessions to identify";
    }

    // KPI 4 & Sidebar Streak
    const streak = Analytics.getStudyStreak(allEntries);
    document.getElementById("kpi-streak").textContent = `${streak.current} day${streak.current === 1 ? "" : "s"}`;
    document.getElementById("kpi-streak-best").textContent = `Longest: ${streak.longest} day${streak.longest === 1 ? "" : "s"}`;
    document.getElementById("sidebar-streak").textContent = `${streak.current} day streak`;

    // Smart Alerts (F6)
    const alerts = Analytics.generateSmartAlerts(allEntries, goalHours);
    document.getElementById("smart-alerts-list").innerHTML = alerts
      .map(
        (a) => `
        <div class="alert-item ${a.type}">
          <span class="alert-icon" aria-hidden="true">${a.icon}</span>
          <div>
            <div class="alert-title">${escapeHTML(a.title)}</div>
            <div class="alert-desc">${escapeHTML(a.description)}</div>
          </div>
        </div>
      `
      )
      .join("");

    // Subject Chart & Breakdown (Last 7 Days)
    const subject7Breakdown = Analytics.getSubjectBreakdown(last7Entries);
    const chartBox = document.getElementById("dashboard-chart-container");
    const chartEmpty = document.getElementById("dashboard-chart-empty");

    if (subject7Breakdown.length === 0) {
      chartBox.classList.add("hidden");
      chartEmpty.classList.remove("hidden");
    } else {
      chartBox.classList.remove("hidden");
      chartEmpty.classList.add("hidden");
      Charts.renderDashboardSubjectChart(subject7Breakdown);
    }

    const subjectListEl = document.getElementById("dashboard-subject-list");
    if (subject7Breakdown.length === 0) {
      subjectListEl.innerHTML = `<div class="empty-state"><p>No subject activity in the last 7 days.</p></div>`;
    } else {
      subjectListEl.innerHTML = subject7Breakdown
        .map(
          (s) => `
          <div class="subject-row">
            <div>
              <div class="subject-name">${escapeHTML(s.subject)}</div>
              <div class="subject-meta">${s.sessions} session${s.sessions === 1 ? "" : "s"} · Avg confidence ${s.avgConfidence}/5</div>
            </div>
            <div class="subject-stats">
              <div class="subject-hours">${Analytics.formatMinutes(s.totalMinutes)}</div>
              <div class="subject-meta">${Analytics.minutesToHours(s.totalMinutes)} hrs</div>
            </div>
          </div>
        `
        )
        .join("");
    }

    // Local Rule-Based Study Coach
    const tips = Analytics.generateLocalCoachRecommendations(allEntries, goalHours, exams);
    document.getElementById("coach-recommendations").innerHTML = tips
      .map(
        (t) => `
        <div class="alert-item info">
          <span class="alert-icon" aria-hidden="true">💡</span>
          <div>
            <div class="alert-title">${escapeHTML(t.title)}</div>
            <div class="alert-desc">${escapeHTML(t.detail)}</div>
          </div>
        </div>
      `
      )
      .join("");

    // Upcoming Exams Preview
    renderExamsList("dashboard-exams-list", exams, false);

    // Recent Activity (top 5 newest)
    const recentEl = document.getElementById("dashboard-recent-list");
    const recentEntries = allEntries.slice(0, 5);
    if (!recentEntries.length) {
      recentEl.innerHTML = `<div class="empty-state" style="padding: 20px;"><p>No recent study activity yet.</p></div>`;
    } else {
      recentEl.innerHTML = recentEntries
        .map(
          (e) => `
          <div class="subject-row">
            <div>
              <div class="subject-name">${escapeHTML(e.subject)} ${getConfidenceBadge(e.confidence)}</div>
              <div class="subject-meta">${escapeHTML(e.date)}${e.notes ? ` · ${escapeHTML(e.notes)}` : ""}</div>
            </div>
            <div class="subject-stats">
              <div class="subject-hours">${Analytics.formatMinutes(e.minutes)}</div>
              <div class="subject-meta">${e.minutes}m</div>
            </div>
          </div>
        `
        )
        .join("");
    }
  }

  /* -------------------- Analytics Section -------------------- */

  let analyticsTrendDays = 7;

  document.querySelectorAll(".js-trend-range").forEach((btn) => {
    btn.addEventListener("click", () => {
      analyticsTrendDays = Number(btn.dataset.days) || 7;
      document.querySelectorAll(".js-trend-range").forEach((b) => {
        const isActive = Number(b.dataset.days) === analyticsTrendDays;
        b.classList.toggle("active", isActive);
        b.classList.toggle("btn-secondary", isActive);
        b.classList.toggle("btn-ghost", !isActive);
      });
      renderAnalytics();
    });
  });

  const revisionForm = document.getElementById("revision-form");
  document.getElementById("revision-date").value = Storage.getOffsetDateISO(2);

  revisionForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const subject = document.getElementById("revision-subject").value.trim();
    const topic = document.getElementById("revision-topic").value.trim();
    const dueDate = document.getElementById("revision-date").value;

    if (!subject || !dueDate || !Storage.parseLocalDate(dueDate)) {
      showToast("Please enter a subject and valid revision due date.");
      return;
    }

    Storage.addRevision({ subject, topic, dueDate });
    revisionForm.reset();
    document.getElementById("revision-date").value = Storage.getOffsetDateISO(2);
    showToast("Revision reminder scheduled!");
    renderAnalytics();
  });

  document.getElementById("revision-scheduled-list").addEventListener("click", (e) => {
    const toggleBtn = e.target.closest(".js-toggle-revision");
    if (toggleBtn) {
      Storage.toggleRevisionComplete(toggleBtn.dataset.id);
      renderAnalytics();
      return;
    }
    const delBtn = e.target.closest(".js-delete-revision");
    if (delBtn) {
      Storage.deleteRevision(delBtn.dataset.id);
      showToast("Revision reminder removed.");
      renderAnalytics();
    }
  });

  function renderAnalytics() {
    const allEntries = Storage.getEntries();
    const totalMins = allEntries.reduce((sum, e) => sum + e.minutes, 0);
    const avgSession = allEntries.length ? Math.round(totalMins / allEntries.length) : 0;
    const avgConf = allEntries.length
      ? (allEntries.reduce((sum, e) => sum + e.confidence, 0) / allEntries.length).toFixed(1)
      : "—";
    const allSubjects = Analytics.getSubjectBreakdown(allEntries);
    const consistency = Analytics.getStudyConsistency(allEntries, 30);

    document.getElementById("analytics-total-hours").textContent = `${Analytics.minutesToHours(totalMins).toFixed(1)} hrs`;
    document.getElementById("analytics-total-sessions").textContent = `${allEntries.length} total session${allEntries.length === 1 ? "" : "s"}`;
    document.getElementById("analytics-avg-session").textContent = `${avgSession} min`;
    document.getElementById("analytics-avg-confidence").textContent = avgConf === "—" ? "—" : `${avgConf} / 5`;
    document.getElementById("analytics-subject-count").textContent = String(allSubjects.length);
    document.getElementById("analytics-consistency-meta").textContent =
      `30d consistency: ${consistency.activeDays}/${consistency.totalDays} days (${consistency.percent}%)`;

    document.getElementById("analytics-trend-title").textContent =
      analyticsTrendDays === 30 ? "Daily Study Trend (Last 30 Days)" : "Daily Study Trend (Last 7 Days)";

    const dailyTrend = Analytics.getDailyTrend(allEntries, analyticsTrendDays);
    Charts.renderAnalyticsCharts(dailyTrend, allSubjects);

    // Persistent Scheduled Revisions
    const todayISO = Storage.toLocalISODate();
    const scheduledRevs = Storage.getRevisions();
    const scheduledEl = document.getElementById("revision-scheduled-list");
    if (!scheduledRevs.length) {
      scheduledEl.innerHTML = "";
    } else {
      scheduledEl.innerHTML = scheduledRevs
        .map((r) => {
          const diff = Storage.daysBetween(todayISO, r.dueDate);
          let statusClass = "";
          let statusBadge = `<span class="badge badge-neutral">Due ${escapeHTML(r.dueDate)}</span>`;
          if (r.completed) {
            statusClass = "completed";
            statusBadge = `<span class="badge badge-high">Completed</span>`;
          } else if (diff < 0) {
            statusClass = "overdue";
            statusBadge = `<span class="badge badge-low">Overdue (${Math.abs(diff)}d)</span>`;
          } else if (diff === 0) {
            statusClass = "due-today";
            statusBadge = `<span class="badge badge-mid">Due Today</span>`;
          }
          return `
            <div class="revision-item ${statusClass}">
              <div>
                <div class="subject-name">${escapeHTML(r.subject)}${r.topic ? ` — ${escapeHTML(r.topic)}` : ""} ${statusBadge}</div>
                <div class="subject-meta">Target date: ${escapeHTML(r.dueDate)}</div>
              </div>
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-sm js-toggle-revision" data-id="${escapeHTML(r.id)}">${r.completed ? "Reopen" : "Complete"}</button>
                <button type="button" class="btn btn-ghost btn-sm js-delete-revision" data-id="${escapeHTML(r.id)}" aria-label="Delete revision">✕</button>
              </div>
            </div>
          `;
        })
        .join("");
    }

    const reminders = Analytics.getRevisionReminders(allEntries);
    const revEl = document.getElementById("revision-reminders-list");
    if (reminders.length === 0) {
      revEl.innerHTML = `
        <div class="alert-item success">
          <span class="alert-icon" aria-hidden="true">✅</span>
          <div>
            <div class="alert-title">No urgent revision backlog</div>
            <div class="alert-desc">All subjects have healthy confidence ratings and recent practice.</div>
          </div>
        </div>
      `;
    } else {
      revEl.innerHTML = reminders
        .map(
          (r) => `
          <div class="alert-item ${r.severity}">
            <span class="alert-icon" aria-hidden="true">📌</span>
            <div>
              <div class="alert-title">${escapeHTML(r.subject)}</div>
              <div class="alert-desc">${escapeHTML(r.reasonText)}</div>
            </div>
          </div>
        `
        )
        .join("");
    }
  }

  /* -------------------- Goals & Exam Countdown -------------------- */

  const weeklyGoalForm = document.getElementById("weekly-goal-form");
  const weeklyGoalInput = document.getElementById("weekly-goal-input");

  weeklyGoalForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const errEl = document.getElementById("error-goal");
    errEl.textContent = "";

    const val = Number(weeklyGoalInput.value);
    if (!val || Number.isNaN(val) || val < 1 || val > 168) {
      errEl.textContent = "Please enter a weekly goal between 1 and 168 hours.";
      return;
    }

    Storage.updateSettings({ weeklyGoalHours: val });
    showToast("Weekly study goal updated!");
    refreshAllViews();
  });

  const examForm = document.getElementById("exam-form");
  document.getElementById("exam-date").value = Storage.getOffsetDateISO(7);

  examForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const subject = document.getElementById("exam-subject").value.trim();
    const title = document.getElementById("exam-title").value.trim();
    const date = document.getElementById("exam-date").value;

    if (!subject || !title || !date || !Storage.parseLocalDate(date)) {
      showToast("Please complete all exam fields.");
      return;
    }

    Storage.addExam({ subject, title, date });
    examForm.reset();
    document.getElementById("exam-date").value = Storage.getOffsetDateISO(7);
    showToast("Exam added to countdown.");
    refreshAllViews();
  });

  function renderExamsList(containerId, exams, allowDelete) {
    const container = document.getElementById(containerId);
    const todayISO = Storage.toLocalISODate();

    if (!exams.length) {
      container.innerHTML = `<div class="empty-state" style="padding: 20px;"><p>No exams scheduled yet.</p></div>`;
      return;
    }

    container.innerHTML = exams
      .map((ex) => {
        const diff = Storage.daysBetween(todayISO, ex.date);
        const countdownText =
          diff < 0 ? "Completed" : diff === 0 ? "Today!" : `${diff} day${diff === 1 ? "" : "s"} left`;
        const urgentClass = diff >= 0 && diff <= 3 ? "urgent" : "";

        return `
          <div class="exam-item">
            <div>
              <div class="subject-name">${escapeHTML(ex.subject)} — ${escapeHTML(ex.title)}</div>
              <div class="subject-meta">Date: ${escapeHTML(ex.date)}</div>
            </div>
            <div class="row-actions">
              <span class="exam-countdown ${urgentClass}">${countdownText}</span>
              ${
                allowDelete
                  ? `<button type="button" class="btn btn-ghost btn-sm js-delete-exam" data-id="${escapeHTML(ex.id)}" aria-label="Delete exam">✕</button>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");
  }

  document.getElementById("goals-exams-list").addEventListener("click", (e) => {
    const delBtn = e.target.closest(".js-delete-exam");
    if (!delBtn) return;
    Storage.deleteExam(delBtn.dataset.id);
    showToast("Exam removed.");
    refreshAllViews();
  });

  function renderGoals() {
    const settings = Storage.getSettings();
    const allEntries = Storage.getEntries();
    const exams = Storage.getExams();

    const goalHours = Number(settings.weeklyGoalHours) || 15;
    if (document.activeElement !== weeklyGoalInput) {
      weeklyGoalInput.value = goalHours;
    }

    const last7 = Analytics.getLast7DaysEntries(allEntries);
    const total7Hours = Analytics.minutesToHours(last7.reduce((sum, e) => sum + e.minutes, 0));
    const pct = Math.min(100, Math.round((total7Hours / goalHours) * 100));
    const remaining = Math.max(0, goalHours - total7Hours);

    document.getElementById("goals-progress-label").textContent = `${total7Hours.toFixed(1)} / ${goalHours.toFixed(1)} hrs (${pct}%)`;
    const bar = document.getElementById("goals-progress-bar");
    bar.style.width = `${pct}%`;
    bar.classList.toggle("complete", pct >= 100);
    document.getElementById("goals-remaining-text").textContent =
      remaining > 0
        ? `You need ${remaining.toFixed(1)} more hours to reach your weekly goal.`
        : "Congratulations! You've reached your weekly study goal.";

    renderExamsList("goals-exams-list", exams, true);
  }

  /* -------------------- 7-Day Study Plan & Quick Start / Quick Log -------------------- */

  const planItemModal = document.getElementById("plan-item-modal");
  const planItemForm = document.getElementById("plan-item-form");
  const quickLogModal = document.getElementById("quick-log-modal");
  const quickLogForm = document.getElementById("quick-log-form");

  function formatPlanDateLabel(isoDate) {
    const todayISO = Storage.toLocalISODate();
    const diff = Storage.daysBetween(todayISO, isoDate);
    const parsed = Storage.parseLocalDate(isoDate);
    const shortDate = parsed
      ? parsed.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
      : isoDate;
    if (diff === 0) return `Today · ${shortDate}`;
    if (diff === 1) return `Tomorrow · ${shortDate}`;
    return shortDate;
  }

  function handleGeneratePlan() {
    const allEntries = Storage.getEntries();
    const exams = Storage.getExams();
    const settings = Storage.getSettings();

    if (!allEntries.length && !exams.length) {
      showToast("Add a study session or exam first, or create a plan manually.");
      return;
    }

    const runGeneration = () => {
      const generated = Analytics.generate7DayStudyPlan(allEntries, exams, settings.weeklyGoalHours);
      Storage.savePlan(generated);
      showToast(`Generated ${generated.length}-session 7-day study plan!`);
      refreshAllViews();
    };

    const existingPlan = Storage.getPlan();
    if (existingPlan.length > 0) {
      openConfirmModal({
        title: "Replace Current Study Plan",
        message: "Generating a new 7-day plan will replace your existing planned sessions. Continue?",
        okText: "Generate New Plan",
        onConfirm: runGeneration
      });
    } else {
      runGeneration();
    }
  }

  function openPlanItemModal(existingItem = null) {
    ["error-plan-date", "error-plan-subject", "error-plan-minutes"].forEach((id) => {
      document.getElementById(id).textContent = "";
    });

    if (existingItem) {
      document.getElementById("plan-modal-title").textContent = "Edit Planned Session";
      document.getElementById("plan-edit-id").value = existingItem.id;
      document.getElementById("plan-date").value = existingItem.date;
      document.getElementById("plan-subject").value = existingItem.subject;
      document.getElementById("plan-minutes").value = existingItem.minutes;
      document.getElementById("plan-reason").value = existingItem.reason || "";
    } else {
      document.getElementById("plan-modal-title").textContent = "Add Planned Session";
      document.getElementById("plan-edit-id").value = "";
      document.getElementById("plan-date").value = Storage.toLocalISODate();
      document.getElementById("plan-subject").value = "";
      document.getElementById("plan-minutes").value = "45";
      document.getElementById("plan-reason").value = "";
    }

    planItemModal.classList.remove("hidden");
  }

  function closePlanItemModal() {
    planItemModal.classList.add("hidden");
  }

  function openQuickLogModal(planItem) {
    ["error-quick-date", "error-quick-subject", "error-quick-minutes"].forEach((id) => {
      document.getElementById(id).textContent = "";
    });
    document.getElementById("quick-log-plan-id").value = planItem.id;
    document.getElementById("quick-log-date").value = planItem.date || Storage.toLocalISODate();
    document.getElementById("quick-log-subject").value = planItem.subject;
    document.getElementById("quick-log-minutes").value = planItem.minutes;
    document.getElementById("quick-log-confidence").value = "3";
    document.getElementById("quick-log-notes").value = planItem.reason ? `Planned focus: ${planItem.reason}` : "";
    quickLogModal.classList.remove("hidden");
  }

  function closeQuickLogModal() {
    quickLogModal.classList.add("hidden");
  }

  function startTimerFromPlan(planItem) {
    FocusTimer.fromPlan(planItem);
    navigateTo("timer");
    showToast(`Timer prefilled for ${planItem.subject} (${planItem.minutes}m).`);
  }

  document.getElementById("generate-plan-btn").addEventListener("click", handleGeneratePlan);
  document.getElementById("add-plan-item-btn").addEventListener("click", () => openPlanItemModal(null));
  document.querySelectorAll(".js-add-plan-trigger").forEach((btn) => {
    btn.addEventListener("click", () => openPlanItemModal(null));
  });
  document.querySelectorAll(".js-generate-plan-trigger").forEach((btn) => {
    btn.addEventListener("click", handleGeneratePlan);
  });

  document.getElementById("close-plan-modal").addEventListener("click", closePlanItemModal);
  document.getElementById("cancel-plan-btn").addEventListener("click", closePlanItemModal);
  document.getElementById("close-quick-log-modal").addEventListener("click", closeQuickLogModal);
  document.getElementById("cancel-quick-log-btn").addEventListener("click", closeQuickLogModal);

  planItemForm.addEventListener("submit", (e) => {
    e.preventDefault();
    ["error-plan-date", "error-plan-subject", "error-plan-minutes"].forEach((id) => {
      document.getElementById(id).textContent = "";
    });

    const id = document.getElementById("plan-edit-id").value;
    const date = document.getElementById("plan-date").value;
    const subject = document.getElementById("plan-subject").value;
    const minutes = document.getElementById("plan-minutes").value;
    const reason = document.getElementById("plan-reason").value;

    let valid = true;
    if (!date || !Storage.parseLocalDate(date)) {
      document.getElementById("error-plan-date").textContent = "Please choose a valid date.";
      valid = false;
    }
    if (!subject || !subject.trim()) {
      document.getElementById("error-plan-subject").textContent = "Subject is required.";
      valid = false;
    }
    const minsNum = Number(minutes);
    if (!minutes || Number.isNaN(minsNum) || minsNum <= 0 || minsNum > 480) {
      document.getElementById("error-plan-minutes").textContent = "Duration must be between 1 and 480 minutes.";
      valid = false;
    }
    if (!valid) return;

    if (id) {
      Storage.updatePlanItem(id, { date, subject, minutes: minsNum, reason });
      showToast("Planned session updated!");
    } else {
      Storage.addPlanItem({
        date,
        subject,
        minutes: minsNum,
        reason: reason.trim() || "Manually scheduled study session",
        source: "manual"
      });
      showToast("Planned session added!");
    }

    closePlanItemModal();
    refreshAllViews();
  });

  quickLogForm.addEventListener("submit", (e) => {
    e.preventDefault();
    ["error-quick-date", "error-quick-subject", "error-quick-minutes"].forEach((id) => {
      document.getElementById(id).textContent = "";
    });

    const planId = document.getElementById("quick-log-plan-id").value;
    const payload = {
      date: document.getElementById("quick-log-date").value,
      subject: document.getElementById("quick-log-subject").value,
      minutes: document.getElementById("quick-log-minutes").value,
      confidence: document.getElementById("quick-log-confidence").value,
      notes: document.getElementById("quick-log-notes").value
    };

    if (!validateSessionInputs(payload, "error-quick")) return;

    const entry = Storage.addEntry(payload);
    Storage.updatePlanItem(planId, {
      completed: true,
      completedAt: Date.now(),
      loggedEntryId: entry.id
    });

    closeQuickLogModal();
    showToast(`Logged ${payload.minutes}m for ${payload.subject} & marked plan complete!`);
    refreshAllViews();
  });

  document.getElementById("plan-items-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-plan-action]");
    if (!btn) return;
    const action = btn.dataset.planAction;
    const id = btn.dataset.id;
    const item = Storage.getPlan().find((p) => p.id === id);
    if (!item) return;

    if (action === "timer") {
      startTimerFromPlan(item);
    } else if (action === "quick-log") {
      openQuickLogModal(item);
    } else if (action === "complete") {
      openConfirmModal({
        title: "Confirm Plan Completion",
        message: `Mark "${item.subject} (${item.minutes}m)" on ${item.date} as completed?`,
        okText: "Mark Complete",
        onConfirm: () => {
          Storage.updatePlanItem(id, { completed: true, completedAt: Date.now() });
          showToast("Planned session marked complete!");
          refreshAllViews();
        }
      });
    } else if (action === "edit") {
      openPlanItemModal(item);
    } else if (action === "delete") {
      openConfirmModal({
        title: "Remove Planned Session",
        message: `Remove "${item.subject} (${item.minutes}m)" from your 7-day study plan?`,
        okText: "Remove",
        onConfirm: () => {
          Storage.deletePlanItem(id);
          showToast("Planned session removed.");
          refreshAllViews();
        }
      });
    }
  });

  function renderStudyPlan() {
    const planItems = Storage.getPlan();
    const allEntries = Storage.getEntries();
    const exams = Storage.getExams();

    const plannedMinutes = planItems.reduce((sum, p) => sum + p.minutes, 0);
    const completedItems = planItems.filter((p) => p.completed);
    const completedMinutes = completedItems.reduce((sum, p) => sum + p.minutes, 0);
    const pct = plannedMinutes > 0 ? Math.min(100, Math.round((completedMinutes / plannedMinutes) * 100)) : 0;

    document.getElementById("plan-planned-hours").textContent = `${Analytics.minutesToHours(plannedMinutes).toFixed(1)} hrs`;
    document.getElementById("plan-planned-count").textContent =
      `${planItems.length} planned session${planItems.length === 1 ? "" : "s"} (${plannedMinutes}m)`;

    document.getElementById("plan-completed-hours").textContent = `${Analytics.minutesToHours(completedMinutes).toFixed(1)} hrs`;
    document.getElementById("plan-completed-count").textContent =
      `${completedItems.length} of ${planItems.length} session${planItems.length === 1 ? "" : "s"} completed`;

    document.getElementById("plan-progress-percent").textContent = `${pct}%`;
    const planBar = document.getElementById("plan-progress-bar");
    planBar.style.width = `${pct}%`;
    planBar.classList.toggle("complete", pct >= 100 && planItems.length > 0);
    document.getElementById("plan-progress-meta").textContent =
      planItems.length === 0
        ? "Create or generate a plan to track progress"
        : `${completedMinutes} / ${plannedMinutes} planned minutes completed`;

    const hasSourceData = allEntries.length > 0 || exams.length > 0;
    document.getElementById("plan-no-data-notice").classList.toggle("hidden", hasSourceData);

    const listEl = document.getElementById("plan-items-list");
    const emptyEl = document.getElementById("plan-empty-state");
    const emptyMsg = document.getElementById("plan-empty-message");

    if (planItems.length === 0) {
      listEl.innerHTML = "";
      emptyEl.classList.remove("hidden");
      emptyMsg.textContent = hasSourceData
        ? "No planned sessions yet. Generate a 7-day plan from your saved data or add sessions manually."
        : "No study data yet. Add planned sessions manually above to build your 7-day schedule.";
      return;
    }

    emptyEl.classList.add("hidden");
    listEl.innerHTML = planItems
      .map((item) => {
        const statusBadge = item.completed
          ? `<span class="badge badge-high">Completed</span>`
          : `<span class="badge badge-neutral">Planned</span>`;

        const actionButtons = item.completed
          ? `<button type="button" class="btn btn-secondary btn-sm" data-plan-action="edit" data-id="${escapeHTML(item.id)}">Edit</button>
             <button type="button" class="btn btn-danger btn-sm" data-plan-action="delete" data-id="${escapeHTML(item.id)}">Remove</button>`
          : `<button type="button" class="btn btn-primary btn-sm" data-plan-action="timer" data-id="${escapeHTML(item.id)}">Start Timer</button>
             <button type="button" class="btn btn-secondary btn-sm" data-plan-action="quick-log" data-id="${escapeHTML(item.id)}">Quick Log</button>
             <button type="button" class="btn btn-secondary btn-sm" data-plan-action="complete" data-id="${escapeHTML(item.id)}">Mark Complete</button>
             <button type="button" class="btn btn-ghost btn-sm" data-plan-action="edit" data-id="${escapeHTML(item.id)}">Edit</button>
             <button type="button" class="btn btn-danger btn-sm" data-plan-action="delete" data-id="${escapeHTML(item.id)}">Remove</button>`;

        return `
          <div class="plan-item ${item.completed ? "completed" : ""}">
            <div class="plan-item-main">
              <div class="plan-item-top">
                <span class="plan-date-pill">${escapeHTML(formatPlanDateLabel(item.date))}</span>
                <strong>${escapeHTML(item.subject)}</strong>
                <span class="plan-duration">${Analytics.formatMinutes(item.minutes)} (${item.minutes}m)</span>
                ${statusBadge}
              </div>
              <div class="plan-reason">${escapeHTML(item.reason || "Scheduled study session")}</div>
            </div>
            <div class="plan-item-actions">
              ${actionButtons}
            </div>
          </div>
        `;
      })
      .join("");
  }

  /* -------------------- Settings & Data Actions -------------------- */

  const importFileInput = document.getElementById("import-file-input");
  const importDataBtn = document.getElementById("import-data-btn");
  const importFeedback = document.getElementById("import-feedback");

  function showImportFeedback(type, title, message) {
    importFeedback.className = `alert-item ${type}`;
    importFeedback.innerHTML = `
      <span class="alert-icon" aria-hidden="true">${type === "success" ? "✅" : "⚠️"}</span>
      <div>
        <div class="alert-title">${escapeHTML(title)}</div>
        <div class="alert-desc">${escapeHTML(message)}</div>
      </div>
    `;
    importFeedback.classList.remove("hidden");
  }

  document.querySelectorAll(".js-load-sample").forEach((btn) => {
    btn.addEventListener("click", () => {
      const result = Storage.loadSampleData();
      if (!result.loaded) {
        showToast(result.reason);
        return;
      }
      showToast("Fictional sample data loaded!");
      refreshAllViews();
    });
  });

  document.getElementById("export-data-btn").addEventListener("click", () => {
    const data = Storage.exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `studysprint-backup-${Storage.toLocalISODate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup JSON downloaded.");
  });

  importDataBtn.addEventListener("click", () => {
    importFileInput.click();
  });

  importFileInput.addEventListener("change", async () => {
    const file = importFileInput.files && importFileInput.files[0];
    importFileInput.value = "";
    if (!file) return;

    let parsed;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch {
      const msg = "Invalid JSON file. Please select a valid StudySprint JSON backup.";
      showImportFeedback("danger", "Import failed", msg);
      showToast(msg);
      return;
    }

    const validation = Storage.validateImportPayload(parsed);
    if (!validation.valid) {
      showImportFeedback("danger", "Import validation failed", validation.error);
      showToast(validation.error);
      return;
    }

    const { entries, exams, settings } = validation.normalized;
    const summaryMsg = `Replace your current saved data with ${entries.length} study session${entries.length === 1 ? "" : "s"} and ${exams.length} exam${exams.length === 1 ? "" : "s"} from "${file.name}"?`;

    openConfirmModal({
      title: "Confirm Backup Import",
      message: summaryMsg,
      okText: "Import & Replace",
      onConfirm: () => {
        Storage.importAllData(validation.normalized);
        FocusTimer.reload();
        dailyPrefs = Storage.getDailyPreferences();
        syncDailyInputsFromPrefs();
        applyTheme(settings.theme);
        refreshAllViews();
        const successMsg = `Imported ${entries.length} study session${entries.length === 1 ? "" : "s"} and ${exams.length} exam${exams.length === 1 ? "" : "s"}.`;
        showImportFeedback("success", "Import successful", successMsg);
        showToast("Backup imported successfully!");
      }
    });
  });

  document.getElementById("clear-all-data-btn").addEventListener("click", () => {
    openConfirmModal({
      title: "Clear All Study Data",
      message: "This will permanently remove all study sessions, exams, and reset your weekly goal. Continue?",
      okText: "Clear Everything",
      onConfirm: () => {
        Storage.clearAllData();
        FocusTimer.reload();
        importFeedback.classList.add("hidden");
        activeDailyPlanId = null;
        dailyPrefs = Storage.getDailyPreferences();
        syncDailyInputsFromPrefs();
        showToast("All data cleared.");
        refreshAllViews();
      }
    });
  });

  /* -------------------- Smart Daily Planner -------------------- */

  const dailyPlanDateInput = document.getElementById("daily-plan-date");
  const dailyStartTimeInput = document.getElementById("daily-start-time");
  const dailyAvailableInput = document.getElementById("daily-available-minutes");
  const dailySessionDurInput = document.getElementById("daily-session-duration");
  const dailyBreakDurInput = document.getElementById("daily-break-duration");
  const dailyConfigError = document.getElementById("error-daily-config");
  const dailyConfigForm = document.getElementById("daily-config-form");

  const dailySubjectNameInput = document.getElementById("daily-subject-name");
  const dailySubjectPrioritySelect = document.getElementById("daily-subject-priority");
  const dailySubjectExamInput = document.getElementById("daily-subject-exam");

  const dailySessionModal = document.getElementById("daily-session-modal");
  const dailySessionForm = document.getElementById("daily-session-form");

  let dailyPrefs = Storage.getDailyPreferences();
  let activeDailyPlanId = null;

  function syncDailyInputsFromPrefs() {
    if (!dailyPlanDateInput.value) {
      dailyPlanDateInput.value = Storage.toLocalISODate();
    }
    dailyStartTimeInput.value = dailyPrefs.startTime || "09:00";
    dailyAvailableInput.value = dailyPrefs.availableMinutes || 180;
    dailySessionDurInput.value = dailyPrefs.sessionDuration || 45;
    dailyBreakDurInput.value = dailyPrefs.breakDuration ?? 10;
  }

  function persistDailyPrefsFromInputs() {
    dailyPrefs.startTime = dailyStartTimeInput.value || "09:00";
    dailyPrefs.availableMinutes = Number(dailyAvailableInput.value) || 180;
    dailyPrefs.sessionDuration = Number(dailySessionDurInput.value) || 45;
    dailyPrefs.breakDuration = Math.max(0, Number(dailyBreakDurInput.value) || 0);
    Storage.saveDailyPreferences(dailyPrefs);
  }

  function getActiveDailyPlan() {
    const plans = Storage.getDailyPlans();
    if (!plans.length) return null;
    if (activeDailyPlanId) {
      const found = plans.find((p) => p.id === activeDailyPlanId);
      if (found) return found;
    }
    const todayISO = Storage.toLocalISODate();
    const todayPlan = plans.find((p) => p.date === todayISO);
    const chosen = todayPlan || plans[0];
    activeDailyPlanId = chosen.id;
    return chosen;
  }

  function getPriorityBadge(priority) {
    if (priority === "high") return `<span class="badge badge-low">High Priority</span>`;
    if (priority === "low") return `<span class="badge badge-neutral">Low Priority</span>`;
    return `<span class="badge badge-mid">Medium Priority</span>`;
  }

  function renderDailySubjectChips() {
    const container = document.getElementById("daily-subject-chips");
    if (!dailyPrefs.subjects.length) {
      container.innerHTML = `<div class="empty-state" style="padding: 14px;"><p>Add at least one subject to generate a daily schedule.</p></div>`;
      return;
    }

    container.innerHTML = dailyPrefs.subjects
      .map(
        (s) => `
        <div class="daily-subject-chip">
          <div class="daily-subject-chip-info">
            <strong>${escapeHTML(s.subject)}</strong>
            ${getPriorityBadge(s.priority)}
            ${s.examDate ? `<span class="subject-meta">Exam: ${escapeHTML(s.examDate)}</span>` : ""}
          </div>
          <button type="button" class="btn btn-ghost btn-sm js-remove-daily-subj" data-id="${escapeHTML(s.id)}" aria-label="Remove ${escapeHTML(s.subject)}">✕</button>
        </div>
      `
      )
      .join("");
  }

  document.getElementById("daily-add-subject-btn").addEventListener("click", () => {
    dailyConfigError.textContent = "";
    const subject = dailySubjectNameInput.value.trim();
    const priority = dailySubjectPrioritySelect.value || "medium";
    const examDate = dailySubjectExamInput.value;

    if (!subject) {
      dailyConfigError.textContent = "Please enter a subject name before adding.";
      return;
    }

    const exists = dailyPrefs.subjects.some((s) => s.subject.toLowerCase() === subject.toLowerCase());
    if (exists) {
      dailyConfigError.textContent = `"${subject}" is already in today's subject list.`;
      return;
    }

    dailyPrefs.subjects.push({
      id: `dsubj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subject,
      priority,
      examDate: examDate || ""
    });
    Storage.saveDailyPreferences(dailyPrefs);

    dailySubjectNameInput.value = "";
    dailySubjectExamInput.value = "";
    renderDailySubjectChips();
  });

  document.getElementById("daily-subject-chips").addEventListener("click", (e) => {
    const btn = e.target.closest(".js-remove-daily-subj");
    if (!btn) return;
    const id = btn.dataset.id;
    dailyPrefs.subjects = dailyPrefs.subjects.filter((s) => s.id !== id);
    Storage.saveDailyPreferences(dailyPrefs);
    renderDailySubjectChips();
  });

  document.getElementById("daily-import-subjects-btn").addEventListener("click", () => {
    const entries = Storage.getEntries();
    const exams = Storage.getExams();
    const seen = new Set(dailyPrefs.subjects.map((s) => s.subject.toLowerCase()));
    let added = 0;

    for (const ex of exams) {
      const key = ex.subject.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        dailyPrefs.subjects.push({
          id: `dsubj_${Date.now()}_${added}_${Math.random().toString(36).slice(2, 5)}`,
          subject: ex.subject.trim(),
          priority: "high",
          examDate: ex.date
        });
        added += 1;
      }
    }

    for (const item of Analytics.getSubjectBreakdown(entries)) {
      const key = item.subject.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        dailyPrefs.subjects.push({
          id: `dsubj_${Date.now()}_${added}_${Math.random().toString(36).slice(2, 5)}`,
          subject: item.subject.trim(),
          priority: item.avgConfidence < 3 ? "high" : "medium",
          examDate: ""
        });
        added += 1;
      }
    }

    if (added === 0) {
      showToast("No new tracked subjects found to import.");
      return;
    }

    Storage.saveDailyPreferences(dailyPrefs);
    renderDailySubjectChips();
    showToast(`Added ${added} tracked subject${added === 1 ? "" : "s"}.`);
  });

  function validateDailyConfig() {
    dailyConfigError.textContent = "";
    const planDate = dailyPlanDateInput.value;
    const available = Number(dailyAvailableInput.value);
    const sessionDur = Number(dailySessionDurInput.value);
    const breakDur = Number(dailyBreakDurInput.value);

    if (!planDate || !Storage.parseLocalDate(planDate)) {
      dailyConfigError.textContent = "Please choose a valid plan date.";
      return false;
    }
    if (!available || Number.isNaN(available) || available < 15 || available > 960) {
      dailyConfigError.textContent = "Available study time must be between 15 and 960 minutes.";
      return false;
    }
    if (!sessionDur || Number.isNaN(sessionDur) || sessionDur < 10 || sessionDur > 240) {
      dailyConfigError.textContent = "Session duration must be between 10 and 240 minutes.";
      return false;
    }
    if (Number.isNaN(breakDur) || breakDur < 0 || breakDur > 60) {
      dailyConfigError.textContent = "Break duration must be between 0 and 60 minutes.";
      return false;
    }
    if (!dailyPrefs.subjects.length) {
      dailyConfigError.textContent = "Add at least one subject to study.";
      return false;
    }
    return true;
  }

  function buildAndSaveDailySchedule(replaceCurrent = false) {
    if (!validateDailyConfig()) return;
    persistDailyPrefsFromInputs();

    const date = dailyPlanDateInput.value;
    const result = Analytics.generateDailySchedule({
      date,
      availableMinutes: dailyPrefs.availableMinutes,
      startTime: dailyPrefs.startTime,
      sessionDuration: dailyPrefs.sessionDuration,
      breakDuration: dailyPrefs.breakDuration,
      subjectConfigs: dailyPrefs.subjects,
      allEntries: Storage.getEntries(),
      exams: Storage.getExams()
    });

    if (!result.sessions.length) {
      dailyConfigError.textContent = "Available time is too short for a study session.";
      return;
    }

    const existingForDate = Storage.getDailyPlans().find((p) => p.date === date);
    const planId =
      replaceCurrent && activeDailyPlanId
        ? activeDailyPlanId
        : existingForDate
        ? existingForDate.id
        : `dplan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const saved = Storage.saveDailyPlan({
      id: planId,
      date,
      availableMinutes: dailyPrefs.availableMinutes,
      sessionDuration: dailyPrefs.sessionDuration,
      breakDuration: dailyPrefs.breakDuration,
      startTime: dailyPrefs.startTime,
      sessions: result.sessions,
      recommendations: result.recommendations
    });

    activeDailyPlanId = saved.id;
    renderDailyPlanner();
    showToast(replaceCurrent ? "Daily schedule regenerated!" : "Smart daily schedule generated!");
  }

  dailyConfigForm.addEventListener("submit", (e) => {
    e.preventDefault();
    buildAndSaveDailySchedule(false);
  });

  document.getElementById("daily-regenerate-btn").addEventListener("click", () => {
    buildAndSaveDailySchedule(true);
  });

  document.getElementById("daily-save-plan-btn").addEventListener("click", () => {
    const plan = getActiveDailyPlan();
    if (!plan) {
      buildAndSaveDailySchedule(false);
      return;
    }
    Storage.saveDailyPlan(plan);
    renderDailyPlanner();
    showToast(`Daily plan for ${plan.date} saved!`);
  });

  function openDailySessionModal(sessionItem) {
    document.getElementById("error-daily-edit-subject").textContent = "";
    document.getElementById("error-daily-edit-mins").textContent = "";
    document.getElementById("daily-edit-session-id").value = sessionItem.id;
    document.getElementById("daily-edit-subject").value = sessionItem.subject;
    document.getElementById("daily-edit-study-mins").value = sessionItem.studyMinutes;
    document.getElementById("daily-edit-break-mins").value = sessionItem.breakMinutes;
    document.getElementById("daily-edit-priority").value = sessionItem.priority || "medium";
    dailySessionModal.classList.remove("hidden");
  }

  function closeDailySessionModal() {
    dailySessionModal.classList.add("hidden");
  }

  document.getElementById("close-daily-session-modal").addEventListener("click", closeDailySessionModal);
  document.getElementById("cancel-daily-edit-btn").addEventListener("click", closeDailySessionModal);

  dailySessionForm.addEventListener("submit", (e) => {
    e.preventDefault();
    document.getElementById("error-daily-edit-subject").textContent = "";
    document.getElementById("error-daily-edit-mins").textContent = "";

    const plan = getActiveDailyPlan();
    if (!plan) return;

    const sessId = document.getElementById("daily-edit-session-id").value;
    const subject = document.getElementById("daily-edit-subject").value.trim();
    const studyMinutes = Number(document.getElementById("daily-edit-study-mins").value);
    const breakMinutes = Number(document.getElementById("daily-edit-break-mins").value);
    const priority = document.getElementById("daily-edit-priority").value;

    if (!subject) {
      document.getElementById("error-daily-edit-subject").textContent = "Subject is required.";
      return;
    }
    if (Number.isNaN(studyMinutes) || studyMinutes < 5 || studyMinutes > 480) {
      document.getElementById("error-daily-edit-mins").textContent = "Study duration must be 5–480 minutes.";
      return;
    }
    if (Number.isNaN(breakMinutes) || breakMinutes < 0 || breakMinutes > 60) {
      document.getElementById("error-daily-edit-mins").textContent = "Break duration must be 0–60 minutes.";
      return;
    }

    const updatedSessions = plan.sessions.map((s) =>
      s.id === sessId ? { ...s, subject, studyMinutes, breakMinutes, priority } : s
    );
    const recalculated = Analytics.recalculateDailyTimetable(updatedSessions, plan.startTime);

    const totalUsed = recalculated.reduce((sum, s) => sum + s.studyMinutes + s.breakMinutes, 0);
    if (totalUsed > plan.availableMinutes) {
      document.getElementById("error-daily-edit-mins").textContent =
        `Total time (${totalUsed}m) exceeds available study time (${plan.availableMinutes}m).`;
      return;
    }

    Storage.saveDailyPlan({ ...plan, sessions: recalculated });
    closeDailySessionModal();
    renderDailyPlanner();
    showToast("Scheduled session updated!");
  });

  document.getElementById("daily-timetable-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-daily-action]");
    if (!btn) return;

    const plan = getActiveDailyPlan();
    if (!plan) return;

    const action = btn.dataset.dailyAction;
    const sessId = btn.dataset.id;
    const sessionItem = plan.sessions.find((s) => s.id === sessId);
    if (!sessionItem) return;

    if (action === "toggle-complete") {
      const updatedSessions = plan.sessions.map((s) =>
        s.id === sessId ? { ...s, completed: !s.completed } : s
      );
      Storage.saveDailyPlan({ ...plan, sessions: updatedSessions });
      renderDailyPlanner();
      showToast(sessionItem.completed ? "Marked session as pending." : "Session marked complete!");
    } else if (action === "edit") {
      openDailySessionModal(sessionItem);
    } else if (action === "delete") {
      openConfirmModal({
        title: "Delete Scheduled Session",
        message: `Remove "${sessionItem.subject}" (${sessionItem.startTime} – ${sessionItem.endTime}) from this daily timetable?`,
        okText: "Delete",
        onConfirm: () => {
          const remaining = plan.sessions.filter((s) => s.id !== sessId);
          const recalculated = Analytics.recalculateDailyTimetable(remaining, plan.startTime);
          Storage.saveDailyPlan({ ...plan, sessions: recalculated });
          renderDailyPlanner();
          showToast("Scheduled session deleted.");
        }
      });
    }
  });

  document.getElementById("daily-saved-plans-list").addEventListener("click", (e) => {
    const loadBtn = e.target.closest(".js-load-daily-plan");
    if (loadBtn) {
      const plan = Storage.getDailyPlanById(loadBtn.dataset.id);
      if (!plan) return;
      activeDailyPlanId = plan.id;
      dailyPlanDateInput.value = plan.date;
      dailyStartTimeInput.value = plan.startTime || "09:00";
      dailyAvailableInput.value = plan.availableMinutes;
      dailySessionDurInput.value = plan.sessionDuration;
      dailyBreakDurInput.value = plan.breakDuration;
      renderDailyPlanner();
      showToast(`Loaded daily plan for ${plan.date}.`);
      return;
    }

    const delBtn = e.target.closest(".js-delete-daily-plan");
    if (delBtn) {
      const id = delBtn.dataset.id;
      openConfirmModal({
        title: "Delete Daily Plan",
        message: "Remove this saved daily plan from history?",
        okText: "Delete",
        onConfirm: () => {
          Storage.deleteDailyPlan(id);
          if (activeDailyPlanId === id) {
            activeDailyPlanId = null;
          }
          renderDailyPlanner();
          showToast("Saved daily plan deleted.");
        }
      });
    }
  });

  function renderDailyPlanner() {
    renderDailySubjectChips();

    const plans = Storage.getDailyPlans();
    const activePlan = getActiveDailyPlan();

    // Previous Daily Plans list
    const savedListEl = document.getElementById("daily-saved-plans-list");
    if (!plans.length) {
      savedListEl.innerHTML = `<div class="empty-state" style="padding: 16px;"><p>No saved daily plans yet.</p></div>`;
    } else {
      savedListEl.innerHTML = plans
        .map((p) => {
          const totalStudy = p.sessions.reduce((sum, s) => sum + s.studyMinutes, 0);
          const doneCount = p.sessions.filter((s) => s.completed).length;
          const isActive = activePlan && p.id === activePlan.id;
          return `
            <div class="daily-saved-item ${isActive ? "active" : ""}">
              <div>
                <div class="subject-name">${escapeHTML(p.date)} ${isActive ? "· Active" : ""}</div>
                <div class="subject-meta">${doneCount}/${p.sessions.length} done · ${totalStudy}m study</div>
              </div>
              <div class="row-actions">
                <button type="button" class="btn btn-secondary btn-sm js-load-daily-plan" data-id="${escapeHTML(p.id)}">Load</button>
                <button type="button" class="btn btn-ghost btn-sm js-delete-daily-plan" data-id="${escapeHTML(p.id)}" aria-label="Delete plan">✕</button>
              </div>
            </div>
          `;
        })
        .join("");
    }

    // Recommendations & Timetable
    const recsEl = document.getElementById("daily-recommendations-list");
    const timetableEl = document.getElementById("daily-timetable-list");
    const timetableEmptyEl = document.getElementById("daily-timetable-empty");

    if (!activePlan || !activePlan.sessions.length) {
      document.getElementById("daily-kpi-planned").textContent = "0 min";
      document.getElementById("daily-kpi-sessions-total").textContent = "0 sessions scheduled";
      document.getElementById("daily-kpi-completed").textContent = "0 min";
      document.getElementById("daily-kpi-sessions-done").textContent = "0 sessions completed";
      document.getElementById("daily-kpi-remaining").textContent = "0 min";
      document.getElementById("daily-kpi-window").textContent = `Available: ${dailyPrefs.availableMinutes} min`;
      document.getElementById("daily-kpi-percent").textContent = "0%";
      const bar = document.getElementById("daily-kpi-bar");
      bar.style.width = "0%";
      bar.classList.remove("complete");

      document.getElementById("daily-timetable-heading").textContent = "Daily Study Timetable";
      document.getElementById("daily-timetable-subtitle").textContent =
        "Interactive schedule with study blocks, breaks, and completion tracking";

      recsEl.innerHTML = `
        <div class="alert-item info">
          <span class="alert-icon" aria-hidden="true">💡</span>
          <div>
            <div class="alert-title">Ready to build your day</div>
            <div class="alert-desc">Enter your available study time and subjects, then click Generate Schedule to get locally generated recommendations.</div>
          </div>
        </div>
      `;
      timetableEl.innerHTML = "";
      timetableEmptyEl.classList.remove("hidden");
      return;
    }

    const sessions = activePlan.sessions;
    const plannedMins = sessions.reduce((sum, s) => sum + s.studyMinutes, 0);
    const completedSessions = sessions.filter((s) => s.completed);
    const completedMins = completedSessions.reduce((sum, s) => sum + s.studyMinutes, 0);
    const remainingMins = Math.max(0, plannedMins - completedMins);
    const pct = plannedMins > 0 ? Math.min(100, Math.round((completedMins / plannedMins) * 100)) : 0;

    document.getElementById("daily-kpi-planned").textContent = `${plannedMins} min`;
    document.getElementById("daily-kpi-sessions-total").textContent =
      `${sessions.length} session${sessions.length === 1 ? "" : "s"} scheduled`;
    document.getElementById("daily-kpi-completed").textContent = `${completedMins} min`;
    document.getElementById("daily-kpi-sessions-done").textContent =
      `${completedSessions.length} of ${sessions.length} completed`;
    document.getElementById("daily-kpi-remaining").textContent = `${remainingMins} min`;
    document.getElementById("daily-kpi-window").textContent =
      `Window limit: ${activePlan.availableMinutes} min`;
    document.getElementById("daily-kpi-percent").textContent = `${pct}%`;
    const dailyBar = document.getElementById("daily-kpi-bar");
    dailyBar.style.width = `${pct}%`;
    dailyBar.classList.toggle("complete", pct >= 100);

    document.getElementById("daily-timetable-heading").textContent = `Daily Study Timetable — ${activePlan.date}`;
    const totalAllocated = sessions.reduce((sum, s) => sum + s.studyMinutes + s.breakMinutes, 0);
    document.getElementById("daily-timetable-subtitle").textContent =
      `${totalAllocated} min total (${plannedMins}m study + ${totalAllocated - plannedMins}m breaks) out of ${activePlan.availableMinutes}m available`;

    const recs = activePlan.recommendations || [];
    recsEl.innerHTML = recs.length
      ? recs
          .map(
            (r) => `
            <div class="alert-item ${r.type || "info"}">
              <span class="alert-icon" aria-hidden="true">💡</span>
              <div>
                <div class="alert-title">${escapeHTML(r.title)}</div>
                <div class="alert-desc">${escapeHTML(r.description)}</div>
              </div>
            </div>
          `
          )
          .join("")
      : `<div class="alert-item info"><span class="alert-icon">💡</span><div><div class="alert-title">Locally generated timetable ready</div><div class="alert-desc">All sessions fit within your ${activePlan.availableMinutes}-minute window.</div></div></div>`;

    timetableEmptyEl.classList.add("hidden");
    timetableEl.innerHTML = sessions
      .map(
        (s) => `
        <div class="timetable-card priority-${escapeHTML(s.priority || "medium")} ${s.completed ? "completed" : ""}">
          <div class="timetable-time-col">
            <div class="timetable-clock">${escapeHTML(s.startTime)} – ${escapeHTML(s.endTime)}</div>
            <div class="timetable-durations">${s.studyMinutes}m study${s.breakMinutes > 0 ? ` · ${s.breakMinutes}m break` : " · Final block"}</div>
          </div>
          <div class="timetable-main-col">
            <div class="timetable-title-row">
              <strong>${escapeHTML(s.subject)}</strong>
              ${getPriorityBadge(s.priority)}
              <span class="badge ${s.completed ? "badge-high" : "badge-neutral"}">${s.completed ? "Completed" : "Pending"}</span>
            </div>
            <div class="plan-reason">${escapeHTML(s.reason || "Scheduled study block")}</div>
          </div>
          <div class="timetable-actions">
            <button type="button" class="btn ${s.completed ? "btn-secondary" : "btn-primary"} btn-sm" data-daily-action="toggle-complete" data-id="${escapeHTML(s.id)}">
              ${s.completed ? "Mark Pending" : "Mark Complete"}
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-daily-action="edit" data-id="${escapeHTML(s.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-daily-action="delete" data-id="${escapeHTML(s.id)}">Delete</button>
          </div>
        </div>
      `
      )
      .join("");
  }

  syncDailyInputsFromPrefs();

  /* -------------------- Refresh & Init -------------------- */

  function refreshAllViews() {
    renderDashboard();
    renderHistory();
    renderGoals();
    renderStudyPlan();
    renderDailyPlanner();
    if (activeSection === "analytics") {
      renderAnalytics();
    }
  }

  applyTheme(Storage.getSettings().theme);
  FocusTimer.init({ showToast, refreshAllViews });
  refreshAllViews();
});
