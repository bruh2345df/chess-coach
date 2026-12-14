import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { S } from './store.js';
import { sound } from './ui.js';

export function destsOf(chess) {
  const d = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!d.has(m.from)) d.set(m.from, []);
    if (!d.get(m.from).includes(m.to)) d.get(m.from).push(m.to);
  }
  return d;
}
export const colorName = c => (c === 'w' ? 'white' : 'black');

// A board bound to a chess.js game. onMove(move) is called with the chess.js move after a user move.
export function makeBoard(el, opts = {}) {
  el.innerHTML = '<div class="cgbox"></div>';
  const box = el.firstChild;
  let chess = new Chess(opts.fen || undefined);
  let userColor = opts.userColor || 'both';
  let locked = false;
  const api = {};

  const cg = Chessground(box, {
    fen: chess.fen(),
    orientation: opts.orientation || 'white',
    coordinates: true,
    animation: { enabled: true, duration: 180 },
    highlight: { lastMove: true, check: true },
    movable: { free: false, color: undefined, showDests: S().settings.showDests, events: { after: (o, d) => onUserMove(o, d) } },
    premovable: { enabled: false },
    drawable: { enabled: true, visible: true },
  });

  function movableColor() {
    if (locked || chess.isGameOver()) return undefined;
    const t = colorName(chess.turn());
    if (userColor === 'both' || userColor === t) return t;
    return undefined;
  }

  function sync(lastMove) {
    const mc = movableColor();
    cg.set({
      fen: chess.fen(),
      turnColor: colorName(chess.turn()),
      check: chess.inCheck() ? colorName(chess.turn()) : false,
      lastMove: lastMove || cg.state.lastMove,
      movable: { color: mc, dests: mc ? destsOf(chess) : new Map(), showDests: S().settings.showDests },
    });
  }

  async function onUserMove(from, to) {
    const piece = chess.get(from);
    let promotion;
    if (piece && piece.type === 'p' && (to[1] === '8' || to[1] === '1')) {
      promotion = S().settings.autoQueen ? 'q' : await pickPromotion(el, piece.color);
      if (!promotion) { sync(); return; }
    }
    const uci = from + to + (promotion || '');
    if (opts.beforeMove) {
      const ok = await opts.beforeMove(uci, chess);
      if (!ok) { sync(); return; }
    }
    let mv;
    try { mv = chess.move({ from, to, promotion }); } catch (e) { sync(); return; }
    playSound(mv);
    sync([from, to]);
    opts.onMove && opts.onMove(mv, api);
  }

  function playSound(mv) {
    if (!S().settings.sound) return;
    sound(mv.captured ? 'capture' : chess.inCheck() ? 'check' : 'move');
  }

  Object.assign(api, {
    cg,
    load(fen, o = {}) {
      chess = new Chess(fen);
      if (o.orientation) cg.set({ orientation: o.orientation });
      if (o.userColor) userColor = o.userColor;
      cg.set({ lastMove: o.lastMove || undefined });
      locked = false;
      api.clearShapes();
      sync(o.lastMove);
    },
    loadGame(game, o = {}) { chess = game; if (o.orientation) cg.set({ orientation: o.orientation }); if (o.userColor) userColor = o.userColor; sync(o.lastMove); },
    setUserColor(c) { userColor = c; sync(); },
    orientation(c) { cg.set({ orientation: c }); },
    flip() { cg.toggleOrientation(); },
    lock(v = true) { locked = v; sync(); },
    // Play a move programmatically (uci). Returns chess.js move or null.
    play(uci, silent) {
      let mv;
      try { mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }); } catch (e) { return null; }
      if (!silent) playSound(mv);
      sync([mv.from, mv.to]);
      return mv;
    },
    undo(n = 1) { let m; for (let i = 0; i < n; i++) m = chess.undo(); const h = chess.history({ verbose: true }); const l = h[h.length - 1]; sync(l ? [l.from, l.to] : undefined); return m; },
    shapes(list) { cg.setAutoShapes(list); },
    arrow(uci, brush = 'green') { cg.setAutoShapes([...(cg.state.drawable.autoShapes || []), { orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush }]); },
    mark(sq, brush = 'yellow') { cg.setAutoShapes([...(cg.state.drawable.autoShapes || []), { orig: sq, brush }]); },
    clearShapes() { cg.setAutoShapes([]); },
    redraw() { cg.redrawAll(); },
    sync,
    destroy() { cg.destroy(); },
  });
  Object.defineProperty(api, 'chess', { get: () => chess, configurable: true });
  sync();
  return api;
}

function pickPromotion(el, color) {
  return new Promise(resolve => {
    const d = document.createElement('div');
    d.className = 'promo';
    d.innerHTML = '<div class="promo-box"><p>Promote to</p>' + ['q', 'r', 'b', 'n'].map(p =>
      `<button data-p="${p}" class="promo-p"><piece class="${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p]} ${color === 'w' ? 'white' : 'black'}"></piece></button>`).join('') +
      '<button data-p="" class="btn ghost">Cancel</button></div>';
    el.appendChild(d);
    d.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      d.remove();
      resolve(b.dataset.p || null);
    });
  });
}

// Utility: play a uci list on a copy and return chess.js moves
export function uciToSan(fen, ucis) {
  const c = new Chess(fen);
  const out = [];
  for (const u of ucis) {
    try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }); out.push(m.san); } catch (e) { break; }
  }
  return out;
}
export function moveNumberPrefix(fen) {
  const parts = fen.split(' ');
  return parts[1] === 'w' ? `${parts[5]}.` : `${parts[5]}...`;
}
