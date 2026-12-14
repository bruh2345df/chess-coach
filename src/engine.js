// Stockfish running in Web Workers. A light engine for play/puzzles, and an optional
// full-strength engine for game review.
const SF_BASE = () => new URL('engine/', location.href).href;

function spawn(file, hash = '', ms = 20000) {
  return new Promise((resolve, reject) => {
    let w, url;
    try {
      const src = `importScripts(${JSON.stringify(SF_BASE() + file)});`;
      url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      w = new Worker(url + hash);
    } catch (e) { reject(e); return; }
    const fail = (e) => { clearTimeout(timer); try { w.terminate(); } catch (x) {} reject(e); };
    const timer = setTimeout(() => fail(new Error('timeout')), ms);
    w.onerror = (e) => fail(e);
    w.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : '';
      if (line.startsWith('uciok')) { clearTimeout(timer); w.onerror = null; resolve(w); }
    };
    w.postMessage('uci');
  });
}

function parseInfo(line) {
  const t = line.split(' ');
  const o = {};
  for (let i = 0; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') o.depth = +t[++i];
    else if (k === 'multipv') o.multipv = +t[++i];
    else if (k === 'score') { const typ = t[++i]; const v = +t[++i]; if (typ === 'cp') o.cp = v; else o.mate = v; if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') o.bound = true; }
    else if (k === 'pv') { o.pv = t.slice(i + 1); break; }
  }
  return o;
}

function makeEngine(load) {
  const E = { worker: null, ready: null, kind: '', queue: [], running: null, listener: null };
  E.start = () => {
    if (!E.ready) E.ready = (async () => {
      const { w, kind, hash } = await load();
      E.worker = w; E.kind = kind;
      w.onmessage = (ev) => E.listener && E.listener(String(ev.data));
      w.postMessage(`setoption name Hash value ${hash || 32}`);
      w.postMessage('isready');
      return w;
    })();
    return E.ready;
  };
  E.next = () => {
    if (E.running || !E.queue.length) return;
    const job = E.queue.shift();
    if (job.cancelled) { job.resolve(null); E.next(); return; }
    E.running = job;
    const lines = [];
    E.listener = (line) => {
      if (line.startsWith('info') && line.includes(' pv ')) {
        const o = parseInfo(line);
        if (o.bound || !o.pv) return;
        lines[(o.multipv || 1) - 1] = o;
        if (job.onInfo) job.onInfo(lines.filter(Boolean));
      } else if (line.startsWith('bestmove')) {
        E.running = null;
        const best = line.split(' ')[1];
        const res = lines.filter(Boolean).map(l => ({ move: l.pv[0], cp: l.cp, mate: l.mate, pv: l.pv, depth: l.depth }));
        job.resolve(job.cancelled ? null : { best, lines: res });
        E.next();
      }
    };
    const w = E.worker;
    w.postMessage('setoption name MultiPV value ' + (job.multipv || 1));
    w.postMessage('position fen ' + job.fen + (job.moves && job.moves.length ? ' moves ' + job.moves.join(' ') : ''));
    const d = Math.min(job.depth || 12, E.kind.includes('compat') ? 10 : 99);
    w.postMessage(job.movetime ? `go movetime ${job.movetime}` : job.nodes ? `go nodes ${job.nodes}` : `go depth ${d}`);
  };
  E.analyse = async (fen, opts = {}) => {
    await E.start();
    return new Promise((resolve) => {
      const job = { fen, ...opts, resolve };
      if (opts.urgent) E.queue.unshift(job); else E.queue.push(job);
      E.next();
    });
  };
  E.cancel = (tag) => {
    for (const j of E.queue) if (!tag || j.tag === tag) j.cancelled = true;
    if (E.running && (!tag || E.running.tag === tag)) { E.running.cancelled = true; E.worker && E.worker.postMessage('stop'); }
  };
  return E;
}

const light = makeEngine(async () => {
  try {
    const wasm = SF_BASE() + 'stockfish-19-lite-single.wasm';
    return { w: await spawn('stockfish-19-lite-single.js', '#' + encodeURIComponent(wasm), 9000), kind: 'Stockfish 19 lite (fast)' };
  } catch (e) {
    return { w: await spawn('stockfish-19-asm.js'), kind: 'Stockfish 19 (compatibility mode)' };
  }
});

// Full-strength Stockfish (about 95 MB, downloaded once and then cached by the browser).
const strong = makeEngine(async () => {
  const wasm = SF_BASE() + 'stockfish-19-single.wasm';
  return { w: await spawn('stockfish-19-single.js', '#' + encodeURIComponent(wasm), 600000), kind: 'Stockfish 19 full strength', hash: 64 };
});
let strongFailed = false;

export const engineReady = () => light.start();
export const engineKind = () => light.kind;
export const analyse = (fen, opts) => light.analyse(fen, opts);
export function cancel(tag) { light.cancel(tag); strong.cancel(tag); }
export function newGame() { if (light.worker) { light.worker.postMessage('ucinewgame'); light.worker.postMessage('isready'); } }

// For game review: the full engine when switched on in Settings, otherwise the light one.
export async function reviewEngine(useStrong) {
  if (useStrong && !strongFailed) {
    try { await strong.start(); return { analyse: strong.analyse, kind: strong.kind }; }
    catch (e) { strongFailed = true; }
  }
  await light.start();
  return { analyse: light.analyse, kind: light.kind };
}
export const strongLoaded = () => !!strong.worker;

// ---- Score helpers ----
export function scoreCp(line) {
  if (!line) return 0;
  if (line.mate !== undefined && line.mate !== null) return line.mate > 0 ? 10000 - line.mate * 10 : -10000 - line.mate * 10;
  return line.cp || 0;
}
export function winPct(cp) {
  if (cp >= 9000) return 100;
  if (cp <= -9000) return 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
export function fmtScore(line, flip = false) {
  if (!line) return '';
  if (line.mate !== undefined && line.mate !== null) { const m = flip ? -line.mate : line.mate; return (m > 0 ? '#' : '#-') + Math.abs(m); }
  const c = (flip ? -line.cp : line.cp) / 100;
  return (c > 0 ? '+' : '') + c.toFixed(1);
}
