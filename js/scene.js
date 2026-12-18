/* Shared tunnel on application pages, fish video in Focus Timer only. */
const FocusScene = (() => {
  let frame, pause, toggle, motion, video, stage, focus = false, ready = false, pending = 0, point = null;
  const send = message => {
    if (frame?.contentWindow) frame.contentWindow.postMessage({ type: 'focus-scene', ...message }, location.protocol === 'file:' ? '*' : location.origin);
  };
  function update() {
    const stopped = pause.checked || motion.matches || document.hidden;
    toggle.textContent = motion.matches ? 'Reduced motion' : pause.checked ? 'Resume motion' : 'Pause motion';
    toggle.disabled = motion.matches;
    toggle.setAttribute('aria-pressed', String(pause.checked || motion.matches));
    document.getElementById('scene-motion-note').textContent = motion.matches ? 'Reduced motion is enabled by your device.' : 'Fish video in Focus Timer, Vortex Tunnel elsewhere.';
    document.body.classList.toggle('focus-fish-active', focus);
    if (!stopped && !focus && !frame.getAttribute('src')) frame.src = 'tunnel.html?embedded=1';
    if (frame.getAttribute('src')) send({ paused: stopped || focus });
    if (focus && !stopped) {
      if (!video.getAttribute('src')) video.src = 'assets/skylight-fish-swarm-web.mp4';
      video.muted = true;
      video.play()?.catch(() => { /* The poster remains available. */ });
    } else {
      video.pause();
      if (!focus || motion.matches) {
        stage.classList.remove('fish-playing');
        if (video.getAttribute('src')) { video.removeAttribute('src'); video.load(); }
      }
    }
  }
  function save() {
    Storage.saveFocusPrefs({ ...Storage.getFocusPrefs(), scene: 'tunnel', paused: pause.checked });
    update();
  }
  function reload() { pause.checked = Boolean(Storage.getFocusPrefs()?.paused); update(); }
  function init() {
    frame = document.getElementById('tunnel-frame');
    pause = document.getElementById('scene-pause');
    toggle = document.getElementById('global-motion-toggle');
    video = document.getElementById('focus-fish-video');
    stage = document.getElementById('focus-stage');
    motion = matchMedia('(prefers-reduced-motion: reduce)');
    video.addEventListener('playing', () => stage.classList.add('fish-playing'));
    video.addEventListener('error', () => stage.classList.remove('fish-playing'));
    window.addEventListener('message', e => {
      if (e.source !== frame.contentWindow || e.data?.type !== 'focus-tunnel-ready') return;
      ready = true; document.body.classList.add('tunnel-ready'); update();
    });
    pause.addEventListener('change', save);
    toggle.addEventListener('click', () => { pause.checked = !pause.checked; save(); });
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pointermove', e => {
      if (focus || pause.checked || motion.matches || document.hidden) return;
      point = { x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 };
      if (!pending) pending = requestAnimationFrame(() => { pending = 0; if (point) send(point); });
    }, { passive: true });
    window.addEventListener('pointerout', e => { if (!e.relatedTarget) { point = null; send({ leave: true }); } });
    window.addEventListener('scroll', () => {
      if (focus || pause.checked || motion.matches) return;
      const max = document.documentElement.scrollHeight - innerHeight;
      send({ scroll: max > 0 ? scrollY / max : 0 });
    }, { passive: true });
    reload();
  }
  function setVisible(value) {
    if (focus === value) return;
    focus = value;
    if (frame) update();
  }
  return { init, reload, setVisible };
})();
