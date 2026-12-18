const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');

function fixture() {
  let now = new Date(2026, 11, 18, 12).getTime();
  class Clock extends Date { static now() { return now; } }
  const data = new Map(), elements = new Map(), timers = new Map(), events = {};
  class Element {
    constructor() {
      this.listeners = {}; this.style = {}; this.dataset = {}; this.value = ''; this.checked = false;
      this.classList = { toggle() {}, add() {}, remove() {}, contains() { return false; } };
    }
    addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
    fire(name, event = {}) { for (const fn of this.listeners[name] || []) fn({ target: this, ...event }); }
    setAttribute() {} append() {} replaceChildren() {}
  }
  const get = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  const presets = [['focus',25],['short',5],['long',15],['focus',45],['focus',60]].map(([mode,minutes]) => {
    const e = new Element(); e.dataset = { mode, minutes: String(minutes) }; return e;
  });
  const context = vm.createContext({
    Date: Clock, Math, console,
    localStorage: { getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,String(v)), removeItem: k => data.delete(k) },
    document: { getElementById: get, querySelectorAll: () => presets, createElement: () => new Element(),
      body: new Element(), addEventListener() {}, hidden: false },
    window: { addEventListener: (n,fn) => { events[n] = fn; } },
    FocusScene: { init() {}, reload() {} },
    setInterval: fn => { const id = timers.size + 1; timers.set(id,fn); return id; },
    clearInterval: id => timers.delete(id)
  });
  for (const file of ['storage.js','analytics.js','focus.js']) {
    vm.runInContext(fs.readFileSync(path.join(root,'js',file),'utf8'),context,{ filename: file });
  }
  const api = vm.runInContext('({ Storage, Analytics, FocusTimer })',context);
  const notices = [];
  api.FocusTimer.init({ showToast: m => notices.push(m), refreshAllViews() {} });
  return { ...api, get, presets, data, timers, notices, advance(ms) { now += ms; for (const fn of [...timers.values()]) fn(); } };
}

test('pause, resume, reset, skip and wall-clock accuracy', () => {
  const f = fixture();
  f.get('timer-start-btn').fire('click'); f.advance(12345);
  assert.equal(f.get('timer-display').textContent, '24:48');
  f.get('timer-pause-btn').fire('click'); f.advance(60000);
  assert.equal(f.get('timer-display').textContent, '24:48');
  f.get('timer-start-btn').fire('click'); f.advance(1000);
  assert.equal(f.get('timer-display').textContent, '24:47');
  f.get('timer-reset-btn').fire('click'); assert.equal(f.get('timer-display').textContent,'25:00');
  f.get('timer-skip-btn').fire('click'); assert.equal(f.get('timer-display').textContent,'05:00');
  assert.equal(f.Storage.getFocusHistory().length,0); assert.equal(f.timers.size,0);
});
test('custom completion, reload, idempotent log and break transition', () => {
  const f = fixture();
  f.get('timer-custom-minutes').value = '1'; f.get('timer-set-custom-btn').fire('click');
  f.get('timer-subject').value = 'Math'; f.get('timer-subject').fire('input');
  f.get('timer-start-btn').fire('click'); f.advance(20000); f.FocusTimer.reload();
  assert.equal(f.get('timer-display').textContent,'00:40');
  f.advance(40000);
  assert.equal(f.Storage.getFocusHistory().length,1);
  assert.equal(f.Storage.getEntries().length,1);
  assert.equal(f.get('timer-display').textContent,'05:00');
  f.FocusTimer.reload(); assert.equal(f.Storage.getEntries().length,1);
  const r = f.Storage.getFocusHistory()[0];
  f.Storage.addEntry({ date: f.Storage.toLocalISODate(), subject:'Math', minutes:1, confidence:4, focusSessionId:r.id });
  assert.equal(f.Storage.getEntries().length,1);
  f.get('timer-start-btn').fire('click'); f.advance(300000);
  assert.equal(f.get('timer-display').textContent,'01:00');
  assert.equal(f.Storage.getEntries().length,1);
});
test('fourth focus offers long break and plan logging links record', () => {
  const f = fixture();
  const plan = f.Storage.addPlanItem({ date:f.Storage.toLocalISODate(), subject:'Physics', minutes:1 });
  for (let i=0;i<4;i++) {
    f.FocusTimer.fromPlan(plan); f.get('timer-start-btn').fire('click'); f.advance(60000);
  }
  assert.equal(f.Storage.getFocusHistory().length,4);
  assert.equal(f.get('timer-display').textContent,'15:00');
  assert.equal(f.Storage.getPlan()[0].completed,true);
  assert.ok(f.Storage.getPlan()[0].loggedEntryId);
});
test('study CRUD, filters, weekly dates, analytics and backup round trip', () => {
  const { Storage:s, Analytics:a } = fixture();
  const first = s.addEntry({ date:s.getOffsetDateISO(-1), subject:'Math', minutes:30, confidence:2, notes:'algebra' });
  const second = s.addEntry({ date:s.toLocalISODate(), subject:'Physics', minutes:60, confidence:4 });
  assert.equal(a.filterEntries(s.getEntries(),{search:'algebra'}).length,1);
  assert.equal(a.filterEntries(s.getEntries(),{subject:'Physics',exactDate:s.toLocalISODate()}).length,1);
  assert.equal(a.getLast7DaysEntries(s.getEntries()).reduce((n,e)=>n+e.minutes,0),90);
  assert.equal(a.getWeakestSubject(s.getEntries()).subject,'Math');
  assert.equal(a.getStudyStreak(s.getEntries()).current,2);
  assert.ok(a.generateSmartAlerts(s.getEntries(),15).length);
  s.updateEntry(first.id,{date:first.date,subject:'Math',minutes:45,confidence:3,notes:'updated'});
  assert.equal(s.getEntries().find(e=>e.id===first.id).minutes,45);
  const backup = s.validateImportPayload(s.exportAllData()); assert.equal(backup.valid,true);
  s.deleteEntry(second.id); assert.equal(s.getEntries().length,1);
  s.importAllData(backup.normalized); assert.equal(s.getEntries().length,2);
});
test('legacy timer state migrates and invalid dates are rejected on import', () => {
  const f = fixture();
  f.Storage.saveTimerState({ totalSeconds:1500, remainingSeconds:1200, mode:'focus', isRunning:false, subject:'History' });
  f.FocusTimer.reload(); assert.equal(f.get('timer-display').textContent,'20:00');
  assert.equal(f.Storage.validateImportPayload({entries:[{date:'2026-02-30',subject:'Math',minutes:5,confidence:3}]}).valid,false);
});
test('manual logging and disabled auto-log do not duplicate study entries', () => {
  const f = fixture();
  f.get('timer-autolog-checkbox').checked = false;
  f.get('timer-autolog-checkbox').fire('change');
  f.get('timer-custom-minutes').value = '1'; f.get('timer-set-custom-btn').fire('click');
  f.get('timer-start-btn').fire('click'); f.advance(60000);
  assert.equal(f.Storage.getFocusHistory().length,1);
  assert.equal(f.Storage.getEntries().length,0);
  f.get('timer-skip-btn').fire('click');
  f.get('timer-start-btn').fire('click'); f.advance(31000);
  f.get('timer-log-btn').fire('click'); f.get('timer-log-btn').fire('click');
  assert.equal(f.Storage.getEntries().length,1);
});
