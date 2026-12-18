/**
 * analytics.js
 * Pure calculation helpers for StudySprint:
 * - Filtering (F4)
 * - 7-day rolling metrics, subject breakdown, weakest subject, weekly goal (F5)
 * - Dynamic smart alerts with date-based logic (F6)
 * - Study streak, revision reminders, and local rule-based study coach (Extra)
 */

const Analytics = (() => {
  function formatMinutes(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  }

  function minutesToHours(totalMinutes) {
    return Number((totalMinutes / 60).toFixed(1));
  }

  /**
   * Returns entries within the last 7 days (today and the previous 6 days).
   */
  function getLast7DaysEntries(entries) {
    const todayISO = Storage.toLocalISODate();
    const startISO = Storage.getOffsetDateISO(-6);
    return entries.filter((entry) => entry.date >= startISO && entry.date <= todayISO);
  }

  /**
   * Filters entries for Study History (F4).
   */
  function filterEntries(entries, { search, subject, exactDate, startDate, endDate }) {
    const q = (search || "").trim().toLowerCase();
    return entries.filter((entry) => {
      if (subject && entry.subject !== subject) return false;
      if (exactDate && entry.date !== exactDate) return false;
      if (startDate && entry.date < startDate) return false;
      if (endDate && entry.date > endDate) return false;
      if (q) {
        const hay = `${entry.subject} ${entry.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  /**
   * Aggregates minutes, sessions, average confidence, and latest date per subject.
   */
  function getSubjectBreakdown(entries) {
    const map = new Map();
    for (const entry of entries) {
      const key = entry.subject;
      if (!map.has(key)) {
        map.set(key, {
          subject: key,
          totalMinutes: 0,
          sessions: 0,
          confidenceSum: 0,
          minConfidence: 5,
          lastDate: entry.date
        });
      }
      const item = map.get(key);
      item.totalMinutes += entry.minutes;
      item.sessions += 1;
      item.confidenceSum += entry.confidence;
      if (entry.confidence < item.minConfidence) {
        item.minConfidence = entry.confidence;
      }
      if (entry.date > item.lastDate) {
        item.lastDate = entry.date;
      }
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgConfidence: Number((item.confidenceSum / item.sessions).toFixed(1))
      }))
      .sort((a, b) => b.totalMinutes - a.totalMinutes);
  }

  /**
   * Identifies the weakest subject based on lowest recorded confidence
   * (using lowest average confidence, breaking ties by lowest minConfidence then fewest minutes).
   */
  function getWeakestSubject(entries) {
    if (!entries.length) return null;
    const breakdown = getSubjectBreakdown(entries);
    breakdown.sort((a, b) => {
      if (a.avgConfidence !== b.avgConfidence) return a.avgConfidence - b.avgConfidence;
      if (a.minConfidence !== b.minConfidence) return a.minConfidence - b.minConfidence;
      return a.totalMinutes - b.totalMinutes;
    });
    return breakdown[0];
  }

  /**
   * Returns daily minutes for the last `daysCount` days (oldest -> today).
   */
  function getDailyTrend(entries, daysCount = 7) {
    const count = Math.max(1, Math.min(90, Number(daysCount) || 7));
    const days = [];
    for (let offset = -(count - 1); offset <= 0; offset++) {
      const iso = Storage.getOffsetDateISO(offset);
      const dateObj = Storage.parseLocalDate(iso);
      const label =
        count <= 7
          ? dateObj.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
          : dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" });
      days.push({ iso, label, minutes: 0 });
    }

    const dayMap = new Map(days.map((d) => [d.iso, d]));
    for (const entry of entries) {
      if (dayMap.has(entry.date)) {
        dayMap.get(entry.date).minutes += entry.minutes;
      }
    }
    return days;
  }

  function getDailyTrend7Days(entries) {
    return getDailyTrend(entries, 7);
  }

  /**
   * Computes study consistency over the last `daysCount` days (up to today).
   */
  function getStudyConsistency(entries, daysCount = 30) {
    const todayISO = Storage.toLocalISODate();
    const startISO = Storage.getOffsetDateISO(-(daysCount - 1));
    const activeSet = new Set(
      entries.filter((e) => e.date >= startISO && e.date <= todayISO).map((e) => e.date)
    );
    const activeDays = activeSet.size;
    const percent = Math.round((activeDays / daysCount) * 100);
    return { activeDays, totalDays: daysCount, percent };
  }

  /**
   * Computes current consecutive study streak (ending today or yesterday) and longest streak.
   * Ignores future-dated entries to prevent false streak increments.
   */
  function getStudyStreak(entries) {
    if (!entries.length) return { current: 0, longest: 0 };

    const todayISO = Storage.toLocalISODate();
    const uniqueDates = Array.from(new Set(entries.map((e) => e.date)))
      .filter((d) => d <= todayISO)
      .sort();

    if (!uniqueDates.length) return { current: 0, longest: 0 };

    let longest = 1;
    let run = 1;

    for (let i = 1; i < uniqueDates.length; i++) {
      const diff = Storage.daysBetween(uniqueDates[i - 1], uniqueDates[i]);
      if (diff === 1) {
        run += 1;
        if (run > longest) longest = run;
      } else {
        run = 1;
      }
    }

    const yesterdayISO = Storage.getOffsetDateISO(-1);
    const dateSet = new Set(uniqueDates);

    let current = 0;
    let cursor = dateSet.has(todayISO) ? todayISO : dateSet.has(yesterdayISO) ? yesterdayISO : null;

    while (cursor && dateSet.has(cursor)) {
      current += 1;
      const d = Storage.parseLocalDate(cursor);
      d.setDate(d.getDate() - 1);
      cursor = Storage.toLocalISODate(d);
    }

    return { current, longest };
  }

  /**
   * Generates Dynamic Smart Alerts (F6) from actual saved data.
   * Includes:
   * 1. Date-based subject inactivity reminder
   * 2. Weekly goal progress reminder
   * 3. Low-confidence revision alert (when applicable)
   */
  function generateSmartAlerts(allEntries, weeklyGoalHours) {
    const alerts = [];
    const todayISO = Storage.toLocalISODate();
    const last7Entries = getLast7DaysEntries(allEntries);
    const total7DaysMinutes = last7Entries.reduce((sum, e) => sum + e.minutes, 0);
    const total7DaysHours = total7DaysMinutes / 60;

    if (!allEntries.length) {
      alerts.push({
        type: "info",
        icon: "📘",
        title: "No study sessions recorded yet",
        description: "Log your first study session to unlock personalized subject reminders and weekly goal tracking."
      });
      alerts.push({
        type: "warning",
        icon: "🎯",
        title: `Weekly goal: ${weeklyGoalHours} hours remaining`,
        description: `You need ${weeklyGoalHours.toFixed(1)} more hours to reach your weekly target.`
      });
      return alerts;
    }

    // 1. Date-based Subject Reminder
    const allSubjects = getSubjectBreakdown(allEntries);
    const staleSubjects = allSubjects
      .map((s) => ({
        ...s,
        daysSince: Storage.daysBetween(s.lastDate, todayISO)
      }))
      .filter((s) => s.daysSince >= 2)
      .sort((a, b) => b.daysSince - a.daysSince);

    if (staleSubjects.length > 0) {
      const topStale = staleSubjects[0];
      alerts.push({
        type: "warning",
        icon: "⏰",
        title: `Subject reminder: ${topStale.subject}`,
        description: `You haven't studied ${topStale.subject} in ${topStale.daysSince} day${topStale.daysSince === 1 ? "" : "s"}. Consider scheduling a quick review session.`
      });
    } else {
      alerts.push({
        type: "success",
        icon: "✅",
        title: "All subjects studied recently",
        description: "Every tracked subject has been reviewed within the last 2 days."
      });
    }

    // 2. Weekly Goal Reminder
    const remainingHours = Math.max(0, weeklyGoalHours - total7DaysHours);
    if (remainingHours > 0) {
      alerts.push({
        type: "info",
        icon: "🎯",
        title: "Weekly goal reminder",
        description: `You need ${remainingHours.toFixed(1)} more hours to reach your ${weeklyGoalHours}-hour weekly target.`
      });
    } else {
      alerts.push({
        type: "success",
        icon: "🏆",
        title: "Weekly target achieved!",
        description: `Great work! You've logged ${total7DaysHours.toFixed(1)} hours in the last 7 days, meeting your ${weeklyGoalHours}-hour goal.`
      });
    }

    // 3. Low-Confidence Revision Alert
    const weakest = getWeakestSubject(allEntries);
    if (weakest && weakest.avgConfidence <= 2.5) {
      alerts.push({
        type: "danger",
        icon: "🧠",
        title: `Revision priority: ${weakest.subject}`,
        description: `${weakest.subject} has your lowest average confidence (${weakest.avgConfidence}/5). Focus on active recall here.`
      });
    }

    return alerts;
  }

  /**
   * Generates Revision Reminders for Analytics section.
   */
  function getRevisionReminders(allEntries) {
    if (!allEntries.length) return [];
    const todayISO = Storage.toLocalISODate();
    const subjects = getSubjectBreakdown(allEntries);

    return subjects
      .map((s) => {
        const daysSince = Storage.daysBetween(s.lastDate, todayISO);
        const needsConfidenceBoost = s.avgConfidence < 3;
        const isOverdue = daysSince >= 3;
        if (!needsConfidenceBoost && !isOverdue) return null;

        let reason = [];
        if (needsConfidenceBoost) reason.push(`low confidence (${s.avgConfidence}/5)`);
        if (isOverdue) reason.push(`${daysSince} days since last session`);

        return {
          subject: s.subject,
          severity: needsConfidenceBoost && isOverdue ? "danger" : "warning",
          reasonText: `Recommended for revision due to ${reason.join(" and ")}.`
        };
      })
      .filter(Boolean);
  }

  /**
   * Local Rule-Based Study Coach (Extra Feature).
   * Explicitly rule-based without fake external AI calls.
   */
  function generateLocalCoachRecommendations(allEntries, weeklyGoalHours, exams) {
    const tips = [];
    const todayISO = Storage.toLocalISODate();

    if (!allEntries.length) {
      return [
        {
          title: "Start with a 25-minute sprint",
          detail: "Use the Focus Timer or Add Study Session to log your first block. Consistency beats marathon cramming."
        }
      ];
    }

    const last7 = getLast7DaysEntries(allEntries);
    const total7Mins = last7.reduce((sum, e) => sum + e.minutes, 0);
    const avgSessionMins = Math.round(allEntries.reduce((sum, e) => sum + e.minutes, 0) / allEntries.length);
    const weakest = getWeakestSubject(allEntries);

    if (weakest) {
      tips.push({
        title: `Prioritize ${weakest.subject} next`,
        detail: `Your recorded confidence in ${weakest.subject} averages ${weakest.avgConfidence}/5. Schedule a 30–45 minute practice session with flashcards or past problems.`
      });
    }

    const remainingHrs = Math.max(0, weeklyGoalHours - total7Mins / 60);
    if (remainingHrs > 0) {
      const dailyNeededMins = Math.ceil((remainingHrs * 60) / 3);
      tips.push({
        title: "Pacing to hit your weekly target",
        detail: `You have ${remainingHrs.toFixed(1)} hrs left. Logging ~${dailyNeededMins} minutes per day over the next 3 days will close the gap.`
      });
    }

    if (avgSessionMins > 90) {
      tips.push({
        title: "Break up long sessions",
        detail: `Your average session is ${avgSessionMins} minutes. Try 45–50 minute blocks with 10-minute breaks to keep retention high.`
      });
    } else if (avgSessionMins < 25) {
      tips.push({
        title: "Extend focus blocks slightly",
        detail: `Your average session is ${avgSessionMins} minutes. Aiming for 25–40 minute uninterrupted blocks can deepen focus.`
      });
    }

    const upcomingExams = exams
      .map((ex) => ({ ...ex, daysLeft: Storage.daysBetween(todayISO, ex.date) }))
      .filter((ex) => ex.daysLeft >= 0 && ex.daysLeft <= 7);

    if (upcomingExams.length > 0) {
      const nextExam = upcomingExams[0];
      tips.push({
        title: `Exam prep: ${nextExam.subject} in ${nextExam.daysLeft} day${nextExam.daysLeft === 1 ? "" : "s"}`,
        detail: `"${nextExam.title}" is approaching. Shift to timed practice questions for ${nextExam.subject}.`
      });
    }

    return tips.slice(0, 4);
  }

  /**
   * Generates a personalized 7-day study plan (today through +6 days)
   * using local rule-based scoring from recorded sessions, exam dates, and weekly goal.
   */
  function generate7DayStudyPlan(allEntries, exams, weeklyGoalHours) {
    if (!allEntries.length && !exams.length) {
      return [];
    }

    const todayISO = Storage.toLocalISODate();
    const breakdown = getSubjectBreakdown(allEntries);
    const subjectMap = new Map(breakdown.map((s) => [s.subject, s]));

    // Include subjects from upcoming exams even if not yet studied
    const upcomingExamsBySubject = new Map();
    for (const ex of exams) {
      const daysUntil = Storage.daysBetween(todayISO, ex.date);
      if (daysUntil >= 0) {
        const existing = upcomingExamsBySubject.get(ex.subject);
        if (!existing || daysUntil < existing.daysUntil) {
          upcomingExamsBySubject.set(ex.subject, { ...ex, daysUntil });
        }
        if (!subjectMap.has(ex.subject)) {
          subjectMap.set(ex.subject, {
            subject: ex.subject,
            totalMinutes: 0,
            sessions: 0,
            avgConfidence: null,
            lastDate: null
          });
        }
      }
    }

    const scoredSubjects = Array.from(subjectMap.values()).map((s) => {
      let score = 20;
      const reasons = [];

      if (s.avgConfidence !== null) {
        const confBoost = (5 - s.avgConfidence) * 20;
        score += confBoost;
        if (s.avgConfidence <= 3) {
          reasons.push(`low avg confidence (${s.avgConfidence}/5)`);
        }
      } else {
        score += 45;
        reasons.push("no recorded sessions yet");
      }

      if (s.lastDate) {
        const daysGap = Storage.daysBetween(s.lastDate, todayISO);
        if (daysGap >= 2) {
          score += Math.min(daysGap, 14) * 6;
          reasons.push(`${daysGap} day${daysGap === 1 ? "" : "s"} since last session`);
        }
      }

      const exam = upcomingExamsBySubject.get(s.subject);
      if (exam && exam.daysUntil <= 14) {
        score += Math.max(12, (15 - exam.daysUntil) * 8);
        reasons.push(
          exam.daysUntil === 0
            ? `${exam.title} is today`
            : `${exam.title} in ${exam.daysUntil} day${exam.daysUntil === 1 ? "" : "s"}`
        );
      }

      if (reasons.length === 0) {
        reasons.push(`maintain momentum toward ${weeklyGoalHours}h weekly goal`);
      }

      // Suggested session duration scaled by priority (30 to 60 min, rounded to 5)
      const suggestedMinutes = Math.min(60, Math.max(30, Math.round((30 + score * 0.2) / 5) * 5));

      return {
        subject: s.subject,
        score,
        suggestedMinutes,
        reason: reasons.slice(0, 2).map((r, i) => (i === 0 ? r.charAt(0).toUpperCase() + r.slice(1) : r)).join(" · ")
      };
    });

    scoredSubjects.sort((a, b) => b.score - a.score);

    const targetWeeklyMinutes = Math.max(60, Math.round((Number(weeklyGoalHours) || 15) * 60));
    const totalScore = scoredSubjects.reduce((sum, s) => sum + s.score, 0) || 1;

    // Build weighted rotation pool of sessions to approximate weekly goal across 7 days
    const sessionPool = [];
    let accumulatedMinutes = 0;

    // First pass: ensure every subject gets at least 1 slot
    for (const item of scoredSubjects) {
      sessionPool.push({
        subject: item.subject,
        minutes: item.suggestedMinutes,
        reason: item.reason
      });
      accumulatedMinutes += item.suggestedMinutes;
    }

    // Second pass: add extra slots weighted by priority until we reach targetWeeklyMinutes (cap at 14 sessions)
    let safety = 0;
    while (accumulatedMinutes < targetWeeklyMinutes && sessionPool.length < 14 && safety < 20) {
      const idx = safety % scoredSubjects.length;
      const candidate = scoredSubjects[idx];
      // Higher-score subjects get priority for extra slots
      if (candidate.score / totalScore >= 0.12 || scoredSubjects.length <= 2) {
        sessionPool.push({
          subject: candidate.subject,
          minutes: candidate.suggestedMinutes,
          reason: candidate.reason
        });
        accumulatedMinutes += candidate.suggestedMinutes;
      }
      safety += 1;
    }

    // Distribute across the next 7 days (offset 0 to 6), max 2 per day
    const plannedItems = [];
    for (let i = 0; i < sessionPool.length; i++) {
      const dayOffset = i % 7;
      const date = Storage.getOffsetDateISO(dayOffset);
      plannedItems.push({
        id: `plan_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        date,
        subject: sessionPool[i].subject,
        minutes: sessionPool[i].minutes,
        reason: sessionPool[i].reason,
        source: "generated",
        completed: false,
        completedAt: null,
        loggedEntryId: null,
        createdAt: Date.now() + i
      });
    }

    return plannedItems.sort((a, b) => a.date.localeCompare(b.date));
  }

  /* -------------------- Smart Daily Planner -------------------- */

  function parseTimeToMinutes(timeStr) {
    if (!timeStr || typeof timeStr !== "string" || !/^\d{2}:\d{2}$/.test(timeStr)) {
      return 9 * 60;
    }
    const [h, m] = timeStr.split(":").map(Number);
    return Math.min(23 * 60 + 59, Math.max(0, h * 60 + m));
  }

  function formatMinutesToTime(totalMins) {
    const normalized = ((totalMins % (24 * 60)) + 24 * 60) % (24 * 60);
    const h = String(Math.floor(normalized / 60)).padStart(2, "0");
    const m = String(normalized % 60).padStart(2, "0");
    return `${h}:${m}`;
  }

  /**
   * Recalculates startTime and endTime sequentially for daily sessions.
   */
  function recalculateDailyTimetable(sessions, startTimeStr = "09:00") {
    let cursor = parseTimeToMinutes(startTimeStr);
    return sessions.map((sess, idx) => {
      const studyMinutes = Math.max(5, Math.round(Number(sess.studyMinutes) || 0));
      const isLast = idx === sessions.length - 1;
      const breakMinutes = isLast ? 0 : Math.max(0, Math.round(Number(sess.breakMinutes) || 0));
      const startTime = formatMinutesToTime(cursor);
      const endTime = formatMinutesToTime(cursor + studyMinutes);
      cursor += studyMinutes + breakMinutes;
      return {
        ...sess,
        studyMinutes,
        breakMinutes,
        startTime,
        endTime
      };
    });
  }

  /**
   * Generates a daily study timetable strictly within `availableMinutes`
   * considering priority, lower confidence, less study time, and upcoming exams.
   */
  function generateDailySchedule({
    date,
    availableMinutes,
    startTime = "09:00",
    sessionDuration = 45,
    breakDuration = 10,
    subjectConfigs = [],
    allEntries = [],
    exams = []
  }) {
    const cleanAvailable = Math.max(10, Math.round(Number(availableMinutes) || 0));
    const cleanSession = Math.max(10, Math.min(cleanAvailable, Math.round(Number(sessionDuration) || 45)));
    const cleanBreak = Math.max(0, Math.round(Number(breakDuration) || 0));
    const planDate = date || Storage.toLocalISODate();

    if (!subjectConfigs.length) {
      return { sessions: [], recommendations: [] };
    }

    const breakdown = getSubjectBreakdown(allEntries);
    const breakdownMap = new Map(breakdown.map((b) => [b.subject.toLowerCase(), b]));
    const maxLoggedMinutes = breakdown.reduce((m, b) => Math.max(m, b.totalMinutes), 0);

    const priorityWeights = { high: 35, medium: 20, low: 10 };

    // Map existing exams by lowercase subject
    const examsBySubject = new Map();
    for (const ex of exams) {
      const key = ex.subject.trim().toLowerCase();
      const daysUntil = Storage.daysBetween(planDate, ex.date);
      if (daysUntil >= 0) {
        const existing = examsBySubject.get(key);
        if (!existing || daysUntil < existing.daysUntil) {
          examsBySubject.set(key, { ...ex, daysUntil });
        }
      }
    }

    const scored = subjectConfigs.map((cfg) => {
      const key = cfg.subject.trim().toLowerCase();
      const stats = breakdownMap.get(key) || null;
      const priority = cfg.priority || "medium";
      let score = priorityWeights[priority] || 20;
      const reasons = [];

      if (priority === "high") reasons.push("high priority");

      // Lower confidence -> higher weight
      if (stats) {
        score += (5 - stats.avgConfidence) * 14;
        if (stats.avgConfidence < 3) {
          reasons.push(`low confidence (${stats.avgConfidence}/5)`);
        }
        // Less study time relative to max -> higher weight
        if (maxLoggedMinutes > 0 && stats.totalMinutes < maxLoggedMinutes * 0.65) {
          score += 14;
          reasons.push(`less study time (${formatMinutes(stats.totalMinutes)} logged)`);
        }
      } else {
        score += 18;
        reasons.push("no logged sessions yet");
      }

      // Exam date from subject input or saved exams
      let examDays = null;
      let examTitle = "";
      if (cfg.examDate) {
        const diff = Storage.daysBetween(planDate, cfg.examDate);
        if (diff >= 0) {
          examDays = diff;
          examTitle = "upcoming exam";
        }
      }
      const savedExam = examsBySubject.get(key);
      if (savedExam && (examDays === null || savedExam.daysUntil < examDays)) {
        examDays = savedExam.daysUntil;
        examTitle = savedExam.title;
      }

      if (examDays !== null && examDays <= 14) {
        score += Math.max(10, (15 - examDays) * 4);
        reasons.push(
          examDays === 0 ? `${examTitle} today` : `${examTitle} in ${examDays} day${examDays === 1 ? "" : "s"}`
        );
      }

      return {
        subject: cfg.subject.trim(),
        priority,
        score,
        avgConfidence: stats ? stats.avgConfidence : null,
        totalLoggedMinutes: stats ? stats.totalMinutes : 0,
        examDays,
        examTitle,
        reason: reasons.length
          ? reasons.slice(0, 2).map((r, i) => (i === 0 ? r.charAt(0).toUpperCase() + r.slice(1) : r)).join(" · ")
          : "Balanced daily study block"
      };
    });

    scored.sort((a, b) => b.score - a.score);

    // Allocate sessions strictly within cleanAvailable
    const rawSessions = [];
    let usedMinutes = 0;
    let pointer = 0;

    // First pass: give each subject a slot if time permits, then loop by score
    while (usedMinutes < cleanAvailable && rawSessions.length < 16) {
      const target = scored[pointer % scored.length];
      const needsBreakBefore = rawSessions.length > 0 ? cleanBreak : 0;
      const remainingAfterBreak = cleanAvailable - usedMinutes - needsBreakBefore;

      if (remainingAfterBreak < 10) {
        break;
      }

      const studyMins = Math.min(cleanSession, remainingAfterBreak);
      if (rawSessions.length > 0) {
        rawSessions[rawSessions.length - 1].breakMinutes = cleanBreak;
        usedMinutes += cleanBreak;
      }

      rawSessions.push({
        id: `dsess_${Date.now()}_${rawSessions.length}_${Math.random().toString(36).slice(2, 6)}`,
        subject: target.subject,
        studyMinutes: studyMins,
        breakMinutes: 0,
        priority: target.priority,
        reason: target.reason,
        completed: false
      });

      usedMinutes += studyMins;
      pointer += 1;
    }

    const sessions = recalculateDailyTimetable(rawSessions, startTime);
    const recommendations = generateDailyRecommendations({
      availableMinutes: cleanAvailable,
      scoredSubjects: scored,
      sessions
    });

    return { sessions, recommendations };
  }

  /**
   * Rule-based local recommendations for Smart Daily Planner.
   */
  function generateDailyRecommendations({ availableMinutes, scoredSubjects, sessions }) {
    const recs = [];

    // 1. Low confidence subjects
    const lowConf = scoredSubjects.filter((s) => s.avgConfidence !== null && s.avgConfidence < 3);
    if (lowConf.length > 0) {
      const top = lowConf[0];
      recs.push({
        type: "warning",
        title: `Give ${top.subject} more revision time`,
        description: `Its recorded confidence rating is low (${top.avgConfidence}/5). Focus on active recall and practice problems.`
      });
    }

    // 2. Upcoming exam
    const urgentExam = scoredSubjects
      .filter((s) => s.examDays !== null && s.examDays <= 10)
      .sort((a, b) => a.examDays - b.examDays)[0];
    if (urgentExam) {
      recs.push({
        type: "info",
        title: `Consider revising ${urgentExam.subject} before the upcoming examination`,
        description:
          urgentExam.examDays === 0
            ? `${urgentExam.examTitle} is scheduled for today.`
            : `${urgentExam.examTitle} is in ${urgentExam.examDays} day${urgentExam.examDays === 1 ? "" : "s"}.`
      });
    }

    // 3. Limited study time
    if (availableMinutes <= 90) {
      recs.push({
        type: "danger",
        title: `You have limited study time today (${availableMinutes} min)`,
        description: "Prioritize high-priority and low-confidence subjects first, and keep breaks short."
      });
    }

    // 4. Less study time imbalance
    const leastStudied = scoredSubjects
      .filter((s) => s.totalLoggedMinutes > 0)
      .sort((a, b) => a.totalLoggedMinutes - b.totalLoggedMinutes)[0];
    if (leastStudied && recs.length < 3) {
      recs.push({
        type: "info",
        title: `Balance your time with ${leastStudied.subject}`,
        description: `${leastStudied.subject} has only ${formatMinutes(leastStudied.totalLoggedMinutes)} logged so far.`
      });
    }

    if (recs.length === 0 && sessions.length > 0) {
      recs.push({
        type: "success",
        title: "Balanced daily timetable ready",
        description: `Scheduled ${sessions.length} focused session${sessions.length === 1 ? "" : "s"} within your ${availableMinutes}-minute window.`
      });
    }

    return recs.slice(0, 4);
  }

  return {
    formatMinutes,
    minutesToHours,
    getLast7DaysEntries,
    filterEntries,
    getSubjectBreakdown,
    getWeakestSubject,
    getDailyTrend,
    getDailyTrend7Days,
    getStudyConsistency,
    getStudyStreak,
    generateSmartAlerts,
    getRevisionReminders,
    generateLocalCoachRecommendations,
    generate7DayStudyPlan,
    recalculateDailyTimetable,
    generateDailySchedule
  };
})();
