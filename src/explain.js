// Plain-language explanations built from engine lines and board facts.
import { Chess } from 'chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const PNAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export function mk(uci) { return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }; }
function tryMove(c, uci) { try { return c.move(mk(uci)); } catch (e) { return null; } }
export function material(c, color) {
  let s = 0;
  for (const row of c.board()) for (const p of row) if (p && p.color === color) s += VAL[p.type];
  return s;
}
const other = c => (c === 'w' ? 'b' : 'w');

export function sanOf(fen, uci) { const c = new Chess(fen); const m = tryMove(c, uci); return m ? m.san : uci; }

// Material won (+) or lost (-) for the side to move over the first plies of a line.
export function lineGain(fen, pv, plies = 8) {
  const c = new Chess(fen); const me = c.turn();
  const start = material(c, me) - material(c, other(me));
  let mate = false;
  for (let i = 0; i < Math.min(plies, pv.length); i++) {
    if (!tryMove(c, pv[i])) break;
    if (c.isCheckmate()) { mate = (i % 2 === 0); break; }
  }
  // Let pending recaptures settle: stop counting on a move that just captured if opponent can recapture
  const end = material(c, me) - material(c, other(me));
  return { gain: end - start, mate };
}

function undefended(c, sq, color) { return c.attackers(sq, color).length === 0; }

// Facts about a single move in a position.
export function moveFacts(fen, uci) {
  const c = new Chess(fen);
  const me = c.turn(), them = other(me);
  const mover = c.get(uci.slice(0, 2));
  const target = c.get(uci.slice(2, 4));
  const defendedBefore = target ? !undefended(c, uci.slice(2, 4), them) : false;
  const m = tryMove(c, uci);
  if (!m) return null;
  const f = { san: m.san, piece: mover.type, captured: m.captured, check: c.inCheck(), mate: c.isCheckmate(), promotion: m.promotion, tags: [] };
  if (f.mate) f.tags.push('mate');
  if (m.captured) {
    const free = !defendedBefore || VAL[m.captured] > VAL[mover.type];
    f.free = free;
    f.tags.push(free ? 'freePiece' : 'capture');
  }
  if (f.check && !f.mate) f.tags.push('check');
  if (m.promotion) f.tags.push('promotion');
  // Fork: the moved piece now attacks 2+ valuable or loose targets.
  const to = m.to;
  const targets = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== them) continue;
    if (!c.attackers(p.square, me).includes(to)) continue;
    if (p.type === 'k' || VAL[p.type] > VAL[mover.type] || undefended(c, p.square, them)) targets.push(p);
  }
  if (targets.length >= 2) { f.tags.push('fork'); f.forked = targets; }
  // Threatens mate next move?
  if (!c.inCheck() && !c.isGameOver()) {
    const parts = c.fen().split(' '); parts[1] = me; parts[3] = '-';
    try {
      const t = new Chess(parts.join(' '));
      for (const mm of t.moves({ verbose: true })) {
        t.move(mm);
        if (t.isCheckmate()) { f.tags.push('mateThreat'); f.mateSq = mm.to; t.undo(); break; }
        t.undo();
      }
    } catch (e) {}
  }
  // Hangs itself?
  const attackedBy = c.attackers(to, them);
  if (attackedBy.length && undefended(c, to, me) && VAL[mover.type] >= 3) f.hangs = true;
  return f;
}

function listPieces(ps) {
  const names = ps.map(p => p.type === 'k' ? 'king' : `${PNAME[p.type]} on ${p.square}`);
  return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
}

function gainWords(g) {
  if (g >= 8) return 'which wins a queen\'s worth of material';
  if (g >= 4.5) return 'which wins a rook\'s worth of material';
  if (g >= 2.5) return 'which wins a piece';
  if (g >= 1) return 'which wins a pawn';
  return '';
}

// Why is this the good move? line = {move, cp, mate, pv} from the mover's side.
export function explainGood(fen, line) {
  if (!line) return '';
  const f = moveFacts(fen, line.move);
  if (!f) return '';
  const mateIn = line.mate && line.mate > 0 ? line.mate : 0;
  const out = [];
  if (f.mate) return `${f.san} is checkmate.`;
  if (f.free && f.captured) out.push(`${f.san} takes the ${PNAME[f.captured]} for free, because nothing protects it.`);
  else if (f.captured && VAL[f.captured] > VAL[f.piece]) out.push(`${f.san} trades your ${PNAME[f.piece]} for their more valuable ${PNAME[f.captured]}.`);
  if (f.tags.includes('fork')) out.push(`${f.san} attacks two things at once (the ${listPieces(f.forked)}). They can only save one.`);
  if (f.check && !out.length) out.push(`${f.san} is a check, so your opponent has to deal with it before anything else.`);
  if (f.tags.includes('mateThreat')) out.push(`It also threatens checkmate on ${f.mateSq}.`);
  if (f.promotion) out.push(`The pawn becomes a ${PNAME[f.promotion]}.`);
  if (mateIn) out.push(mateIn === 1 ? '' : `This line ends in checkmate in ${mateIn} moves.`);
  else {
    const g = lineGain(fen, line.pv || [line.move]).gain;
    const w = gainWords(g);
    if (w && !(f.free && g < VAL[f.captured || 'p'] + 0.5)) out.push(`Following up correctly, this is the line ${w}.`);
    if (!out.length) {
      if (f.captured) out.push(`${f.san} captures the ${PNAME[f.captured]} and comes out ahead.`);
      else if (g <= 0 && (line.cp ?? 0) > 150) out.push(`${f.san} is a quiet move that improves your position. Your pieces work together better afterwards, and the opponent has no good answer.`);
      else out.push(`${f.san} is the strongest move here: it keeps your pieces safe and improves your position.`);
    }
  }
  const sanLine = sanLine3(fen, line.pv || []);
  if (sanLine) out.push(`The main line goes ${sanLine}.`);
  return out.filter(Boolean).join(' ');
}

export function sanLine3(fen, pv, n = 5) {
  const c = new Chess(fen); const out = [];
  let num = +fen.split(' ')[5]; let turn = c.turn();
  for (let i = 0; i < Math.min(n, pv.length); i++) {
    const m = tryMove(c, pv[i]); if (!m) break;
    out.push((turn === 'w' ? `${num}.` : (i === 0 ? `${num}...` : '')) + m.san);
    if (turn === 'b') num++;
    turn = other(turn);
  }
  return out.join(' ');
}

// Why is the played move bad? reply = best line for the opponent after the move.
export function explainBad(fen, played, reply) {
  const c = new Chess(fen);
  const pm = tryMove(c, played);
  if (!pm) return '';
  const after = c.fen();
  if (!reply || !reply.move) return `${pm.san} lets your opponent take over.`;
  const rf = moveFacts(after, reply.move);
  if (!rf) return '';
  const intro = `After ${pm.san}, your opponent can play ${rf.san}`;
  if (rf.mate) return `${intro}, which is checkmate.`;
  if (reply.mate && reply.mate > 0) return `${intro}, and they can force checkmate in ${reply.mate}.`;
  if (rf.captured && rf.free) {
    const self = rf.captured && pm.to === reply.move.slice(2, 4) ? ' The piece you just moved was not protected.' : ' It was left without protection.';
    return `${intro}, which takes your ${PNAME[rf.captured]} for free.${self}`;
  }
  if (rf.tags.includes('fork')) return `${intro}, which attacks your ${listPieces(rf.forked)} at the same time. You can't save both.`;
  const g = lineGain(after, reply.pv || [reply.move]).gain;
  if (g >= 1) return `${intro}. ${g >= 2.5 ? 'That line wins a piece from you' : 'That line wins material from you'} (${sanLine3(after, reply.pv || [], 6)}).`;
  if (rf.tags.includes('mateThreat')) return `${intro}, threatening checkmate.`;
  return `${intro}, and their position becomes much better (${sanLine3(after, reply.pv || [], 6)}).`;
}

// Short hint for a position given the best move.
export function hintFor(fen, line, level = 1) {
  const f = moveFacts(fen, line.move);
  if (!f) return 'Look for checks, captures and threats.';
  if (level === 1) {
    if (f.mate || (line.mate && line.mate > 0)) return 'There is a checkmate here. Look at every check.';
    if (f.free) return 'One of their pieces is not protected. Can you take it?';
    if (f.tags.includes('fork')) return 'One move can attack two things at once.';
    if (f.check) return 'Start with a check.';
    if (f.captured) return 'Look at the captures.';
    if (f.tags.includes('mateThreat')) return 'Find a move that threatens checkmate.';
    return 'No capture or check this time. Which piece can you improve, or which threat do you need to stop?';
  }
  if (level === 2) return `Move your ${PNAME[f.piece]} on ${line.move.slice(0, 2)}.`;
  return `The move is ${f.san}.`;
}

// Classify a missed best move to a theme name for the profile.
export function motifOf(fen, line) {
  if (!line) return 'other';
  const f = moveFacts(fen, line.move);
  if (!f) return 'other';
  if (f.mate || (line.mate && line.mate > 0 && line.mate <= 3)) return 'mate';
  if (f.tags.includes('fork')) return 'fork';
  if (f.free) return 'hangingPiece';
  if (f.captured) return 'capture';
  if (f.check) return 'check';
  if (f.tags.includes('mateThreat')) return 'mateThreat';
  return 'quiet';
}
export const MOTIF_NAMES = { mate: 'Checkmates', fork: 'Forks', hangingPiece: 'Free pieces', capture: 'Winning captures', check: 'Checks that win', mateThreat: 'Mate threats', quiet: 'Quiet strong moves', other: 'Other' };
