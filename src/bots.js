// Famous-player style bots. Style imitations, not the real players: an opening repertoire
// based on each player's favourite openings plus a Stockfish-based move picker with a style bias.
import { Chess } from 'chess.js';
import { analyse, scoreCp } from './engine.js';
import { VAL } from './explain.js';

export const BOTS = [
  {
    id: 'morphy', name: 'Morphy', era: '1850s', color: '#2f6f8f',
    style: 'Fast development, open lines, and attacks before you have castled.',
    bias: { develop: 40, check: 25, capture: 10, kingAttack: 20, sac: 15 }, temp: 1.0,
    white: ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'e4 e5 f4', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4', 'e4 d5 exd5 Qxd5 Nc3'],
    black: ['e4 e5 Nf3 Nc6', 'e4 e5 Nf3 d6', 'd4 d5 c4 e6', 'd4 d5', 'c4 e5', 'Nf3 d5'],
    lines: { hi: 'Let us play an open game, the way chess should be played.', cap: 'Thank you for the material.', good: 'My pieces are all in play. Are yours?', bad: 'Hm. You defend well.', blunder: 'A piece left alone is a piece lost.', win: 'A brisk game. Develop faster next time!', lose: 'Well played. You attacked like a master.', draw: 'A fair result.' },
  },
  {
    id: 'capablanca', name: 'Capablanca', era: '1920s', color: '#6b5b95',
    style: 'Simple, clear moves. Trades pieces when ahead and wins the endgame.',
    bias: { trade: 35, endgameKing: 25, safe: 20 }, temp: 0.7,
    white: ['d4 d5 c4 e6 Nc3 Nf6 Bg5', 'd4 Nf6 c4 e6 Nc3', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', 'd4 d5 Nf3 Nf6 c4'],
    black: ['e4 e5 Nf3 Nc6', 'd4 d5 c4 e6', 'd4 Nf6 c4 e6', 'e4 e5 Nf3 Nc6 Bb5 a6', 'c4 e5', 'Nf3 d5'],
    lines: { hi: 'Keep it simple. The endgame will tell the truth.', cap: 'A clean trade.', good: 'The position plays itself now.', bad: 'Interesting. I must be careful.', blunder: 'Simple chess punishes loose pieces.', win: 'Clear and simple. Study endgames, they are the key.', lose: 'Excellent technique!', draw: 'Balanced to the end.' },
  },
  {
    id: 'fischer', name: 'Fischer', era: '1970s', color: '#b5432f',
    style: 'Plays 1.e4, sharp but clean. Punishes every loose piece.',
    bias: { bishop: 15, capture: 10, check: 10 }, temp: 0.45,
    white: ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bc4', 'e4 e6 d4 d5 Nc3 Bb4 e5', 'e4 c6 Nc3 d5 Nf3', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
    black: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'd4 Nf6 c4 g6 Nc3 Bg7', 'd4 Nf6 c4 g6 Nc3 d5', 'c4 Nf6', 'Nf3 Nf6 c4 g6'],
    lines: { hi: 'Best by test: 1.e4.', cap: 'That was a free piece.', good: 'You are in trouble.', bad: 'Not bad. Not bad at all.', blunder: 'You hung that.', win: 'Check every move for loose pieces next time.', lose: 'You outplayed me. Well done.', draw: 'Draw. I wanted more.' },
  },
  {
    id: 'tal', name: 'Tal', era: '1960s', color: '#c0392b',
    style: 'Wild sacrifices and attacks. Makes the board dangerous for both sides.',
    bias: { sac: 60, check: 35, capture: 15, kingAttack: 30 }, temp: 1.4,
    white: ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5', 'e4 e6 d4 d5 Nc3', 'e4 c6 d4 d5 e5', 'e4 e5 f4'],
    black: ['d4 Nf6 c4 c5 d5 e6', 'e4 c5 Nf3 e6', 'e4 e5 Nf3 Nc6', 'd4 Nf6 c4 e6', 'c4 Nf6', 'Nf3 Nf6'],
    lines: { hi: 'Let us go into the deep dark forest, where two plus two is five.', cap: 'Now the fun begins.', good: 'Your king looks lonely.', bad: 'Perhaps my sacrifice was a little too brave.', blunder: 'Ah, a gift!', win: 'A beautiful mess! Calculate deeper next time.', lose: 'You survived the storm. Bravo!', draw: 'Fire and ice, and no winner.' },
  },
  {
    id: 'petrosian', name: 'Petrosian', era: '1960s', color: '#3d7a5c',
    style: 'Iron defence. Stops your plans before you have them, then waits for a mistake.',
    bias: { safe: 45, quiet: 20, trade: 10 }, temp: 0.6,
    white: ['d4 Nf6 c4 e6 Nf3 b6 g3', 'Nf3 d5 g3', 'c4 e5 Nc3 Nf6 g3', 'd4 d5 c4 e6 Nc3 Nf6 Bg5'],
    black: ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'e4 e6 d4 d5', 'd4 Nf6 c4 e6 Nc3 Bb4', 'd4 d5 c4 e6', 'c4 e5', 'Nf3 Nf6'],
    lines: { hi: 'First make your position safe. Then we will see.', cap: 'Thank you.', good: 'You have no good moves left.', bad: 'Hmm. Careful now.', blunder: 'Patience is rewarded.', win: 'Safety first. Your attack started before your pieces were ready.', lose: 'You broke through my defence. Impressive.', draw: 'A solid draw.' },
  },
  {
    id: 'kasparov', name: 'Kasparov', era: '1990s', color: '#8e44ad',
    style: 'Energetic and deeply prepared. Grabs the initiative and never lets go.',
    bias: { check: 20, capture: 15, kingAttack: 25, develop: 15 }, temp: 0.55,
    white: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3', 'd4 Nf6 c4 e6 Nf3 d5 Nc3', 'd4 d5 c4 e6 Nc3', 'e4 e5 Nf3 Nc6 d4'],
    black: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'd4 Nf6 c4 g6 Nc3 d5', 'c4 Nf6', 'Nf3 Nf6'],
    lines: { hi: 'I know this opening very well. Do you?', cap: 'Material and the initiative.', good: 'The pressure is building.', bad: 'You found good moves. Keep going.', blunder: 'That was a serious mistake.', win: 'You need to fight for the initiative, not wait.', lose: 'A strong game. You earned it.', draw: 'A hard-fought draw.' },
  },
  {
    id: 'polgar', name: 'Judit Polgar', era: '2000s', color: '#d35400',
    style: 'Fearless attacker. Goes straight for your king.',
    bias: { kingAttack: 45, check: 30, sac: 30, capture: 10 }, temp: 0.9,
    white: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', 'e4 e6 d4 d5 Nc3', 'e4 c6 d4 d5 e5'],
    black: ['e4 c5 Nf3 d6', 'd4 Nf6 c4 g6 Nc3 Bg7', 'd4 Nf6 c4 e6', 'c4 c5', 'Nf3 Nf6'],
    lines: { hi: 'I hope your king is comfortable. Not for long.', cap: 'Mine now.', good: 'Here comes the attack.', bad: 'You defend bravely.', blunder: 'You left the door open.', win: 'Keep your king safe and your pieces protected.', lose: 'Great game! You held off the attack.', draw: 'A battle with no winner.' },
  },
  {
    id: 'carlsen', name: 'Carlsen', era: '2010s', color: '#1f6f8b',
    style: 'Plays anything, then squeezes small advantages until you crack.',
    bias: { trade: 15, endgameKing: 20, safe: 15 }, temp: 0.5,
    white: ['e4 e5 Nf3 Nc6 Bb5 Nf6 d3', 'd4 Nf6 c4 e6 Nf3 d5 Nc3', 'Nf3 d5 g3', 'e4 c5 Nf3 Nc6 Bb5', 'c4 e5 Nc3 Nf6 g3'],
    black: ['e4 e5 Nf3 Nc6 Bb5 Nf6', 'e4 c5 Nf3 Nc6', 'd4 Nf6 c4 e6', 'd4 d5 c4 e6', 'c4 e5', 'Nf3 d5'],
    lines: { hi: 'Let us just play some chess.', cap: 'Small edge. That is enough.', good: 'I like my position.', bad: 'Hm, not what I expected.', blunder: 'You have to look at every piece every move.', win: 'Good fight. You lose focus in long games.', lose: 'Very well played.', draw: 'Draw. Fair enough.' },
  },
];
export const botById = id => BOTS.find(b => b.id === id);

export const MODES = {
  easy: { name: 'Easy', off: -200 },
  balanced: { name: 'Balanced', off: 0 },
  challenging: { name: 'Challenging', off: 250 },
  adaptive: { name: 'Adaptive', off: 0 },
};

// Opening book move for this bot, given moves so far (SAN list).
export function bookMove(bot, color, sanHistory) {
  const lines = color === 'w' ? bot.white : bot.black;
  const n = sanHistory.length;
  const cands = [];
  for (const l of lines) {
    const mv = l.split(' ');
    if (mv.length <= n) continue;
    let ok = true;
    for (let i = 0; i < n; i++) if (mv[i] !== sanHistory[i]) { ok = false; break; }
    if (ok) cands.push(mv[n]);
  }
  if (!cands.length) return null;
  return cands[Math.floor(Math.random() * cands.length)];
}

function styleBonus(bot, c, uci) {
  const b = bot.bias || {};
  const me = c.turn();
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  const piece = c.get(from);
  const target = c.get(to);
  let s = 0;
  const totalMat = c.board().flat().filter(Boolean).reduce((a, p) => a + VAL[p.type], 0);
  const endgame = totalMat < 30;
  let mv;
  try { mv = c.move({ from, to, promotion: uci[4] }); } catch (e) { return 0; }
  const check = c.inCheck();
  const enemyKing = c.board().flat().find(p => p && p.type === 'k' && p.color !== me);
  const them = me === 'w' ? 'b' : 'w';
  const hanging = c.attackers(to, them).length > 0 && c.attackers(to, me).length === 0;
  c.undo();
  if (b.check && check) s += b.check;
  if (b.capture && target) s += b.capture;
  if (b.sac && hanging && piece.type !== 'p' && !target) s += b.sac;
  if (b.trade && target && Math.abs(VAL[target.type] - VAL[piece.type]) <= 0.5 && target.type !== 'p') s += b.trade;
  if (b.safe && hanging) s -= b.safe;
  if (b.quiet && !target && !check) s += b.quiet;
  if (b.bishop && piece.type === 'b') s += b.bishop;
  if (b.develop && c.history().length < 20 && (piece.type === 'n' || piece.type === 'b') && (from[1] === '1' || from[1] === '8')) s += b.develop;
  if (b.develop && mv.flags.includes('k')) s += b.develop;
  if (b.kingAttack && enemyKing) {
    const dist = (a, z) => Math.max(Math.abs(a.charCodeAt(0) - z.charCodeAt(0)), Math.abs(+a[1] - +z[1]));
    if (dist(to, enemyKing.square) < dist(from, enemyKing.square) && piece.type !== 'k') s += b.kingAttack * 0.6;
  }
  if (b.endgameKing && endgame && piece.type === 'k') s += b.endgameKing;
  return s;
}

// Pick a move at strength `elo` (100..2600) for this bot. Returns uci.
export async function botMove(bot, fen, elo, history) {
  const c = new Chess(fen);
  const legal = c.moves({ verbose: true });
  if (!legal.length) return null;
  // Opening book
  if (history.length < 14 && bot && Math.random() < 0.95) {
    const san = bookMove(bot, c.turn(), history);
    if (san) { const m = legal.find(x => x.san === san); if (m) return m.from + m.to + (m.promotion || ''); }
  }
  const depth = elo < 600 ? 5 : elo < 1000 ? 7 : elo < 1500 ? 9 : elo < 2000 ? 12 : 15;
  const multipv = Math.min(legal.length, elo < 1500 ? 8 : 5);
  const res = await analyse(fen, { depth, multipv, tag: 'bot', urgent: true });
  if (!res || !res.lines.length) { const m = legal[Math.floor(Math.random() * legal.length)]; return m.from + m.to + (m.promotion || ''); }
  // Human-like blunders at low ratings.
  const pBlunder = Math.max(0.0, Math.min(0.42, (1250 - elo) / 2200));
  if (Math.random() < pBlunder) {
    const natural = legal.filter(m => m.captured || m.san.includes('+') || 'nbq'.includes(m.piece));
    const pool = natural.length && Math.random() < 0.6 ? natural : legal;
    const m = pool[Math.floor(Math.random() * pool.length)];
    return m.from + m.to + (m.promotion || '');
  }
  const T = Math.max(8, (2300 - elo) / 5) * (bot ? bot.temp : 1);
  const scored = res.lines.map(l => {
    let v = Math.max(-1500, Math.min(1500, scoreCp(l)));
    if (bot) v += styleBonus(bot, new Chess(fen), l.move);
    return { move: l.move, v };
  });
  const mx = Math.max(...scored.map(s => s.v));
  const w = scored.map(s => Math.exp((s.v - mx) / T));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < scored.length; i++) { r -= w[i]; if (r <= 0) return scored[i].move; }
  return scored[0].move;
}
