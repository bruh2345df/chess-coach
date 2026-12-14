export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, ms = 2600) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('on'), ms);
}

// In-page dialog (alert/confirm are blocked in the viewer).
export function dialog(html, buttons = [{ label: 'OK', value: true, primary: true }]) {
  return new Promise(resolve => {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">${html}<div class="row end">${buttons.map((b, i) =>
      `<button class="btn ${b.primary ? '' : 'ghost'}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(d);
    d.querySelector('button.btn:not(.ghost)')?.focus();
    d.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      d.remove();
      resolve(buttons[+b.dataset.i].value);
    });
  });
}

let actx = null;
export function sound(kind) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    const f = { move: 520, capture: 330, check: 760, good: 880, bad: 200 }[kind] || 500;
    o.type = kind === 'bad' ? 'sawtooth' : 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, actx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (kind === 'good' ? 0.25 : 0.12));
    o.connect(g); g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.3);
  } catch (e) {}
}

export function bar(pct, cls = '') {
  return `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i></div>`;
}

// Simple SVG line chart drawn to its width
export function lineChart(el, pts, { h = 160, color = 'var(--acc)', min, max, label = v => Math.round(v), zero } = {}) {
  const draw = () => {
    const w = el.clientWidth || 300;
    if (!pts.length) { el.innerHTML = '<p class="muted">No data yet.</p>'; return; }
    const ys = pts.map(p => p[1]);
    const lo = min ?? Math.min(...ys) - 20, hi = max ?? Math.max(...ys) + 20;
    const X = i => 30 + (w - 40) * (pts.length === 1 ? 0.5 : i / (pts.length - 1));
    const Y = v => 10 + (h - 30) * (1 - (v - lo) / ((hi - lo) || 1));
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
    const zl = zero !== undefined ? `<line x1="30" x2="${w - 10}" y1="${Y(zero)}" y2="${Y(zero)}" class="axis"/>` : '';
    el.innerHTML = `<svg width="${w}" height="${h}" class="chart">${zl}
      <text x="2" y="${Y(hi) + 4}" class="lbl">${label(hi)}</text><text x="2" y="${Y(lo)}" class="lbl">${label(lo)}</text>
      <path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="${X(pts.length - 1)}" cy="${Y(ys[ys.length - 1])}" r="4" fill="${color}"/></svg>`;
  };
  const ro = new ResizeObserver(draw); ro.observe(el);
  draw();
  return ro;
}
