import { Chess } from 'chess.js';
import { makeBoard, colorName } from './board.js';
import { S, save, logDay, setting, today } from './store.js';
import { esc, dialog, sound, toast } from './ui.js';
import { analyse, cancel, scoreCp, winPct, newGame } from './engine.js';
import { explainBad, moveFacts, sanOf } from './explain.js';
import { BOTS, botById, botMove, MODES } from './bots.js';
import { taskProgress } from './daily.js';
import { openingName } from './openings.js';

const LEVELS = [150, 300, 450, 600, 800, 1000, 1300, 1600, 2000, 2600];

export function botElo(bot, mode) {
  const base = S().playElo;
  if (mode === 'adaptive') return (S().bots[bot.id]?.elo) ?? Math.max(100, base - 100);
  return Math.max(100, base + MODES[mode].off);
}

function initials(name) { return name.split(' ').map(w => w[0]).join('').slice(0, 2); }
export function avatar(bot, size = 56) {
  if (!bot) return `<span class="avatar" style="--c:#333;width:${size}px;height:${size}px">SF</span>`;
  return `<span class="avatar" style="--c:${bot.color};width:${size}px;height:${size}px">${esc(initials(bot.name))}</span>`;
}

export function playMenu(root) {
  const last = S().lastPlay || {};
  root.innerHTML = `
  <section class="page">
    <h1>Play</h1>
    <p class="lede">Play a famous-player style bot, or practise against plain Stockfish with takebacks. Your play rating: <b>${S().playElo}</b>.</p>
    <div class="row wrap gap">
      <label>Mode <select id="pmode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}" ${last.mode === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <label>You play <select id="pcolor"><option value="white">White</option><option value="black">Black</option><option value="random" selected>Random</option></select></label>
    </div>
    <p class="tiny muted" id="modehelp"></p>
    <div class="bots">${BOTS.map(b => {
      const st = S().bots[b.id] || {};
      return `<button class="botcard" data-bot="${b.id}">${avatar(b)}<span><b>${esc(b.name)}</b> <small>${esc(b.era)}</small><br><span class="muted">${esc(b.style)}</span><br><small>${st.w || 0} wins · ${st.l || 0} losses · ${st.d || 0} draws${st.elo ? ` · adaptive level ${st.elo}` : ''}</small></span></button>`;
    }).join('')}</div>
    <h2>Stockfish practice</h2>
    <p class="muted">Plain engine at the level you pick. Takebacks and hints are always on, plus the "checks, captures, threats?" reminder.</p>
    <div class="row wrap gap"><label>Level <input type="range" id="sflevel" min="1" max="10" value="${last.level || 2}"></label><b id="sflabel"></b><button class="btn" id="sfgo">Start practice game</button></div>
    <p class="tiny muted">Bots are style imitations built from each player's favourite openings and playing style. They are not the real players.</p>
  </section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  const help = { easy: 'Easy: a bit below your level.', balanced: 'Balanced: about your level.', challenging: 'Challenging: clearly stronger than you.', adaptive: 'Adaptive: starts easy and gets stronger each time you win, weaker when you lose.' };
  const upd = () => { $('#modehelp').textContent = help[$('#pmode').value]; $('#sflabel').textContent = `Level ${$('#sflevel').value} (about ${LEVELS[$('#sflevel').value - 1]} rating)`; };
  $('#pmode').onchange = upd; $('#sflevel').oninput = upd; upd();
  const color = () => { const v = $('#pcolor').value; return v === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : v; };
  root.querySelectorAll('[data-bot]').forEach(b => b.onclick = () => {
    S().lastPlay = { ...S().lastPlay, mode: $('#pmode').value }; save();
    location.hash = `play-${b.dataset.bot}-${$('#pmode').value}-${color()}`;
  });
  $('#sfgo').onclick = () => { S().lastPlay = { ...S().lastPlay, level: +$('#sflevel').value }; save(); location.hash = `play-stockfish-${$('#sflevel').value}-${color()}`; };
}

// Blunder check threshold, fading as you blunder less.
function blunderThreshold() {
  if (!setting('blunderCheck')) return null;
  const h = S().blunderHist.slice(-5);
  if (setting('blunderAuto') && h.length >= 5) {
    const avg = h.reduce((a, b) => a + b, 0) / h.length;
    if (avg === 0) return null;           // you've earned it: off
    if (avg <= 1) return 28;              // only big blunders
  }
  return 16;
}

export async function gameView(root, params) {
  // params: {opp: botId|'stockfish', mode|level, color}
  const isSF = params.opp === 'stockfish';
  const bot = isSF ? null : botById(params.opp);
  if (!isSF && !bot) { playMenu(root); return; }
  if (isSF) params.mode = String(Math.max(1, Math.min(10, Math.round(+params.mode) || 2)));
  const mode = isSF ? null : (MODES[params.mode] ? params.mode : 'balanced');
  const elo = isSF ? LEVELS[(+params.mode || 2) - 1] : botElo(bot, mode);
  const userColor = params.color === 'black' ? 'black' : 'white';
  const uc = userColor[0];
  const name = isSF ? `Stockfish level ${params.mode}` : bot.name;
  const takebacks = isSF || setting('takebacks');
  root.innerHTML = `
  <section class="play">
    <div class="board-col">
      <div class="cct" id="cct" hidden>Before you move: <b>checks? captures? threats?</b></div>
      <div id="gb" class="board"></div>
    </div>
    <aside class="side">
      <div class="opp">${avatar(bot)}<div><b>${esc(name)}</b><br><small class="muted">${isSF ? 'Plain engine' : `${MODES[mode].name} · plays like ${elo}`}</small></div></div>
      <div class="bubble" id="say"></div>
      <div id="gstatus" class="status"></div>
      <div id="moves" class="moves"></div>
      <div class="row wrap">
        ${takebacks ? '<button class="btn ghost" id="takeback">Take back</button>' : ''}
        ${isSF ? '<button class="btn ghost" id="hint">Hint</button>' : ''}
        <button class="btn ghost" id="flip">Flip board</button>
        <button class="btn ghost" id="resign">Resign</button>
      </div>
      <div class="row wrap" id="after" hidden><button class="btn" id="review">Review this game</button><button class="btn ghost" id="again">Play again</button><a class="btn ghost" href="#play">Other opponent</a></div>
      <p class="tiny muted" id="bcinfo"></p>
    </aside>
  </section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  const say = (t) => { if (!bot || !t) return; $('#say').textContent = t; $('#say').classList.add('on'); };
  const status = (h, cls = '') => { $('#gstatus').innerHTML = h; $('#gstatus').className = 'status ' + cls; };
  let over = false, warnings = 0, pre = null, thinking = false, saidGood = false, saidBad = false;
  const thr = blunderThreshold();
  $('#bcinfo').textContent = thr === null ? (setting('blunderCheck') ? 'Blunder check has switched itself off: you haven\'t blundered in your last 5 games.' : '') : `Blunder check is on${thr > 20 ? ' (only big blunders, since you\'ve improved)' : ''}. You can turn it off in Settings.`;
  newGame();

  const board = makeBoard($('#gb'), {
    orientation: userColor, userColor,
    beforeMove: (uci, chess) => blunderCheck(uci, chess),
    onMove: () => afterUser(),
  });
  say(bot?.lines.hi);

  function renderMoves() {
    const h = board.chess.history();
    let s = '';
    for (let i = 0; i < h.length; i += 2) s += `<span class="mn">${i / 2 + 1}.</span><span>${esc(h[i])}</span><span>${esc(h[i + 1] || '')}</span>`;
    $('#moves').innerHTML = s;
    $('#moves').scrollTop = 1e6;
  }

  function startUserTurn() {
    if (over) return;
    renderMoves();
    status('<b>Your move.</b>');
    $('#cct').hidden = !(isSF ? setting('cctReminder') : (setting('cctReminder') && S().playElo < 800));
    if (thr !== null) {
      const fen = board.chess.fen();
      pre = { fen, p: analyse(fen, { depth: 10, multipv: 3, tag: 'bc' }) };
    }
  }

  async function blunderCheck(uci, chess) {
    if (thr === null || !pre || pre.fen !== chess.fen()) return true;
    const res = await Promise.race([pre.p, new Promise(r => setTimeout(() => r(null), 3000))]);
    if (!res || !res.lines.length) return true;
    const bestWp = winPct(scoreCp(res.lines[0]));
    if (res.lines.find(l => l.move === uci && bestWp - winPct(scoreCp(l)) < thr)) return true;
    const c = new Chess(chess.fen());
    try { c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch (e) { return true; }
    if (c.isGameOver()) return true;
    const r2 = await analyse(c.fen(), { depth: 9, tag: 'bc', urgent: true });
    if (!r2 || !r2.lines.length) return true;
    const wp = 100 - winPct(scoreCp(r2.lines[0]));
    if (bestWp - wp < thr) return true;
    const f = moveFacts(c.fen(), r2.lines[0].move);
    if (!f || !(f.captured || f.mate || (r2.lines[0].mate > 0) || f.tags.includes('fork'))) return true;
    warnings++;
    const why = explainBad(chess.fen(), uci, r2.lines[0]);
    const choice = await dialog(`<h3>Blunder check</h3><p>${esc(why)}</p><p class="muted">Are you sure?</p>`,
      [{ label: 'Play it anyway', value: true }, { label: 'Let me rethink', value: false, primary: true }]);
    return choice;
  }

  function afterUser() {
    renderMoves();
    $('#cct').hidden = true;
    if (checkOver()) return;
    botTurn();
  }

  async function botTurn() {
    thinking = true;
    board.lock();
    status(`${esc(name)} is thinking…`);
    const h = board.chess.history();
    const fen = board.chess.fen();
    const t0 = Date.now();
    const mv = await botMove(bot, fen, elo, h);
    if (over || board.chess.fen() !== fen) { thinking = false; return; }
    const wait = Math.max(0, 450 + Math.random() * 500 - (Date.now() - t0));
    await new Promise(r => setTimeout(r, wait));
    if (over || board.chess.fen() !== fen) { thinking = false; return; }
    const m = board.play(mv);
    thinking = false;
    board.lock(false);
    if (m && m.captured && bot && Math.random() < 0.5) say(bot.lines.cap);
    if (checkOver()) return;
    commentary();
    startUserTurn();
  }

  async function commentary() {
    if (!bot) return;
    const r = await analyse(board.chess.fen(), { depth: 8, tag: 'bot' });
    if (!r || !r.lines[0]) return;
    const userWp = winPct(scoreCp(r.lines[0]));
    if (userWp < 20 && !saidGood) { saidGood = true; say(bot.lines.good); }
    else if (userWp > 80 && !saidBad) { saidBad = true; say(bot.lines.bad); }
  }

  function checkOver() {
    const c = board.chess;
    if (!c.isGameOver()) return false;
    let result;
    if (c.isCheckmate()) result = c.turn() === uc ? 'loss' : 'win';
    else result = 'draw';
    end(result, c.isCheckmate() ? 'checkmate' : c.isStalemate() ? 'stalemate' : c.isThreefoldRepetition() ? 'repetition' : c.isInsufficientMaterial() ? 'insufficient material' : 'draw');
    return true;
  }

  function end(result, how) {
    if (over) return;
    over = true; cancel('bc'); cancel('bot');
    board.lock();
    $('#cct').hidden = true;
    renderMoves();
    const c = board.chess;
    const res = result === 'win' ? (uc === 'w' ? '1-0' : '0-1') : result === 'loss' ? (uc === 'w' ? '0-1' : '1-0') : '1/2-1/2';
    c.setHeader('Event', isSF ? 'Stockfish practice' : `${name} bot (${MODES[mode].name})`);
    c.setHeader('Site', 'Chess coach');
    c.setHeader('Date', today().replace(/-/g, '.'));
    c.setHeader('White', uc === 'w' ? 'You' : name);
    c.setHeader('Black', uc === 'b' ? 'You' : name);
    c.setHeader('Result', res);
    const pgn = c.pgn();
    const id = 'g' + Date.now().toString(36);
    S().games.push({ id, pgn, white: uc === 'w' ? 'You' : name, black: uc === 'b' ? 'You' : name, color: userColor, result: res, my: result, date: today(), source: isSF ? 'practice' : 'bot', bot: bot?.id, opening: openingName(c.history({ verbose: true }).map(m => m.after)), plies: c.history().length });
    if (S().games.length > 400) S().games.splice(0, S().games.length - 400);
    // ratings
    const score = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
    const E = 1 / (1 + Math.pow(10, (elo - S().playElo) / 400));
    if (c.history().length >= 10) S().playElo = Math.max(100, Math.round(S().playElo + 40 * (score - E)));
    if (bot) {
      const st = S().bots[bot.id] || (S().bots[bot.id] = { w: 0, l: 0, d: 0 });
      st[result === 'win' ? 'w' : result === 'loss' ? 'l' : 'd']++;
      if (mode === 'adaptive') st.elo = Math.max(100, Math.min(2600, elo + (result === 'win' ? 75 : result === 'loss' ? -50 : 15)));
      say(bot.lines[result === 'win' ? 'lose' : result === 'loss' ? 'win' : 'draw']);
    }
    S().blunderHist.push(warnings);
    if (S().blunderHist.length > 20) S().blunderHist.shift();
    logDay('games');
    taskProgress('bot');
    save();
    status(`<b>${result === 'win' ? 'You won!' : result === 'loss' ? 'You lost.' : 'Draw.'}</b> (${esc(how)}) Your play rating is now ${S().playElo}.`, result === 'win' ? 'good' : result === 'loss' ? 'bad' : '');
    $('#after').hidden = false;
    $('#review').onclick = () => { location.hash = 'review-' + id; };
  }

  $('#flip').onclick = () => board.flip();
  $('#resign').onclick = async () => { if (over) return; const ok = await dialog('<p>Resign this game?</p>', [{ label: 'Keep playing', value: false }, { label: 'Resign', value: true, primary: true }]); if (ok) end('loss', 'resigned'); };
  $('#again').onclick = () => { const h = location.hash; location.hash = '#play'; setTimeout(() => { location.hash = h; }, 0); };
  if ($('#takeback')) $('#takeback').onclick = () => {
    if (over || thinking) return;
    const c = board.chess;
    if (c.turn() === uc && c.history().length >= 2) board.undo(2);
    else if (c.turn() !== uc && c.history().length >= 1) board.undo(1);
    board.lock(false);
    startUserTurn();
  };
  if ($('#hint')) $('#hint').onclick = async () => {
    if (over || thinking) return;
    const r = await analyse(board.chess.fen(), { depth: 12, tag: 'bc', urgent: true });
    if (r && r.lines[0]) { board.clearShapes(); board.arrow(r.lines[0].move, 'blue'); toast('Hint: ' + sanOf(board.chess.fen(), r.lines[0].move)); }
  };

  if (userColor === 'black') botTurn(); else startUserTurn();
  return () => { over = true; cancel('bc'); cancel('bot'); board.destroy(); };
}
