// Local state, saved in the browser (and mirrored to the artifact db when available).
const KEY = 'chesscoach.v1';

export const DEFAULT_SETTINGS = {
  blunderCheck: true,     // warn before hanging a piece in bot / practice games
  blunderAuto: true,      // warnings fade out as you stop blundering
  cctReminder: true,      // "checks, captures, threats?" banner
  coachHints: true,       // hints in coach review
  showDests: true,        // dots for legal moves
  sound: true,
  autoQueen: false,
  takebacks: true,
  boardTheme: 'brown',
  analysisDepth: 16,
  strongEngine: false,
  features: {
    daily: true, puzzles: true, bestmove: true, attack: true, long: true, hanging: true, redo: true,
    bots: true, practice: true, review: true, openings: true, endgames: true, profile: true, progress: true,
  },
  plan: { puzzles: 10, redo: 3, opening: true, endgame: true, bot: true },
};

function fresh() {
  return {
    v: 2,
    created: Date.now(),
    settings: structuredClone(DEFAULT_SETTINGS),
    pz: { rating: 400, rd: 300, solved: 0, failed: 0, streak: 0, best: 400, history: [], themes: {}, seen: [] },
    modes: {},            // per-mode stats {bestmove:{tries, best, good}, ...}
    redo: [],             // [{key, p (puzzle obj), due, box, misses}]
    personal: [],         // engine puzzles made from your games
    games: [],            // [{id, pgn, white, black, color, result, date, source, bot, opening, review}]
    bots: {},             // botId: {elo, w, l, d}
    playElo: 300,
    openings: {},         // lineId: {box, due, reps, lapses}
    endgames: {},         // drillId: {done, best}
    daily: null,          // {date, tasks:[...]}
    log: {},              // 'YYYY-MM-DD': {p, ok, games, reviews}
    blunderHist: [],      // blunders per finished game (for auto-fade)
  };
}

function merge(def, val) {
  if (val === undefined || val === null) return def;
  if (typeof def !== 'object' || Array.isArray(def) || def === null) return val;
  const out = { ...def };
  for (const k of Object.keys(val)) out[k] = (k in def) ? merge(def[k], val[k]) : val[k];
  return out;
}

let state = fresh();
try {
  const raw = localStorage.getItem(KEY);
  if (raw) state = merge(fresh(), JSON.parse(raw));
} catch (e) { /* storage unavailable */ }
// v2: deeper default review depth
if ((state.v || 1) < 2) { if (state.settings.analysisDepth < 16) state.settings.analysisDepth = 16; state.v = 2; }

export const S = () => state;
let saveTimer = null;
const listeners = [];
export function onSave(fn) { listeners.push(fn); }

export function save() {
  clearTimeout(saveTimer);
  state.savedAt = Date.now();
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { trimForSpace(); }
    listeners.forEach(f => { try { f(state); } catch (e) {} });
  }, 250);
}

function trimForSpace() {
  // Drop the oldest reviews first if storage is full.
  for (const g of state.games.slice(0, Math.max(0, state.games.length - 40))) delete g.review;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
}

export function replaceState(obj) {
  state = merge(fresh(), obj);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
}
export function resetState() { replaceState(fresh()); }

export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function logDay(field, n = 1) {
  const t = today();
  const day = state.log[t] || (state.log[t] = {});
  day[field] = (day[field] || 0) + n;
}
export const setting = k => state.settings[k];
export const feature = k => state.settings.features[k] !== false;
