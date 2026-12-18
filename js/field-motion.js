/* Short, one-time spring entrance. No animation runs for reduced-motion users. */
const FocusMotion = (() => {
  let generation = 0;
  function play() {
    const gen = ++generation;
    const nodes = Array.from(document.querySelectorAll('#focus-stage [data-rise]'));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rest = el => { el.style.transform = ''; el.style.opacity = '1'; el.style.willChange = ''; };
    nodes.forEach(el => {
      if (reduced) { rest(el); return; }
      let x = 14, v = 0, last = null;
      el.style.opacity = '0'; el.style.transform = 'translate3d(0,14px,0)';
      const frame = now => {
        if (gen !== generation) return;
        if (last === null) last = now;
        const dt = Math.min((now-last)/1000, 0.064); last = now;
        const steps = Math.max(1,Math.ceil(dt*240)), h = dt/steps;
        for (let i=0;i<steps;i++) { const a = -220*x-26*v; v += a*h; x += v*h; }
        el.style.transform = 'translate3d(0,'+x.toFixed(3)+'px,0)';
        el.style.opacity = String(Math.max(0,Math.min(1,1-x/14)));
        if (Math.abs(x)<0.01 && Math.abs(v)<0.01) rest(el); else requestAnimationFrame(frame);
      };
      setTimeout(() => { if (gen === generation) requestAnimationFrame(frame); }, (Number(el.dataset.rise)||0)*45);
    });
  }
  document.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== 'r') return;
    if (event.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (document.querySelector('#section-timer.active')) play();
  });
  return { play };
})();
