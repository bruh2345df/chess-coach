// Puzzle data (Lichess puzzle database, CC0) and selection / rating logic.
import { S, save } from './store.js';

let data = null, loading = null;
export const THEME_INFO = {
  hangingPiece: ['Free piece', 'A piece is left unprotected. Take it!'],
  fork: ['Fork', 'One piece attacks two things at once, so only one can be saved.'],
  pin: ['Pin', 'A piece can\'t move without exposing something more valuable behind it.'],
  skewer: ['Skewer', 'Attack a valuable piece; when it moves, take the one behind it.'],
  mateIn1: ['Mate in 1', 'Checkmate in one move.'],
  mateIn2: ['Mate in 2', 'Checkmate in two moves.'],
  mateIn3: ['Mate in 3', 'Checkmate in three moves.'],
  mate: ['Checkmate', 'Force checkmate.'],
  backRankMate: ['Back rank mate', 'The king is trapped behind its own pawns on the back row.'],
  smotheredMate: ['Smothered mate', 'A knight mates a king boxed in by its own pieces.'],
  discoveredAttack: ['Discovered attack', 'Move one piece out of the way to unleash an attack by the piece behind it.'],
  doubleCheck: ['Double check', 'Two pieces give check at once. The king must move.'],
  deflection: ['Deflection', 'Lure a defender away from the square or piece it protects.'],
  attraction: ['Attraction', 'Force a piece (often the king) onto a bad square, usually with a sacrifice.'],
  clearance: ['Clearance', 'Move a piece out of the way to open a line or square for another.'],
  interference: ['Interference', 'Block the line between a defender and what it protects.'],
  sacrifice: ['Sacrifice', 'Give up material to get something bigger.'],
  quietMove: ['Quiet move', 'A strong move that isn\'t a check or capture, setting up an unstoppable threat.'],
  kingsideAttack: ['Kingside attack', 'Bring several pieces against the castled king.'],
  queensideAttack: ['Queenside attack', 'Attack the king on the queenside.'],
  attackingF2F7: ['Attacking f2/f7', 'f2 and f7 are weak early on; only the king protects them.'],
  capturingDefender: ['Remove the defender', 'Capture the piece that protects something.'],
  trappedPiece: ['Trapped piece', 'A piece with no safe squares. Attack it.'],
  exposedKing: ['Exposed king', 'A king without pawn cover is easy to attack.'],
  intermezzo: ['In-between move', 'Instead of the expected recapture, play a stronger move first.'],
  xRayAttack: ['X-ray', 'A piece attacks through another piece.'],
  advancedPawn: ['Advanced pawn', 'A pawn close to promoting.'],
  promotion: ['Promotion', 'Push a pawn to the last row.'],
  defensiveMove: ['Defensive move', 'Find the move that saves you.'],
  endgame: ['Endgame', 'Few pieces left.'], middlegame: ['Middlegame', ''], opening: ['Opening', ''],
  pawnEndgame: ['Pawn endgame', 'Only kings and pawns.'], rookEndgame: ['Rook endgame', 'Rooks and pawns.'],
  bishopEndgame: ['Bishop endgame', ''], knightEndgame: ['Knight endgame', ''], queenEndgame: ['Queen endgame', ''],
  zugzwang: ['Zugzwang', 'Your opponent must move, and every move makes things worse.'],
  short: ['Short', ''], long: ['Long', 'Three moves deep.'], veryLong: ['Very long', 'Four or more moves deep.'], oneMove: ['One move', ''],
  crushing: ['Crushing', ''], advantage: ['Advantage', ''], equality: ['Equality', ''],
  anastasiaMate: ['Anastasia\'s mate', ''], arabianMate: ['Arabian mate', ''], hookMate: ['Hook mate', ''], bodenMate: ['Boden\'s mate', ''], dovetailMate: ['Dovetail mate', ''], doubleBishopMate: ['Two bishops mate', ''],
  enPassant: ['En passant', ''], castling: ['Castling', ''], underPromotion: ['Underpromotion', ''], killBoxMate: ['Box mate', ''], vukovicMate: ['Vukovic mate', ''],
};
export const themeName = t => (THEME_INFO[t] ? THEME_INFO[t][0] : t);
export const ATTACK_THEMES = ['sacrifice', 'deflection', 'attraction', 'clearance', 'interference', 'discoveredAttack', 'doubleCheck', 'quietMove', 'kingsideAttack', 'attackingF2F7', 'capturingDefender', 'xRayAttack', 'smotheredMate', 'exposedKing'];
export const BASIC_THEMES = ['hangingPiece', 'fork', 'pin', 'skewer', 'mateIn1', 'mateIn2', 'backRankMate', 'discoveredAttack', 'trappedPiece'];
export const ENDGAME_THEMES = ['pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame', 'zugzwang', 'promotion'];
const TRACK = new Set([...BASIC_THEMES, ...ATTACK_THEMES, ...ENDGAME_THEMES, 'mateIn3', 'mate', 'intermezzo', 'defensiveMove', 'advancedPawn', 'long', 'veryLong']);

export function loadPuzzles(onProgress) {
  if (data) return Promise.resolve(data);
  if (!loading) loading = (async () => {
    const res = await fetch('data/puzzles.json');
    let text;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader(); const chunks = []; let got = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress && onProgress(got); }
      const all = new Uint8Array(got); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
      text = new TextDecoder().decode(all);
    } else text = await res.text();
    const arr = JSON.parse(text);
    data = arr.map(a => ({ id: a[0], fen: a[1], moves: a[2].split(' '), rating: a[3], themes: a[4].split(' ') }));
    data.byId = new Map(data.map(p => [p.id, p]));
    return data;
  })();
  return loading;
}
export const puzzleById = id => data && data.byId.get(id);

function lowerBound(r) { let lo = 0, hi = data.length; while (lo < hi) { const m = (lo + hi) >> 1; if (data[m].rating < r) lo = m + 1; else hi = m; } return lo; }

// Themes you fail most (from puzzle stats + game profile).
export function weakThemes(n = 4) {
  const st = S().pz.themes; const out = [];
  for (const [t, [ok, tot]] of Object.entries(st)) if (tot >= 4 && TRACK.has(t)) out.push([t, (ok + 1) / (tot + 2)]);
  const g = S().profileMotifs || {};
  const map = { hangingPiece: 'hangingPiece', fork: 'fork', mate: 'mateIn2', mateThreat: 'quietMove', capture: 'hangingPiece' };
  for (const [m, c] of Object.entries(g)) if (map[m] && c >= 2) out.push([map[m], 0.4 - Math.min(0.3, c / 40)]);
  out.sort((a, b) => a[1] - b[1]);
  return [...new Set(out.map(x => x[0]))].slice(0, n);
}

// Pick a puzzle. opts: {target, themes:[any of], exclude:Set, minLen, maxLen, wantTheme}
export function pickPuzzle(opts = {}) {
  const st = S().pz;
  const seen = new Set(st.seen);
  let target = opts.target ?? st.rating;
  const themes = opts.themes;
  const ok = p => !seen.has(p.id) && (!themes || p.themes.some(t => themes.includes(t))) &&
    (!opts.minLen || p.moves.length >= opts.minLen) && (!opts.maxLen || p.moves.length <= opts.maxLen) &&
    (!opts.notThemes || !p.themes.some(t => opts.notThemes.includes(t)));
  for (let w = 60; w <= 1600; w *= 1.6) {
    const a = lowerBound(target - w), b = lowerBound(target + w);
    const cands = [];
    if (b <= a) continue;
    const tries = Math.min(4000, (b - a) * 3);
    for (let k = 0; k < tries && cands.length < 25; k++) {
      const j = a + Math.floor(Math.random() * (b - a));
      if (ok(data[j])) cands.push(data[j]);
    }
    if (cands.length) return cands[Math.floor(Math.random() * cands.length)];
  }
  return data[Math.floor(Math.random() * data.length)];
}

// The main adaptive pick: beginner-focused, steered by your weak themes.
export function adaptivePick() {
  const r = S().pz.rating;
  const weak = weakThemes();
  const roll = Math.random();
  const beginner = r < 1000;
  if (weak.length && roll < 0.35) return pickPuzzle({ themes: [weak[Math.floor(Math.random() * weak.length)]], maxLen: beginner ? 4 : 0 });
  if (beginner && roll < 0.85) return pickPuzzle({ themes: BASIC_THEMES, maxLen: r < 700 ? 2 : 4 });
  return pickPuzzle({ maxLen: beginner ? 4 : 0 });
}

export function markSeen(id) {
  const st = S().pz;
  st.seen.push(id);
  if (st.seen.length > 6000) st.seen.splice(0, st.seen.length - 6000);
}

// Rating update; returns delta.
export function ratePuzzle(p, win) {
  const st = S().pz;
  const E = 1 / (1 + Math.pow(10, (p.rating - st.rating) / 400));
  const K = Math.max(12, Math.min(60, st.rd / 4));
  const delta = Math.round(K * ((win ? 1 : 0) - E));
  st.rating = Math.max(100, st.rating + delta);
  st.rd = Math.max(60, st.rd * 0.97);
  st.best = Math.max(st.best || 0, st.rating);
  st.history.push([Date.now(), st.rating]);
  if (st.history.length > 3000) st.history.splice(0, st.history.length - 3000);
  if (win) { st.solved++; st.streak++; } else { st.failed++; st.streak = 0; }
  for (const t of p.themes) {
    if (!TRACK.has(t)) continue;
    const a = st.themes[t] || (st.themes[t] = [0, 0]);
    a[1]++; if (win) a[0]++;
  }
  save();
  return delta;
}

// ---- Redo queue (spaced repetition) ----
const DAY = 86400000;
const GAPS = [0, 1, 3, 7, 21];
export function addRedo(key, p) {
  const q = S().redo;
  let e = q.find(x => x.key === key);
  if (!e) { e = { key, p, box: 0, misses: 0, added: Date.now() }; q.push(e); }
  e.box = 0; e.misses++; e.due = Date.now() + GAPS[0] * DAY;
  if (q.length > 300) q.splice(0, q.length - 300);
  save();
}
export function redoResult(key, win) {
  const q = S().redo; const i = q.findIndex(x => x.key === key);
  if (i < 0) return;
  const e = q[i];
  if (win) { e.box++; if (e.box >= GAPS.length) q.splice(i, 1); else e.due = Date.now() + GAPS[e.box] * DAY; }
  else { e.box = 0; e.misses++; e.due = Date.now() + GAPS[0] * DAY; }
  save();
}
export function dueRedos() { const now = Date.now(); return S().redo.filter(e => e.due <= now).sort((a, b) => a.due - b.due); }
