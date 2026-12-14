// Best move mode: Stockfish grades your move good / better / best and lets you retry.
import { Chess } from 'chess.js';
import { makeBoard, colorName } from './board.js';
import { S, save, logDay } from './store.js';
import { esc, sound } from './ui.js';
import { analyse, cancel, scoreCp, winPct, fmtScore } from './engine.js';
import { explainGood, explainBad, sanOf } from './explain.js';
import { loadPuzzles, pickPuzzle } from './puzzledata.js';

export const GRADES = [
  { max: 0.5, name: 'Best', cls: 'best' },
  { max: 2.5, name: 'Excellent', cls: 'great' },
  { max: 6, name: 'Good', cls: 'good' },
  { max: 12, name: 'Inaccuracy', cls: 'inacc' },
  { max: 22, name: 'Mistake', cls: 'mist' },
  { max: 999, name: 'Blunder', cls: 'blun' },
];
export const gradeOf = loss => GRADES.find(g => loss <= g.max);

function positionFromGames() {
  const gs = S().games.filter(g => g.pgn);
  if (!gs.length) return null;
  const g = gs[Math.floor(Math.random() * gs.length)];
  const c = new Chess();
  try { c.loadPgn(g.pgn); } catch (e) { return null; }
  const h = c.history({ verbose: true });
  if (h.length < 16) return null;
  const k = 10 + Math.floor(Math.random() * (h.length - 12));
  const userTurnParity = g.color === 'white' ? 0 : 1;
  const idx = k - ((k % 2) !== userTurnParity ? 1 : 0);
  return { fen: h[idx].before, from: `${g.white} vs ${g.black}` };
}

export async function bestMoveView(root) {
  root.innerHTML = `
  <section class="play">
    <div class="board-col"><div id="bb" class="board"></div></div>
    <aside class="side">
      <h1>Best move</h1>
      <p class="muted">Play the move you think is best. Stockfish compares it with its top choices. If there was something better, you get another try.</p>
      <div class="row wrap"><label class="chip"><input type="checkbox" id="fromgames"> Use positions from my games</label></div>
      <div id="bstatus" class="status">Loading…</div>
      <div id="blist" class="cands"></div>
      <div id="bexp" class="explain"></div>
      <div class="row wrap"><button class="btn ghost" id="breveal">Show the best move</button><button class="btn" id="bnext">Next position</button></div>
      <p class="tiny muted" id="bmeta"></p>
    </aside>
  </section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  await loadPuzzles();
  let fen = '', top = null, tries = 0, done = false;
  const board = makeBoard($('#bb'), { onMove: mv => graded(mv) });
  const st = S().modes.bestmove || (S().modes.bestmove = { tries: 0, best: 0, good: 0 });

  async function load() {
    cancel('bm'); done = false; tries = 0; top = null;
    $('#blist').innerHTML = ''; $('#bexp').innerHTML = '';
    let pos = $('#fromgames').checked ? positionFromGames() : null;
    if (!pos) {
      const p = pickPuzzle({ target: S().pz.rating + 100 });
      const c = new Chess(p.fen); c.move({ from: p.moves[0].slice(0, 2), to: p.moves[0].slice(2, 4), promotion: p.moves[0][4] });
      pos = { fen: c.fen(), from: 'Lichess puzzle ' + p.id, lastMove: [p.moves[0].slice(0, 2), p.moves[0].slice(2, 4)] };
    }
    fen = pos.fen;
    const turn = colorName(new Chess(fen).turn());
    board.load(fen, { orientation: turn, userColor: turn, lastMove: pos.lastMove });
    board.lock();
    $('#bmeta').textContent = pos.from;
    $('#bstatus').innerHTML = 'Stockfish is looking at the position…';
    const res = await analyse(fen, { depth: 14, multipv: 4, tag: 'bm' });
    if (!res) return;
    top = res.lines;
    board.lock(false);
    $('#bstatus').innerHTML = `<b>${turn === 'white' ? 'White' : 'Black'} to move.</b> Find the best move.`;
  }

  async function graded(mv) {
    if (done || !top) return;
    const uci = mv.from + mv.to + (mv.promotion || '');
    board.lock();
    const bestWp = winPct(scoreCp(top[0]));
    let line = top.find(l => l.move === uci), wp;
    if (line) wp = winPct(scoreCp(line));
    else { const r = await analyse(board.chess.fen(), { depth: 12, tag: 'bm' }); if (!r) return; wp = 100 - winPct(scoreCp(r.lines[0])); line = { move: uci, reply: r.lines[0] }; }
    const loss = Math.max(0, bestWp - wp);
    const g = gradeOf(loss);
    tries++;
    const rank = top.findIndex(l => l.move === uci);
    const better = rank < 0 ? top.filter(l => winPct(scoreCp(l)) > wp + 0.5).length : rank;
    let msg;
    if (g.name === 'Best' || rank === 0) msg = '<b>Best move!</b> That is Stockfish\'s top choice.';
    else if (better === 1) msg = `<b>${g.name}.</b> But there is one move that is even better.`;
    else msg = `<b>${g.name}.</b> There ${better === 1 ? 'is a better move' : `are ${better} better moves`}${better >= 2 ? ', and one even better than that' : ''}.`;
    $('#blist').insertAdjacentHTML('beforeend', `<div class="cand ${g.cls}"><span>${esc(mv.san)}</span><b>${g.name}</b></div>`);
    $('#bstatus').innerHTML = msg;
    $('#bstatus').className = 'status ' + (loss <= 2.5 ? 'good' : loss > 12 ? 'bad' : '');
    if (rank === 0 || loss <= 0.5) {
      sound('good'); done = true;
      st.tries++; if (tries === 1) st.best++; if (tries <= 2) st.good++;
      logDay('p'); save();
      $('#bexp').innerHTML = `<p>${esc(explainGood(fen, top[0]))}</p>`;
      return;
    }
    if (line.reply) $('#bexp').innerHTML = loss > 6 ? `<p>${esc(explainBad(fen, uci, line.reply))}</p>` : '';
    setTimeout(() => { if (done) return; board.undo(); board.lock(false); }, 900);
    if (tries >= 3) reveal();
  }

  function reveal() {
    if (!top) return;
    done = true; board.lock();
    st.tries++; save();
    board.load(fen, { lastMove: undefined }); board.lock();
    top.slice(0, 3).forEach((l, i) => board.arrow(l.move, ['green', 'blue', 'yellow'][i]));
    $('#blist').insertAdjacentHTML('beforeend', top.slice(0, 3).map((l, i) => `<div class="cand ${i ? 'good' : 'best'}"><span>${i + 1}. ${esc(sanOf(fen, l.move))}</span><b>${fmtScore(l)}</b></div>`).join(''));
    $('#bexp').innerHTML = `<p><b>Best: ${esc(sanOf(fen, top[0].move))}.</b> ${esc(explainGood(fen, top[0]))}</p>`;
  }
  $('#bnext').onclick = load;
  $('#breveal').onclick = reveal;
  load();
  return () => { cancel('bm'); board.destroy(); };
}
