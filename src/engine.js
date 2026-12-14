// Stockfish (WebAssembly, falls back to asm.js) running in a Web Worker.
let worker = null, ready = null, kind = '';
let listener = null;
const queue = [];
let running = null;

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
      if (line.startsWith('uciok')) {
        clearTimeout(timer);
        w.onmessage = (ev) => listener && listener(String(ev.data));
        w.onerror = null;
        resolve(w);
      }
    };
    w.postMessage('uci');
  });
}

export function engineReady() {
  if (!ready) {
    ready = (async () => {
      const wasm = SF_BASE() + 'stockfish-19-lite-single.wasm';
      try { worker = await spawn('stockfish-19-lite-single.js', '#' + encodeURIComponent(wasm), 9000); kind = 'Stockfish 19 (fast)'; }
      catch (e) { worker = await spawn('stockfish-19-asm.js'); kind = 'Stockfish 19 (compatibility mode)'; }
      worker.postMessage('setoption name Hash value 32');
      worker.postMessage('isready');
      return worker;
    })();
  }
  return ready;
}
export const engineKind = () => kind;

function parseInfo(line, turn) {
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

function next() {
  if (running || !queue.length) return;
  const job = queue.shift();
  if (job.cancelled) { job.resolve(null); next(); return; }
  running = job;
  const lines = [];
  listener = (line) => {
    if (line.startsWith('info') && line.includes(' pv ')) {
      const o = parseInfo(line);
      if (o.bound || !o.pv) return;
      lines[(o.multipv || 1) - 1] = o;
      if (job.onInfo) job.onInfo(lines.filter(Boolean));
    } else if (line.startsWith('bestmove')) {
      running = null;
      const best = line.split(' ')[1];
      const res = lines.filter(Boolean).map(l => ({ move: l.pv[0], cp: l.cp, mate: l.mate, pv: l.pv, depth: l.depth }));
      job.resolve(job.cancelled ? null : { best, lines: res });
      next();
    }
  };
  const w = worker;
  w.postMessage('setoption name MultiPV value ' + (job.multipv || 1));
  w.postMessage('position fen ' + job.fen + (job.moves && job.moves.length ? ' moves ' + job.moves.join(' ') : ''));
  const go = job.movetime ? `go movetime ${job.movetime}` : job.nodes ? `go nodes ${job.nodes}` : `go depth ${Math.min(job.depth || 12, kind.includes('compat') ? 10 : 99)}`;
  w.postMessage(go);
}

// analyse(fen, {depth, movetime, multipv, tag}) -> {best, lines:[{move, cp, mate, pv}]} (scores from side to move)
export async function analyse(fen, opts = {}) {
  await engineReady();
  return new Promise((resolve) => {
    const job = { fen, ...opts, resolve };
    if (opts.urgent) queue.unshift(job); else queue.push(job);
    next();
  });
}

// Cancel queued (and stop running) jobs with this tag.
export function cancel(tag) {
  for (const j of queue) if (!tag || j.tag === tag) j.cancelled = true;
  if (running && (!tag || running.tag === tag)) { running.cancelled = true; worker && worker.postMessage('stop'); }
}

export function newGame() { if (worker) { worker.postMessage('ucinewgame'); worker.postMessage('isready'); } }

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
