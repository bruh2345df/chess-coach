// Game import, full engine review, coach mode, and personal puzzles from your mistakes.
import { Chess } from 'chess.js';
import { makeBoard } from './board.js';
import { S, save, logDay, today } from './store.js';
import { esc, toast, dialog, sound } from './ui.js';
import { analyse, cancel, scoreCp, winPct, fmtScore, reviewEngine, strongLoaded } from './engine.js';
import { explainBad, explainGood, hintFor, moveFacts, motifOf, sanOf, sanLine3, VAL, PNAME, MOTIF_NAMES } from './explain.js';
import { openingName, isBook, loadOpenings } from './openings.js';
import { taskProgress } from './daily.js';

export const CLS = {
  brilliant: { name: 'Brilliant', sym: '!!', c: '#1baca6' },
  great: { name: 'Great', sym: '!', c: '#5c8bb0' },
  best: { name: 'Best', sym: '★', c: '#81b64c' },
  excellent: { name: 'Excellent', sym: '✓', c: '#81b64c' },
  good: { name: 'Good', sym: '✓', c: '#77915f' },
  book: { name: 'Book', sym: 'B', c: '#a88865' },
  inaccuracy: { name: 'Inaccuracy', sym: '?!', c: '#e6a23c' },
  mistake: { name: 'Mistake', sym: '?', c: '#e07b39' },
  miss: { name: 'Miss', sym: '×', c: '#d65a5a' },
  blunder: { name: 'Blunder', sym: '??', c: '#c93b3b' },
};
const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const KEY_BAD = ['mistake', 'miss', 'blunder'];

// ---------- PGN import ----------
export function splitPgns(text) {
  const parts = text.replace(/\r/g, '').split(/\n\s*\n(?=\[Event )/);
  return parts.map(s => s.trim()).filter(s => s.length > 10);
}
function header(pgn, k) { const m = pgn.match(new RegExp(`\\[${k} "([^"]*)"\\]`)); return m ? m[1] : ''; }

export function importPgns(text, username) {
  const added = [];
  const uname = (username || S().chesscomUser || '').toLowerCase();
  for (const pgn of splitPgns(text)) {
    const c = new Chess();
    try { c.loadPgn(pgn); } catch (e) { continue; }
    const h = c.history({ verbose: true });
    if (h.length < 4) continue;
    const white = header(pgn, 'White') || 'White', black = header(pgn, 'Black') || 'Black';
    let color = 'white';
    if (uname && black.toLowerCase() === uname) color = 'black';
    else if (uname && white.toLowerCase() !== uname) color = (header(pgn, 'Black').toLowerCase().includes(uname) ? 'black' : 'white');
    const res = header(pgn, 'Result') || '*';
    const my = res === '1/2-1/2' ? 'draw' : res === '*' ? '' : ((res === '1-0') === (color === 'white') ? 'win' : 'loss');
    const link = header(pgn, 'Link') || header(pgn, 'Site');
    const key = white + black + (header(pgn, 'UTCDate') || header(pgn, 'Date')) + (header(pgn, 'UTCTime') || '') + h.length;
    if (S().games.some(g => g.key === key)) continue;
    const g = { id: 'g' + Date.now().toString(36) + added.length, key, pgn: c.pgn(), white, black, color, result: res, my, date: (header(pgn, 'UTCDate') || header(pgn, 'Date') || today()).replace(/\./g, '-'), source: 'import', link: link.startsWith('https://') ? link : '', opening: openingName(h.map(m => m.after)), plies: h.length };
    S().games.push(g); added.push(g);
  }
  if (S().games.length > 400) S().games.splice(0, S().games.length - 400);
  save();
  return added;
}

async function fetchChessCom(user, months = 2) {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`;
  const r0 = await fetch(base);
  if (!r0.ok) throw new Error('not found');
  const arch = await r0.json();
  const urls = (arch.archives || []).slice(-months);
  let text = '';
  for (const u of urls) {
    const j = await (await fetch(u)).json();
    for (const g of j.games || []) if (g.pgn && (g.rules || 'chess') === 'chess') text += g.pgn + '\n\n';
  }
  return text;
}

// ---------- Analysis ----------
function plyList(g) {
  const c = new Chess(); c.loadPgn(g.pgn);
  const h = c.history({ verbose: true });
  return h.map(m => ({ uci: m.from + m.to + (m.promotion || ''), san: m.san, before: m.before, after: m.after, color: m.color, captured: m.captured, piece: m.piece, flags: m.flags }));
}

const white = (cp, turn) => (turn === 'w' ? cp : -cp);

export async function analyseGame(g, onProgress, tag = 'rev') {
  const plies = plyList(g);
  const depth = S().settings.analysisDepth || 16;
  const N = plies.length;
  const ev = [], best = [], pv = [], gap = [];
  const useStrong = !!S().settings.strongEngine;
  if (useStrong && !strongLoaded()) onProgress && onProgress(0, N + 1, 'Downloading the full-strength engine (about 95 MB, only the first time)…');
  const eng = await reviewEngine(useStrong);
  for (let i = 0; i <= N; i++) {
    const fen = i < N ? plies[i].before : plies[N - 1].after;
    const turn = fen.split(' ')[1];
    const c = new Chess(fen);
    if (c.isGameOver()) {
      ev[i] = c.isCheckmate() ? (turn === 'w' ? -10000 : 10000) : 0; best[i] = ''; pv[i] = ''; gap[i] = 0;
    } else {
      const r = await eng.analyse(fen, { depth, multipv: 2, tag });
      if (!r) return null;
      const l0 = r.lines[0], l1 = r.lines[1];
      ev[i] = white(scoreCp(l0), turn);
      best[i] = l0 ? l0.move : '';
      pv[i] = l0 ? l0.pv.slice(0, 8).join(' ') : '';
      gap[i] = l1 ? Math.round(winPct(scoreCp(l0)) - winPct(scoreCp(l1))) : 0;
      if (l0 && l0.mate !== undefined && l0.mate !== null) pv[i] += '|m' + l0.mate;
    }
    onProgress && onProgress(i + 1, N + 1);
  }
  const rv = classify(g, plies, ev, best, pv, gap);
  rv.depth = depth;
  rv.engine = eng.kind;
  g.review = rv;
  g.reviewed = Date.now();
  buildPersonal(g, plies, rv);
  logDay('reviews');
  save();
  return rv;
}

function lineOf(pvStr, evWhite, turn) {
  if (!pvStr) return null;
  const [moves, m] = pvStr.split('|');
  const arr = moves.split(' ').filter(Boolean);
  const mate = m ? +m.slice(1) : null;
  return { move: arr[0], pv: arr, mate, cp: white(evWhite, turn) };
}

function nonPawnMaterial(fen) { let s = 0; for (const ch of fen.split(' ')[0]) { const t = ch.toLowerCase(); if ('nbrq'.includes(t)) s += VAL[t]; } return s; }

function classify(g, plies, ev, best, pv, gap) {
  const N = plies.length;
  const cls = [], acc = [], loss = [];
  for (let i = 0; i < N; i++) {
    const p = plies[i];
    const s = p.color === 'w' ? 1 : -1;
    const wb = winPct(s * ev[i]), wa = winPct(s * ev[i + 1]);
    const l = Math.max(0, wb - wa);
    loss[i] = Math.round(l * 10) / 10;
    acc[i] = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * l) - 3.1669));
    let c;
    if (i < 24 && isBook(p.after) && l < 6) c = 'book';
    else if (p.uci === best[i]) {
      // Only the engine's top move counts as Best (like chess.com); equal alternatives are Excellent.
      c = 'best';
      const f = moveFacts(p.before, p.uci);
      const trade = f && f.captured && VAL[f.captured] >= VAL[p.piece];
      if (f && f.hangs && !trade && p.piece !== 'p' && wa >= 50 && wb < 90) c = 'brilliant';
      else if (gap[i] >= 20 && wb > 20 && wb < 85) c = 'great';
    } else if (l < 2) c = 'excellent';
    else if (l < 5) c = 'good';
    else if (l < 10) c = 'inaccuracy';
    else if (l < 20) c = 'mistake';
    else c = 'blunder';
    if (i > 0 && ['mistake', 'blunder', 'inaccuracy'].includes(c) && loss[i - 1] >= 10 && l >= 8) {
      // they gave you a chance and you didn't take it
      const opp = cls[i - 1];
      if (opp === 'mistake' || opp === 'blunder' || opp === 'miss') c = 'miss';
    }
    cls[i] = c;
  }
  // Game accuracy the way Lichess computes it: volatility-weighted mean averaged with the harmonic mean.
  const wps = ev.map(e => winPct(e));
  const win = Math.max(2, Math.min(8, Math.floor(N / 10)));
  const weights = [];
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, Math.min(i, wps.length - win)), sl = wps.slice(a, a + win);
    const m = sl.reduce((x, y) => x + y, 0) / sl.length;
    const sd = Math.sqrt(sl.reduce((x, y) => x + (y - m) ** 2, 0) / sl.length);
    weights[i] = Math.max(0.5, Math.min(12, sd));
  }
  const side = col => {
    const idx = acc.map((_, i) => i).filter(i => plies[i].color === col);
    if (!idx.length) return 0;
    const wsum = idx.reduce((x, i) => x + weights[i], 0);
    const wmean = idx.reduce((x, i) => x + acc[i] * weights[i], 0) / wsum;
    const hmean = idx.length / idx.reduce((x, i) => x + 1 / Math.max(acc[i], 1), 0);
    return (wmean + hmean) / 2;
  };
  // Profile facts for the user's side
  const uc = g.color === 'black' ? 'b' : 'w';
  const hung = {}, missed = {}, phase = { opening: [], middlegame: [], endgame: [] };
  let caps = 0, checks = 0, my = 0, castled = 0, queensOff = 0;
  for (let i = 0; i < N; i++) {
    const p = plies[i];
    if (!queensOff && !p.after.split(' ')[0].includes('q') && !p.after.split(' ')[0].includes('Q')) queensOff = i + 1;
    if (p.color !== uc) continue;
    my++;
    if (p.captured) caps++;
    if (p.san.includes('+')) checks++;
    if (p.flags.includes('k') || p.flags.includes('q')) castled = i + 1;
    const ph = i < 20 ? 'opening' : nonPawnMaterial(p.before) <= 26 ? 'endgame' : 'middlegame';
    phase[ph].push(acc[i]);
    if (KEY_BAD.includes(cls[i])) {
      const reply = lineOf(pv[i + 1], ev[i + 1], p.after.split(' ')[1]);
      if (reply && reply.move) { const f = moveFacts(p.after, reply.move); if (f && f.captured && f.free) hung[f.captured] = (hung[f.captured] || 0) + 1; }
      const bl = lineOf(pv[i], ev[i], p.before.split(' ')[1]);
      const mo = motifOf(p.before, bl);
      if (cls[i] === 'miss' || ['hangingPiece', 'fork', 'mate', 'capture'].includes(mo)) missed[mo] = (missed[mo] || 0) + 1;
    }
  }
  const avg = a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  return {
    ev, best, pv, gap, cls, loss,
    acc: { w: Math.round(side('w')), b: Math.round(side('b')) },
    hung, missed,
    phase: { opening: avg(phase.opening), middlegame: avg(phase.middlegame), endgame: avg(phase.endgame) },
    style: { caps: my ? caps / my : 0, checks: my ? checks / my : 0, castled, queensOff, plies: N },
  };
}

// Personal puzzles: moments where you had something much better.
function buildPersonal(g, plies, rv) {
  const uc = g.color === 'black' ? 'b' : 'w';
  for (let i = 0; i < plies.length; i++) {
    const p = plies[i];
    if (p.color !== uc || !KEY_BAD.includes(rv.cls[i]) || !rv.best[i]) continue;
    const fen = p.before;
    if (S().personal.some(x => x.fen === fen)) continue;
    const s = uc === 'w' ? 1 : -1;
    const bestWp = winPct(s * rv.ev[i]);
    const bl = lineOf(rv.pv[i], rv.ev[i], fen.split(' ')[1]);
    const mo = motifOf(fen, bl);
    const kind = bestWp >= 60 ? 'win' : 'save';
    const note = kind === 'win' ? (mo === 'hangingPiece' ? 'In your game you missed a free piece here.' : mo === 'mate' ? 'In your game you missed a checkmate here.' : mo === 'fork' ? 'In your game you missed a fork here.' : 'In your game there was a much stronger move here.')
      : `In your game you played ${p.san}, which lost material.`;
    const prev = i > 0 ? plies[i - 1] : null;
    S().personal.push({ id: g.id + '-' + i, fen, best: rv.best[i], kind, motif: mo, note, from: `${g.white} vs ${g.black}, move ${Math.floor(i / 2) + 1}`, lastMove: prev ? [prev.uci.slice(0, 2), prev.uci.slice(2, 4)] : undefined, game: g.id, ply: i, added: Date.now() });
  }
  if (S().personal.length > 500) S().personal.splice(0, S().personal.length - 500);
}

// ---------- Views ----------
export function reviewMenu(root) {
  const games = [...S().games].reverse();
  root.innerHTML = `<section class="page">
    <h1>Game review</h1>
    <p class="lede">Bring in your chess.com games, or review the games you played here. Every move gets graded, and the coach takes you back to your mistakes.</p>
    <div class="import">
      <h2>Add games</h2>
      <div class="row wrap gap"><label>Your chess.com username <input id="cuser" value="${esc(S().chesscomUser || '')}" placeholder="username" autocomplete="off"></label>
      <button class="btn" id="cfetch">Get my recent games</button></div>
      <p class="tiny muted" id="cmsg">Gets your games from the last 2 months. Only new games are added, so you can press it again any time.</p>
      <label class="block">Paste a PGN (one game or many)<textarea id="pgnin" rows="5" placeholder='[Event "Live Chess"] ... 1. e4 e5 2. Nf3 ...'></textarea></label>
      <div class="row wrap gap"><button class="btn" id="paste">Add pasted games</button><label class="btn ghost file">Upload a PGN file<input type="file" id="pgnfile" accept=".pgn,.txt" hidden></label></div>
      <details><summary>How to get the PGN from chess.com</summary><p>On a finished game, press the Share button, open the PGN tab and press Copy, then paste here. For many games at once: open your Game archive on chess.com, tick the games, press Download, and upload the file here.</p></details>
    </div>
    <h2>Your games (${games.length})</h2>
    ${games.length ? `<div class="glist">${games.map(g => `<div class="grow">
      <span class="res ${esc(g.my)}">${g.my === 'win' ? 'W' : g.my === 'loss' ? 'L' : g.my === 'draw' ? 'D' : '·'}</span>
      <span><b>${esc(g.white)} vs ${esc(g.black)}</b><br><small class="muted">${esc(g.date)} · ${esc(g.opening || '')} · ${g.source === 'import' ? 'imported' : 'played here'}${g.review ? ` · your accuracy ${g.review.acc[g.color === 'black' ? 'b' : 'w']}%` : ''}</small></span>
      <a class="btn ${g.review ? 'ghost' : ''} small" href="#review-${esc(g.id)}">${g.review ? 'Open review' : 'Review'}</a></div>`).join('')}</div>
      <div class="row wrap gap"><button class="btn ghost" id="revall">Review all unreviewed games</button><span id="revallmsg" class="muted tiny"></span></div>` : '<p class="muted">No games yet. Play a bot or add a chess.com game above.</p>'}
  </section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  const userInput = () => { const v = $('#cuser').value.trim(); S().chesscomUser = v; save(); return v; };
  const added = list => { toast(list.length ? `Added ${list.length} game${list.length > 1 ? 's' : ''}.` : 'No new games found.'); reviewMenu(root); };
  $('#paste').onclick = () => added(importPgns($('#pgnin').value, userInput()));
  $('#pgnfile').onchange = async e => { const f = e.target.files[0]; if (!f) return; added(importPgns(await f.text(), userInput())); };
  $('#cfetch').onclick = async () => {
    const u = userInput();
    if (!u) { $('#cmsg').textContent = 'Type your chess.com username first.'; return; }
    $('#cmsg').textContent = 'Getting your games from the last 2 months…';
    try { const t = await fetchChessCom(u, 2); const list = importPgns(t, u); added(list); }
    catch (e) { $('#cmsg').innerHTML = '<b>Couldn\'t get games from chess.com.</b> Check the username spelling and your internet connection, or use Paste / Upload below.'; }
  };
  const ra = $('#revall');
  if (ra) ra.onclick = async () => {
    const todo = S().games.filter(g => !g.review);
    let k = 0;
    for (const g of todo) {
      if (!document.body.contains(ra)) break;
      $('#revallmsg').textContent = `Reviewing game ${++k} of ${todo.length}…`;
      await analyseGame(g, (a, b) => { $('#revallmsg').textContent = `Reviewing game ${k} of ${todo.length}… ${Math.round(a / b * 100)}%`; }, 'revall');
    }
    if (document.body.contains(ra)) reviewMenu(root);
  };
  return () => cancel('revall');
}

export async function reviewView(root, id) {
  const g = S().games.find(x => x.id === id);
  if (!g) { root.innerHTML = '<section class="page"><p>Game not found. <a href="#review">Back to games</a></p></section>'; return; }
  await loadOpenings();
  const plies = plyList(g);
  const uc = g.color === 'black' ? 'b' : 'w';
  root.innerHTML = `<section class="play">
    <div class="board-col"><div class="evalwrap"><div class="evalbar"><i id="evw"></i><span id="evt"></span></div><div id="rb" class="board"></div></div>
      <div class="row center nav"><button class="btn ghost" id="first" aria-label="First move">|◀</button><button class="btn ghost" id="prev" aria-label="Previous move">◀</button><button class="btn ghost" id="next" aria-label="Next move">▶</button><button class="btn ghost" id="last" aria-label="Last move">▶|</button><button class="btn ghost" id="flip">Flip</button></div>
      <div id="graph" class="graph"></div>
    </div>
    <aside class="side">
      <a href="#review" class="tiny">← All games</a>
      <h1>${esc(g.white)} vs ${esc(g.black)}</h1>
      <p class="muted tiny">${esc(g.date)} · ${esc(g.result)} · ${esc(g.opening || '')}${g.link ? ` · <a href="${esc(g.link)}">open original</a>` : ''}</p>
      <div id="rsum"></div>
      <div id="coachbox"></div>
      <div id="rcomment" class="explain"></div>
      <div id="rmoves" class="moves review"></div>
    </aside></section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  let coach = null;
  const board = makeBoard($('#rb'), { orientation: g.color, userColor: 'none', onMove: mv => coach && coach.onMove(mv) });
  board.lock();
  let idx = plies.length; // position index (0 = start)
  let rv = g.review;

  function setPos(i) {
    idx = Math.max(0, Math.min(plies.length, i));
    const fen = idx === 0 ? new Chess().fen() : plies[idx - 1].after;
    const last = idx > 0 ? [plies[idx - 1].uci.slice(0, 2), plies[idx - 1].uci.slice(2, 4)] : undefined;
    board.load(fen, { lastMove: last });
    board.lock();
    if (rv) {
      const e = rv.ev[idx];
      const wp = winPct(e);
      $('#evw').style.height = wp + '%';
      $('#evt').textContent = Math.abs(e) >= 9000 ? 'M' : (e / 100 > 0 ? '+' : '') + (e / 100).toFixed(1);
      if (idx > 0) {
        const c = rv.cls[idx - 1];
        const p = plies[idx - 1];
        const b = rv.best[idx - 1];
        if (b && b !== p.uci && !['best', 'book', 'brilliant', 'great'].includes(c)) board.arrow(b, 'green');
        comment(idx - 1);
      } else $('#rcomment').innerHTML = '';
      drawGraph();
    }
    root.querySelectorAll('.mv').forEach(el => el.classList.toggle('cur', +el.dataset.i === idx - 1));
  }

  function comment(i) {
    const p = plies[i], c = rv.cls[i];
    const meta = CLS[c];
    const who = p.color === uc ? 'You' : 'Opponent';
    let html = `<p><span class="tag" style="--c:${meta.c}">${meta.sym}</span> <b>${esc(p.san)}</b> is ${/^[aeiou]/i.test(meta.name) ? 'an' : 'a'} <b>${meta.name.toLowerCase()}</b> move${c === 'book' ? ' (a known opening move)' : ''}.</p>`;
    if (KEY_BAD.includes(c) || c === 'inaccuracy') {
      const reply = lineOf(rv.pv[i + 1], rv.ev[i + 1], p.after.split(' ')[1]);
      const bl = lineOf(rv.pv[i], rv.ev[i], p.before.split(' ')[1]);
      if (c === 'miss') html += `<p>${who === 'You' ? 'Your opponent had just made a mistake, and you' : 'You had just made a mistake, and your opponent'} missed the chance to punish it.</p>`;
      if (reply) html += `<p>${esc(explainBad(p.before, p.uci, reply))}</p>`;
      if (bl) html += `<p><b>Better was ${esc(sanOf(p.before, bl.move))}.</b> ${esc(explainGood(p.before, bl))}</p>`;
    } else if (c === 'brilliant') html += '<p>A sacrifice that works! The piece can be taken, but that would lose.</p>';
    else if (c === 'great') html += '<p>This was the only good move. Everything else was clearly worse.</p>';
    $('#rcomment').innerHTML = html;
  }

  function drawGraph() {
    const el = $('#graph'); const w = el.clientWidth || 300, h = 90;
    if (!Number.isFinite(idx)) idx = 0;
    const n = rv.ev.length;
    const X = i => (w * i) / Math.max(1, n - 1);
    const Y = e => h * (1 - winPct(e) / 100);
    let d = `M0,${h} ` + rv.ev.map((e, i) => `L${X(i).toFixed(1)},${Y(e).toFixed(1)}`).join(' ') + ` L${w},${h} Z`;
    const dots = rv.cls.map((c, i) => KEY_BAD.includes(c) || c === 'brilliant' ? `<circle cx="${X(i + 1)}" cy="${Y(rv.ev[i + 1])}" r="3.5" fill="${CLS[c].c}"/>` : '').join('');
    el.innerHTML = `<svg width="${w}" height="${h}" class="evgraph"><rect width="${w}" height="${h}" class="evbg"/><path d="${d}" class="evfill"/><line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" class="axis"/><line x1="${X(idx)}" x2="${X(idx)}" y1="0" y2="${h}" class="cursor"/>${dots}</svg>`;
    el.onclick = e => { const r = el.getBoundingClientRect(); setPos(Math.round(((e.clientX - r.left) / w) * (n - 1))); };
  }

  function renderMoves() {
    let s = '';
    for (let i = 0; i < plies.length; i++) {
      if (i % 2 === 0) s += `<span class="mn">${i / 2 + 1}.</span>`;
      const c = rv ? rv.cls[i] : null;
      s += `<span class="mv" data-i="${i}">${esc(plies[i].san)}${c && c !== 'best' && c !== 'excellent' && c !== 'good' ? `<i style="color:${CLS[c].c}">${CLS[c].sym}</i>` : ''}</span>`;
    }
    $('#rmoves').innerHTML = s;
    root.querySelectorAll('.mv').forEach(el => el.onclick = () => setPos(+el.dataset.i + 1));
  }

  function summary() {
    const counts = side => { const o = {}; rv.cls.forEach((c, i) => { if (plies[i].color === side) o[c] = (o[c] || 0) + 1; }); return o; };
    const cw = counts('w'), cb = counts('b');
    const keys = rv.cls.map((c, i) => [c, i]).filter(([c, i]) => plies[i].color === uc && KEY_BAD.includes(c));
    $('#rsum').innerHTML = `
      <div class="accs"><div><small>${esc(g.white)}</small><b>${rv.acc.w}%</b><small>accuracy</small></div><div><small>${esc(g.black)}</small><b>${rv.acc.b}%</b><small>accuracy</small></div></div>
      <table class="clstab"><tbody>${ORDER.map(k => `<tr><td>${cw[k] || 0}</td><td><span class="tag" style="--c:${CLS[k].c}">${CLS[k].sym}</span> ${CLS[k].name}</td><td>${cb[k] || 0}</td></tr>`).join('')}</tbody></table>
      <p class="tiny muted">Graded by ${esc(rv.engine || 'Stockfish')} at depth ${rv.depth || 12}. <button class="linkbtn" id="reanalyse">Review again</button></p>
      ${keys.length ? `<button class="btn" id="coachgo">Coach me through my ${keys.length} key mistake${keys.length > 1 ? 's' : ''}</button>` : '<p class="callout">No mistakes, misses or blunders from you in this game. Great job!</p>'}`;
    $('#reanalyse').onclick = () => { delete g.review; save(); window.dispatchEvent(new HashChangeEvent('hashchange')); };
    const cg = $('#coachgo'); if (cg) cg.onclick = () => startCoach(keys.map(k => k[1]));
  }

  // ---- Coach ----
  function startCoach(list) {
    let k = 0, tries = 0, hints = 0, solved = false;
    const box = $('#coachbox');
    const step = async () => {
      if (k >= list.length) { box.innerHTML = '<div class="coach"><p><b>Coach:</b> That\'s every key moment. The positions you missed are saved as puzzles in "Your game puzzles", and they\'ll come back until you get them.</p><button class="btn ghost" id="cend">Close coach</button></div>'; $('#cend').onclick = () => { box.innerHTML = ''; setPos(idx); }; sound('good'); return; }
      const i = list[k]; const p = plies[i];
      tries = 0; hints = 0; solved = false;
      setPos(i);
      board.setUserColor(p.color === 'w' ? 'white' : 'black');
      board.orientation(p.color === 'w' ? 'white' : 'black');
      board.lock(false);
      $('#rcomment').innerHTML = '';
      box.innerHTML = `<div class="coach"><p class="tiny muted">Moment ${k + 1} of ${list.length} · move ${Math.floor(i / 2) + 1}</p>
        <p><b>Coach:</b> You played <b>${esc(p.san)}</b> here. ${rv.cls[i] === 'miss' ? 'Your opponent had just made a mistake.' : ''} Can you find something better?</p>
        <p class="cct">Checks? Captures? Threats?</p>
        <div id="cmsg2"></div>
        <div class="row wrap"><button class="btn ghost" id="chint">Hint</button><button class="btn ghost" id="cshow">Show me</button><button class="btn ghost" id="cskip">Next moment</button></div></div>`;
      coach = { i, onMove: async (mv) => {
        const uci = mv.from + mv.to + (mv.promotion || '');
        board.lock();
        const fen = p.before;
        const bestL = lineOf(rv.pv[i], rv.ev[i], fen.split(' ')[1]);
        let good = uci === rv.best[i];
        let reply = null;
        if (!good) {
          const r = await analyse(board.chess.fen(), { depth: 11, tag: 'coach' });
          if (!r) return;
          reply = r.lines[0];
          const s = p.color === 'w' ? 1 : -1;
          const wpBest = winPct(s * rv.ev[i]);
          const wpMine = 100 - winPct(scoreCp(reply));
          good = wpBest - wpMine < 5;
        }
        if (good) {
          solved = true; sound('good');
          const pz = S().personal.find(x => x.fen === fen); if (pz && !hints) pz.solved = true; save();
          $('#cmsg2').innerHTML = `<p class="status good"><b>Yes! ${esc(mv.san)}</b> is ${uci === rv.best[i] ? 'the best move' : 'a strong move'}.</p><p>${esc(explainGood(fen, uci === rv.best[i] ? bestL : { move: uci, pv: [uci], cp: 0 }))}</p>`;
          box.querySelector('#cskip').textContent = 'Next moment';
        } else {
          tries++; sound('bad');
          $('#cmsg2').innerHTML = `<p class="status bad"><b>${esc(mv.san)}</b> isn't it.</p><p>${esc(explainBad(fen, uci, reply))}</p>`;
          setTimeout(() => { board.undo(); board.lock(false); }, 700);
          if (tries >= 3) reveal();
        }
      } };
      box.querySelector('#chint').onclick = () => {
        hints++;
        const fen = p.before; const bl = lineOf(rv.pv[i], rv.ev[i], fen.split(' ')[1]);
        if (!bl) return;
        if (hints >= 2) board.mark(bl.move.slice(0, 2));
        $('#cmsg2').insertAdjacentHTML('beforeend', `<p class="hint">Hint: ${esc(hintFor(fen, bl, Math.min(3, hints)))}</p>`);
      };
      const reveal = () => {
        const fen = p.before; const bl = lineOf(rv.pv[i], rv.ev[i], fen.split(' ')[1]);
        board.load(fen); board.lock(); if (bl) board.arrow(bl.move, 'green');
        const reply = lineOf(rv.pv[i + 1], rv.ev[i + 1], p.after.split(' ')[1]);
        $('#cmsg2').innerHTML = `<p><b>The better move was ${esc(sanOf(fen, bl.move))}.</b> ${esc(explainGood(fen, bl))}</p>${reply ? `<p><b>What went wrong in the game:</b> ${esc(explainBad(fen, p.uci, reply))}</p>` : ''}`;
      };
      box.querySelector('#cshow').onclick = reveal;
      box.querySelector('#cskip').onclick = () => { k++; step(); };
    };
    taskProgress('review');
    step();
  }

  $('#first').onclick = () => setPos(0);
  $('#prev').onclick = () => setPos(idx - 1);
  $('#next').onclick = () => setPos(idx + 1);
  $('#last').onclick = () => setPos(plies.length);
  $('#flip').onclick = () => board.flip();
  const keyh = e => { if (e.target.closest('input,textarea,select')) return; if (e.key === 'ArrowLeft') setPos(idx - 1); if (e.key === 'ArrowRight') setPos(idx + 1); };
  document.addEventListener('keydown', keyh);

  renderMoves();
  if (!rv) {
    $('#rsum').innerHTML = '<div class="status">Stockfish is reviewing every move… <b id="rprog">0%</b></div><div class="bar"><i id="rbar" style="width:0"></i></div>';
    setPos(0);
    rv = await analyseGame(g, (a, b, msg) => { const e = $('#rprog'); if (e) { e.textContent = msg || (Math.round(a / b * 100) + '%'); $('#rbar').style.width = (a / b * 100) + '%'; } });
    if (!rv || !document.body.contains($('#rsum'))) return;
    renderMoves();
  }
  summary();
  setPos(0);
  return () => { cancel('rev'); cancel('coach'); document.removeEventListener('keydown', keyh); board.destroy(); };
}
