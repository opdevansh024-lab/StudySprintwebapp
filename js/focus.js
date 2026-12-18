/* Focus timer controller. Time is measured in milliseconds against the wall clock. */
const FocusTimer = (() => {
  const defaults = { focus: 25, short: 5, long: 15 };
  const $ = id => document.getElementById(id);
  const makeId = () => 'focus_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  const names = { focus: 'Focus', short: 'Short break', long: 'Long break' };
  let state, prefs, interval = null, callbacks, lastSecond = null;
  const circumference = 2 * Math.PI * 98;

  function fresh(mode, seconds) {
    const totalMs = seconds * 1000;
    return { id: makeId(), mode, totalMs, remainingMs: totalMs, endTimeMs: null, running: false,
      subject: '', autoLog: true, planId: null, completed: false };
  }
  function save() { Storage.saveTimerState(state); }
  function stop() { if (interval !== null) clearInterval(interval); interval = null; }
  function remaining() { return state.running ? Math.max(0, state.endTimeMs - Date.now()) : state.remainingMs; }
  function render() {
    const ms = remaining();
    const seconds = Math.ceil(ms / 1000);
    if (seconds !== lastSecond) {
      $('timer-display').textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
      $('timer-ring-progress').style.strokeDashoffset = String(circumference * (1 - Math.min(1, ms / state.totalMs)));
      lastSecond = seconds;
    }
    $('timer-ring-wrapper').classList.toggle('running', state.running);
    $('timer-ring-wrapper').classList.toggle('break-mode', state.mode !== 'focus');
    $('timer-start-btn').disabled = state.running;
    $('timer-start-btn').textContent = !state.running && ms < state.totalMs && !state.completed ? 'Resume' : 'Start';
    $('timer-pause-btn').disabled = !state.running;
    $('timer-status').textContent = names[state.mode] + (state.running ? ' in progress' : ms < state.totalMs ? ' paused' : ' ready');
    document.querySelectorAll('.preset-btn').forEach(b => {
      const presetMinutes = b.dataset.mode === 'focus' && Number(b.dataset.minutes) !== 25 ? Number(b.dataset.minutes) : prefs.durations[b.dataset.mode];
      const active = b.dataset.mode === state.mode && presetMinutes * 1000 * 60 === state.totalMs &&
        (Number(b.dataset.minutes) === 25 || b.dataset.mode !== 'focus' || Number(b.dataset.minutes) !== prefs.durations.focus);
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  function syncInputs() {
    $('timer-subject').value = state.subject;
    $('timer-autolog-checkbox').checked = state.autoLog;
    lastSecond = null;
    render();
  }
  function logRecord(record) {
    const entry = Storage.addEntry({ date: Storage.toLocalISODate(new Date(record.completedAt)),
      subject: record.subject || 'General Study', minutes: record.minutes, confidence: 4,
      notes: 'Logged from Focus Mode.', focusSessionId: record.id });
    if (record.planId && Storage.getPlan().some(p => p.id === record.planId)) {
      Storage.updatePlanItem(record.planId, { completed: true, completedAt: record.completedAt, loggedEntryId: entry.id });
    }
    return entry;
  }
  function insights() {
    const rows = Storage.getFocusHistory().slice().sort((a, b) => b.completedAt - a.completedAt);
    const today = Storage.toLocalISODate();
    const first = Storage.getOffsetDateISO(-6);
    const dateOf = r => Storage.toLocalISODate(new Date(r.completedAt));
    const sum = list => list.reduce((n, r) => n + r.minutes, 0);
    $('focus-count').textContent = rows.length;
    $('focus-today').textContent = sum(rows.filter(r => dateOf(r) === today)) + 'm';
    $('focus-week').textContent = sum(rows.filter(r => dateOf(r) >= first && dateOf(r) <= today)) + 'm';
    const list = $('focus-history');
    list.replaceChildren();
    if (!rows.length) { const p = document.createElement('p'); p.textContent = 'Completed focus sessions will appear here.'; list.append(p); return; }
    const loggedIds = new Set(Storage.getEntries().map(e => e.focusSessionId).filter(Boolean));
    rows.forEach(r => {
      const row = document.createElement('div'); row.className = 'focus-history-row';
      const label = document.createElement('span');
      label.textContent = (r.subject || 'General Study') + ' · ' + r.minutes + 'm · ' + new Date(r.completedAt).toLocaleDateString();
      row.append(label);
      const logged = loggedIds.has(r.id);
      if (!logged) {
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'focus-button'; btn.textContent = 'Log';
        btn.addEventListener('click', () => { logRecord(r); insights(); callbacks.refreshAllViews(); callbacks.showToast('Focus session logged.'); });
        row.append(btn);
      } else { const tag = document.createElement('small'); tag.textContent = 'Logged'; row.append(tag); }
      list.append(row);
    });
  }
  function nextMode(mode) {
    if (mode !== 'focus') return 'focus';
    const count = Storage.getFocusHistory().length;
    return count > 0 && count % 4 === 0 ? 'long' : 'short';
  }
  function notify(message) {
    callbacks.showToast(message);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('StudySprint', { body: message }); } catch (_) { /* In-app notice remains available. */ }
    }
  }
  function complete() {
    if (!state.running || state.completed) return;
    const finished = { ...state };
    stop();
    state.running = false; state.completed = true; state.remainingMs = 0; state.endTimeMs = null;
    // Keep the running timestamp on disk until the idempotent writes finish.
    if (finished.mode === 'focus') {
      const rows = Storage.getFocusHistory();
      const record = rows.find(r => r.id === finished.id) || { id: finished.id, subject: finished.subject.trim() || 'General Study',
        minutes: Math.round(finished.totalMs / 60000), completedAt: finished.endTimeMs, planId: finished.planId };
      if (!rows.some(r => r.id === record.id)) { rows.push(record); Storage.saveFocusHistory(rows); }
      if (finished.autoLog) logRecord(record);
    }
    const mode = nextMode(finished.mode);
    const subject = finished.subject;
    state = fresh(mode, prefs.durations[mode] * 60);
    state.subject = subject; state.autoLog = finished.autoLog;
    save(); syncInputs(); insights();
    notify(names[finished.mode] + ' complete. ' + names[mode] + ' is ready.');
    callbacks.refreshAllViews();
  }
  function tick() {
    if (!state.running) return;
    if (remaining() <= 0) complete(); else render();
  }
  function runLoop() { stop(); interval = setInterval(tick, 200); }
  function select(mode, seconds) {
    stop();
    const subject = state.subject, autoLog = state.autoLog;
    state = fresh(mode, seconds);
    state.subject = subject; state.autoLog = autoLog;
    save(); syncInputs();
  }
  function reload() {
    stop();
    FocusScene.reload();
    const savedPrefs = Storage.getFocusPrefs() || {};
    prefs = { ...savedPrefs, durations: { ...defaults, ...(savedPrefs.durations || {}) } };
    Object.keys(defaults).forEach(k => { if (!Number.isInteger(prefs.durations[k]) || prefs.durations[k] < 1 || prefs.durations[k] > 180) prefs.durations[k] = defaults[k]; });
    const saved = Storage.getTimerState();
    if (saved && typeof saved === 'object') {
      if (Number.isFinite(saved.totalMs) && saved.totalMs > 0 && names[saved.mode]) {
        state = { ...fresh(saved.mode, saved.totalMs / 1000), ...saved };
      } else if (Number(saved.totalSeconds) > 0) {
        const mode = saved.mode === 'break' ? (saved.totalSeconds >= 900 ? 'long' : 'short') : 'focus';
        state = { ...fresh(mode, Number(saved.totalSeconds)), remainingMs: Math.max(0, Number(saved.remainingSeconds) || 0) * 1000,
          running: Boolean(saved.isRunning && saved.endTimeMs), endTimeMs: saved.endTimeMs || null,
          subject: String(saved.subject || ''), autoLog: Boolean(saved.autoLog), planId: saved.activePlanTimerId || null };
      }
    }
    if (!saved || !state) state = fresh('focus', prefs.durations.focus * 60);
    syncInputs(); insights();
    if (state.running) { if (remaining() <= 0) complete(); else runLoop(); }
  }
  function setAmbient(enabled) {
    document.body.classList.toggle('ambient-focus', enabled);
    $('timer-ambient-btn').setAttribute('aria-pressed', String(enabled));
    $('timer-ambient-label').textContent = enabled ? 'Exit expanded view' : 'Expand view';
  }
  function init(opts) {
    callbacks = opts;
    $('timer-start-btn').addEventListener('click', () => {
      if (state.running) return;
      if (state.remainingMs <= 0 || state.completed) select(state.mode, state.totalMs / 1000);
      state.running = true; state.endTimeMs = Date.now() + state.remainingMs;
      save(); render(); runLoop();
    });
    $('timer-pause-btn').addEventListener('click', () => {
      if (!state.running) return;
      const left = remaining();
      if (!left) { complete(); return; }
      stop(); state.remainingMs = left; state.running = false; state.endTimeMs = null; save(); render();
    });
    $('timer-reset-btn').addEventListener('click', () => select(state.mode, state.totalMs / 1000));
    $('timer-skip-btn').addEventListener('click', () => { select(nextMode(state.mode), prefs.durations[nextMode(state.mode)] * 60); callbacks.showToast('Session skipped.'); });
    document.querySelectorAll('.preset-btn').forEach(b => b.addEventListener('click', () => {
      const mode = b.dataset.mode, minutes = Number(b.dataset.minutes);
      const duration = mode === 'focus' && minutes !== 25 ? minutes : prefs.durations[mode];
      select(mode, duration * 60);
    }));
    $('timer-set-custom-btn').addEventListener('click', () => {
      const minutes = Number($('timer-custom-minutes').value);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) { callbacks.showToast('Enter a whole number from 1 to 180.'); return; }
      prefs.durations[state.mode] = minutes;
      Storage.saveFocusPrefs({ ...Storage.getFocusPrefs(), durations: prefs.durations });
      select(state.mode, minutes * 60);
    });
    $('timer-subject').addEventListener('input', e => { state.subject = e.target.value.trim().slice(0, 60); save(); });
    $('timer-autolog-checkbox').addEventListener('change', e => { state.autoLog = e.target.checked; save(); });
    $('timer-log-btn').addEventListener('click', () => {
      if (state.mode !== 'focus') { callbacks.showToast('Only focus time can be logged.'); return; }
      const elapsed = state.totalMs - remaining();
      if (state.running && remaining() <= 0) { complete(); return; }
      if (elapsed < 30000) { callbacks.showToast('Run focus for at least 30 seconds before logging.'); return; }
      const record = { id: state.id, subject: state.subject, minutes: Math.max(1, Math.round(elapsed / 60000)), completedAt: Date.now(), planId: state.planId };
      logRecord(record); select('focus', state.totalMs / 1000); insights(); callbacks.refreshAllViews(); callbacks.showToast('Elapsed focus logged.');
    });
    $('timer-ambient-btn').addEventListener('click', () => setAmbient(!document.body.classList.contains('ambient-focus')));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('ambient-focus')) setAmbient(false); });
    $('timer-notify-btn').addEventListener('click', async () => {
      if (!('Notification' in window)) { callbacks.showToast('Browser notifications are unavailable.'); return; }
      try { const permission = await Notification.requestPermission(); callbacks.showToast(permission === 'granted' ? 'Notifications enabled.' : 'Notifications unavailable. In-app alerts remain on.'); }
      catch (_) { callbacks.showToast('Notifications unavailable.'); }
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    window.addEventListener('storage', e => {
      if (e.key === 'studysprint_timer_v1') reload();
      if (e.key === 'studysprint_focus_history_v1' || e.key === 'studysprint_entries_v1') insights();
    });
    FocusScene.init();
    reload();
  }
  function fromPlan(item) {
    select('focus', Math.max(1, Number(item.minutes)) * 60);
    state.subject = item.subject; state.planId = item.id; save(); syncInputs();
  }
  return { init, reload, fromPlan, setAmbient, refreshInsights: insights };
})();
