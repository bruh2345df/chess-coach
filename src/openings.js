// Opening names (Lichess chess-openings, CC0) and the spaced-repetition opening trainer.
import { Chess } from 'chess.js';
import { makeBoard } from './board.js';
import { S, save, logDay } from './store.js';
import { esc, sound } from './ui.js';
import { taskProgress } from './daily.js';

let byEpd = null;
export async function loadOpenings() {
  if (byEpd) return;
  try {
    const arr = await (await fetch('data/openings.json')).json();
    byEpd = new Map();
    for (const [eco, name, , epd] of arr) byEpd.set(epd, { eco, name });
  } catch (e) { byEpd = new Map(); }
}
const epdOf = fen => fen.split(' ').slice(0, 4).join(' ');
export function openingName(fens) {
  if (!byEpd) return '';
  let best = '';
  for (const f of fens.slice(0, 30)) { const o = byEpd.get(epdOf(f)); if (o) best = o.name; }
  return best;
}
export function isBook(fen) { return !!(byEpd && byEpd.get(epdOf(fen))); }
export const family = name => (name || 'Unknown').split(':')[0];

export const LINES = [
  { id: 'italian', side: 'w', name: 'Italian Game', group: 'White vs 1...e5', san: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1', idea: 'Develop knights and bishops fast, castle, aim the bishop at f7, then prepare d4 with c3.' },
  { id: 'italian2n', side: 'w', name: 'Italian vs Two Knights (calm)', group: 'White vs 1...e5', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3', idea: 'Protect e4 with d3 so nothing hangs, castle, and build slowly.' },
  { id: 'friedliver', side: 'w', name: 'Fried Liver Attack', group: 'White vs 1...e5', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3', idea: 'If Black takes back on d5 with the knight, sacrifice on f7 and hunt the king in the middle.' },
  { id: 'ruy', side: 'w', name: 'Ruy Lopez', group: 'White vs 1...e5', san: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3', idea: 'Pressure the knight that defends e5, castle, then build the centre with c3 and d4.' },
  { id: 'scotch', side: 'w', name: 'Scotch Game', group: 'White vs 1...e5', san: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4', idea: 'Open the centre at once with d4. Your pieces get active squares quickly.' },
  { id: 'vienna', side: 'w', name: 'Vienna Gambit', group: 'White vs 1...e5', san: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3', idea: 'Push f4 to open the f-file for an attack, then take the centre with d4.' },
  { id: 'alapin', side: 'w', name: 'Alapin vs Sicilian', group: 'White vs other defences', san: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4', idea: 'Prepare d4 with c3 so you get a big pawn centre without complex theory.' },
  { id: 'frenchadv', side: 'w', name: 'French Advance', group: 'White vs other defences', san: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3', idea: 'Grab space with e5 and support d4 with c3 and Nf3. Black\'s light bishop is stuck.' },
  { id: 'caroadv', side: 'w', name: 'Caro-Kann Advance', group: 'White vs other defences', san: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3', idea: 'Take space with e5, develop calmly, and keep d4 strong.' },
  { id: 'scandi-w', side: 'w', name: 'vs Scandinavian', group: 'White vs other defences', san: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2', idea: 'Gain time by attacking the early queen with Nc3, then develop with tempo.' },
  { id: 'london', side: 'w', name: 'London System', group: 'White with 1.d4', san: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3', idea: 'Same setup almost every game: d4, Bf4, e3, Nf3, c3, Nbd2, Bd3. Solid and easy to learn.' },
  { id: 'qgd-w', side: 'w', name: 'Queen\'s Gambit', group: 'White with 1.d4', san: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1', idea: 'Offer the c-pawn to pull Black\'s d-pawn away from the centre, then develop with pins.' },
  { id: 'e5-b', side: 'b', name: '1...e5 (Italian, classical)', group: 'Black vs 1.e4', san: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O', idea: 'Mirror White: knights out, bishop to c5, castle quickly. Watch f7.' },
  { id: '2knights-b', side: 'b', name: 'Two Knights (beat Ng5)', group: 'Black vs 1.e4', san: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4', idea: 'Against Ng5, play d5 and Na5, not Nxd5. You give a pawn but get fast development.' },
  { id: 'caro-b', side: 'b', name: 'Caro-Kann', group: 'Black vs 1.e4', san: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7', idea: 'A rock-solid defence. Develop the light bishop before playing e6.' },
  { id: 'najdorf-b', side: 'b', name: 'Sicilian Najdorf', group: 'Black vs 1.e4', san: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O', idea: 'a6 keeps knights and bishops off b5. Then e5 grabs central space.' },
  { id: 'french-b', side: 'b', name: 'French Defence', group: 'Black vs 1.e4', san: 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O', idea: 'Solid pawn chain. Later you strike back at White\'s centre with c5 and f6.' },
  { id: 'scandi-b', side: 'b', name: 'Scandinavian', group: 'Black vs 1.e4', san: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5', idea: 'Challenge e4 at once. The queen hides on a5 and your bishop comes out to f5.' },
  { id: 'qgd-b', side: 'b', name: 'Queen\'s Gambit Declined', group: 'Black vs 1.d4', san: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6', idea: 'Hold d5 with e6, develop, castle. Very solid.' },
  { id: 'slav-b', side: 'b', name: 'Slav Defence', group: 'Black vs 1.d4', san: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4', idea: 'Support d5 with c6, keeping the light bishop free to come out.' },
  { id: 'kid-b', side: 'b', name: 'King\'s Indian', group: 'Black vs 1.d4', san: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7', idea: 'Let White build a centre, castle fast, then attack it with e5 and later f5.' },
  { id: 'vslondon-b', side: 'b', name: 'vs London System', group: 'Black vs 1.d4', san: 'd4 d5 Bf4 c5 e3 Nc6 c3 Nf6 Nd2 e6 Ngf3 Bd6 Bg3 O-O', idea: 'Hit d4 with c5 early and develop naturally. Trade off the strong f4 bishop with Bd6.' },
];

function lineMoves(line) {
  const c = new Chess(); const out = [];
  for (const s of line.san.split(' ')) { const m = c.move(s); out.push({ san: m.san, uci: m.from + m.to + (m.promotion || ''), fen: c.fen() }); }
  return out;
}
const GAPS = [0, 1, 2, 4, 8, 16, 32];
export function lineState(id) { return S().openings[id] || { box: 0, due: 0, reps: 0, lapses: 0 }; }
export function dueLines() {
  const now = Date.now();
  return LINES.filter(l => { const s = S().openings[l.id]; return s && s.due <= now; });
}
export function nextLineForPlan() {
  const d = dueLines(); if (d.length) return d[0];
  const weak = weakOpenings();
  const learnt = new Set(Object.keys(S().openings));
  const suggest = LINES.find(l => !learnt.has(l.id) && weak.some(w => l.side === (w.color === 'white' ? 'w' : 'b')));
  return suggest || LINES.find(l => !learnt.has(l.id)) || LINES[0];
}

// Openings you lose with (from all games with a known opening).
export function weakOpenings() {
  const m = {};
  for (const g of S().games) {
    if (!g.opening || !g.my) continue;
    const k = family(g.opening) + '|' + g.color;
    const e = m[k] || (m[k] = { name: family(g.opening), color: g.color, w: 0, l: 0, d: 0 });
    e[g.my === 'win' ? 'w' : g.my === 'loss' ? 'l' : 'd']++;
  }
  return Object.values(m).filter(e => e.l >= 2 && e.l > e.w).sort((a, b) => b.l - a.l);
}

export function openingsMenu(root) {
  const groups = [...new Set(LINES.map(l => l.group))];
  const weak = weakOpenings().slice(0, 3);
  const due = dueLines();
  root.innerHTML = `<section class="page">
    <h1>Opening trainer</h1>
    <p class="lede">Learn a line, then practise it from memory. Lines come back on a schedule (1, 2, 4, 8 days…) until you know them cold.</p>
    ${due.length ? `<p class="callout">${due.length} line${due.length > 1 ? 's are' : ' is'} due for review today. <a href="#openings-${due[0].id}">Start with ${esc(due[0].name)}</a>.</p>` : ''}
    ${weak.length ? `<p class="callout warn">Openings that beat you: ${weak.map(w => `<b>${esc(w.name)}</b> as ${w.color} (${w.l} losses)`).join(', ')}. Practise a line for that side.</p>` : ''}
    ${groups.map(g => `<h2>${esc(g)}</h2><div class="lines">${LINES.filter(l => l.group === g).map(l => {
      const s = S().openings[l.id];
      const lvl = s ? `Level ${s.box}/6${s.due <= Date.now() ? ' · due' : ''}` : 'New';
      return `<a class="linecard" href="#openings-${l.id}"><b>${esc(l.name)}</b><span class="muted">${esc(l.idea)}</span><small>${l.side === 'w' ? 'You play White' : 'You play Black'} · ${lvl}</small></a>`;
    }).join('')}</div>`).join('')}
  </section>`;
}

export function openingTrainer(root, id) {
  const line = LINES.find(l => l.id === id) || LINES[0];
  const mv = lineMoves(line);
  const userColor = line.side === 'w' ? 'white' : 'black';
  root.innerHTML = `<section class="play">
    <div class="board-col"><div id="ob" class="board"></div></div>
    <aside class="side">
      <a href="#openings" class="tiny">← All openings</a>
      <h1>${esc(line.name)}</h1>
      <p class="muted">${esc(line.idea)}</p>
      <div class="row wrap"><button class="btn ghost" id="learn">Learn (show me)</button><button class="btn" id="practice">Practise from memory</button></div>
      <div id="ostatus" class="status"></div>
      <div id="oline" class="moves"></div>
      <p class="tiny muted" id="osr"></p>
    </aside></section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  let i = 0, mode = 'learn', errors = 0, timer = null;
  const board = makeBoard($('#ob'), { orientation: userColor, userColor, onMove: m => onMove(m) });
  const st = () => { const s = lineState(line.id); $('#osr').textContent = S().openings[line.id] ? `Level ${s.box}/6 · practised ${s.reps} times · next review ${s.due <= Date.now() ? 'today' : new Date(s.due).toLocaleDateString()}` : 'Not practised yet.'; };
  st();
  const showLine = (upto) => {
    let s = '';
    mv.forEach((m, k) => { if (k % 2 === 0) s += `<span class="mn">${k / 2 + 1}.</span>`; s += `<span class="${k < upto ? '' : 'hidden-move'}">${k < upto ? esc(m.san) : '…'}</span>`; });
    $('#oline').innerHTML = s;
  };

  function learn() {
    mode = 'learn'; clearTimeout(timer); i = 0;
    board.load(new Chess().fen(), { orientation: userColor }); board.lock();
    $('#ostatus').innerHTML = 'Watch the moves. Arrows show what comes next.';
    const tick = () => {
      if (mode !== 'learn') return;
      if (i >= mv.length) { $('#ostatus').innerHTML = '<b>That\'s the line.</b> Now press Practise from memory.'; return; }
      board.clearShapes(); board.arrow(mv[i].uci, (i % 2 === 0) === (line.side === 'w') ? 'green' : 'blue');
      timer = setTimeout(() => { board.play(mv[i].uci); i++; showLine(i); timer = setTimeout(tick, 400); }, 900);
    };
    showLine(0); tick();
  }

  function practice() {
    mode = 'practice'; clearTimeout(timer); i = 0; errors = 0;
    board.load(new Chess().fen(), { orientation: userColor, userColor });
    showLine(0);
    $('#ostatus').innerHTML = 'Play your side of the line from memory.';
    oppTurn();
  }
  function oppTurn() {
    const mine = (i % 2 === 0) === (line.side === 'w');
    if (i >= mv.length) return complete();
    if (!mine) { board.lock(); timer = setTimeout(() => { board.play(mv[i].uci); i++; showLine(i); board.lock(false); oppTurn(); }, 500); }
    else board.lock(false);
  }
  function onMove(m) {
    if (mode !== 'practice') return;
    const uci = m.from + m.to + (m.promotion || '');
    if (uci === mv[i].uci) { board.clearShapes(); i++; showLine(i); $('#ostatus').innerHTML = '<b>Correct.</b>'; oppTurn(); }
    else {
      errors++; sound('bad');
      board.undo(); board.arrow(mv[i].uci, 'red');
      $('#ostatus').innerHTML = `<b>Not this line.</b> The move here is ${esc(mv[i].san)}. Play it.`;
      $('#ostatus').className = 'status bad';
    }
  }
  function complete() {
    const s = { ...lineState(line.id) };
    s.reps++;
    if (errors === 0) s.box = Math.min(6, s.box + 1); else { s.box = Math.max(0, s.box - 2); s.lapses++; }
    s.due = Date.now() + GAPS[s.box] * 86400000 - 3600000;
    S().openings[line.id] = s;
    logDay('openings'); taskProgress('opening'); save(); st();
    $('#ostatus').className = 'status ' + (errors ? '' : 'good');
    $('#ostatus').innerHTML = errors ? `<b>Line finished with ${errors} slip${errors > 1 ? 's' : ''}.</b> It will come back soon.` : `<b>Perfect!</b> Next review in ${GAPS[s.box] || 'less than 1'} day${GAPS[s.box] === 1 ? '' : 's'}.`;
    if (!errors) sound('good');
  }
  $('#learn').onclick = learn;
  $('#practice').onclick = practice;
  if (S().openings[line.id]) practice(); else learn();
  return () => { mode = ''; clearTimeout(timer); board.destroy(); };
}
