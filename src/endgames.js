// Endgame drills played out against Stockfish.
import { Chess } from 'chess.js';
import { makeBoard } from './board.js';
import { S, save, logDay } from './store.js';
import { esc, sound } from './ui.js';
import { analyse, cancel, scoreCp, newGame } from './engine.js';
import { taskProgress } from './daily.js';

export const DRILLS = [
  { id: 'kq', name: 'Queen checkmate', fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1', goal: 'mate', limit: 12, tip: 'Use the queen to shrink the king\'s box, a knight\'s move away. Never give stalemate! When the king is on the edge, bring your own king up and mate.' },
  { id: 'rr', name: 'Two rooks ladder', fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1', goal: 'mate', limit: 10, tip: 'One rook cuts off a row, the other gives check. Walk them up the board like a ladder. If the king attacks a rook, move it to the far side.' },
  { id: 'kr', name: 'Rook checkmate', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', limit: 22, tip: 'Cut the king off with the rook, bring your king close, and check only when the kings face each other.' },
  { id: 'kp', name: 'King and pawn: win', fen: '8/8/3k4/8/3K4/8/3P4/8 w - - 0 1', goal: 'promote', limit: 25, tip: 'Lead with the king, not the pawn. Keep your king in front of the pawn and take the opposition (kings facing with one square between). A small pawn step can win the opposition for you.' },
  { id: 'kpd', name: 'King and pawn: hold the draw', fen: '8/8/8/8/3k4/8/3PK3/8 b - - 0 1', side: 'b', goal: 'hold', limit: 20, tip: 'Stay in front of the pawn. When their king comes close, face it directly (opposition). Back off straight down, never to the side.' },
  { id: 'lucena', name: 'Lucena: build a bridge', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', goal: 'promote', limit: 20, tip: 'Push their king away with a rook check, then put your rook on the 4th row. It will block the checks like a bridge.' },
  { id: 'philidor', name: 'Philidor: rook defence', fen: '4k3/7r/8/3PK3/8/8/8/6R1 b - - 0 1', side: 'b', goal: 'hold', limit: 20, tip: 'Keep your rook on your 6th row (3rd from their side) to stop their king coming forward. When their pawn advances, go behind and check from far away.' },
  { id: 'kqk-mate2', name: 'Finish the job: queen mate', fen: '6k1/8/6K1/8/8/8/8/5Q2 w - - 0 1', goal: 'mate', limit: 3, tip: 'Look for a check that leaves the king no squares.' },
];

export function endgamesMenu(root) {
  root.innerHTML = `<section class="page">
    <h1>Endgames</h1>
    <p class="lede">The must-know endings, played against Stockfish. You win the drill by reaching the goal within the move limit.</p>
    <div class="lines">${DRILLS.map(d => { const s = S().endgames[d.id]; return `<a class="linecard" href="#endgames-${d.id}"><b>${esc(d.name)}</b><span class="muted">${esc(d.goal === 'mate' ? `Checkmate within ${d.limit} moves.` : d.goal === 'promote' ? `Make a new queen within ${d.limit} moves.` : `Hold the draw for ${d.limit} moves.`)}</span><small>${s?.done ? `Done ${s.done}×${s.best ? ` · best ${s.best} moves` : ''}` : 'Not done yet'}</small></a>`; }).join('')}</div>
    <h2>Endgame puzzles</h2><p><a class="btn" href="#puzzles-endgame">Solve endgame puzzles</a></p>
  </section>`;
}

export function endgameDrill(root, id) {
  const d = DRILLS.find(x => x.id === id) || DRILLS[0];
  const user = d.side || 'w';
  const uc = user === 'w' ? 'white' : 'black';
  root.innerHTML = `<section class="play">
    <div class="board-col"><div id="eb" class="board"></div></div>
    <aside class="side"><a class="tiny" href="#endgames">← All endgames</a>
      <h1>${esc(d.name)}</h1>
      <p>${esc(d.tip)}</p>
      <div id="estatus" class="status"></div>
      <div class="row wrap"><button class="btn ghost" id="eundo">Take back</button><button class="btn ghost" id="ehint">Hint</button><button class="btn" id="ere">Restart</button></div>
    </aside></section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  let moves = 0, over = false;
  const board = makeBoard($('#eb'), { orientation: uc, userColor: uc, onMove: () => afterUser() });
  const status = (h, c = '') => { $('#estatus').innerHTML = h; $('#estatus').className = 'status ' + c; };
  const goalText = () => d.goal === 'mate' ? `Checkmate in ${d.limit - moves} more move${d.limit - moves === 1 ? '' : 's'} or fewer.` : d.goal === 'promote' ? `Promote within ${d.limit - moves} more moves.` : `Hold on for ${d.limit - moves} more moves.`;
  function start() {
    over = false; moves = 0; newGame();
    board.load(d.fen, { orientation: uc, userColor: uc });
    if (new Chess(d.fen).turn() !== user) engineTurn(); else status('<b>Your move.</b> ' + goalText());
  }
  function finish(win, msg) {
    over = true; board.lock();
    status(`<b>${win ? 'Done!' : 'Not this time.'}</b> ${esc(msg)}`, win ? 'good' : 'bad');
    if (win) {
      sound('good');
      const s = S().endgames[d.id] || (S().endgames[d.id] = { done: 0 });
      s.done++; s.best = Math.min(s.best || 999, moves);
      logDay('endgames'); taskProgress('endgame'); save();
    }
  }
  async function afterUser() {
    moves++;
    const c = board.chess;
    if (d.goal === 'mate' && c.isCheckmate()) return finish(true, `Checkmate in ${moves} moves.`);
    if (c.isStalemate()) return finish(false, 'Stalemate! The king had no moves but was not in check. That\'s a draw.');
    if (d.goal === 'promote' && c.history({ verbose: true }).slice(-1)[0].promotion) {
      const r = await analyse(c.fen(), { depth: 12, tag: 'eg' });
      return finish(scoreCp(r?.lines[0]) < -400, 'You made a new queen.');
    }
    if (c.isDraw() && d.goal !== 'hold') return finish(false, 'The game is a draw.');
    if (d.goal === 'hold' && (c.isDraw() || moves >= d.limit)) return finish(true, 'You held the draw.');
    if (d.goal !== 'hold' && moves >= d.limit) return finish(false, `Move limit reached. Try again with the tip in mind.`);
    engineTurn();
  }
  async function engineTurn() {
    board.lock();
    const fen = board.chess.fen();
    const r = await analyse(fen, { depth: 14, tag: 'eg', urgent: true });
    if (over || !r || board.chess.fen() !== fen) return;
    board.play(r.best);
    board.lock(false);
    const c = board.chess;
    if (c.isCheckmate()) return finish(false, 'You got checkmated.');
    if (d.goal === 'hold') {
      const h = c.history({ verbose: true }).slice(-1)[0];
      if (h.promotion) return finish(false, 'They made a new queen.');
      const e = await analyse(c.fen(), { depth: 12, tag: 'eg' });
      if (e && scoreCp(e.lines[0]) < -500) { status('<b>Careful:</b> this position is now lost. Take back and try another move.', 'bad'); return; }
    }
    if (c.isDraw() && d.goal !== 'hold') return finish(false, 'The game is a draw.');
    status('<b>Your move.</b> ' + goalText());
  }
  $('#ere').onclick = start;
  $('#eundo').onclick = () => { if (over || board.chess.history().length < 2) return; board.undo(2); moves = Math.max(0, moves - 1); board.lock(false); status('<b>Your move.</b> ' + goalText()); };
  $('#ehint').onclick = async () => { const r = await analyse(board.chess.fen(), { depth: 14, tag: 'eg', urgent: true }); if (r) { board.clearShapes(); board.arrow(r.best, 'blue'); } };
  start();
  return () => { over = true; cancel('eg'); board.destroy(); };
}
