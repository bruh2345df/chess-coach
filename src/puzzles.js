import { Chess } from 'chess.js';
import { makeBoard, colorName } from './board.js';
import { S, save, logDay, setting } from './store.js';
import { esc, sound, toast } from './ui.js';
import { analyse, cancel, scoreCp, winPct } from './engine.js';
import { explainBad, explainGood, hintFor, sanOf, sanLine3 } from './explain.js';
import { loadPuzzles, adaptivePick, pickPuzzle, markSeen, ratePuzzle, addRedo, redoResult, dueRedos, puzzleById,
  THEME_INFO, themeName, ATTACK_THEMES, BASIC_THEMES, ENDGAME_THEMES, weakThemes } from './puzzledata.js';
import { taskProgress } from './daily.js';

export const MODES = {
  adaptive: { title: 'Puzzles', sub: 'Endless puzzles that match your level and focus on what you miss.' },
  basics: { title: 'Basic tactics', sub: 'Free pieces, forks, pins and short mates.' },
  hanging: { title: 'Hanging pieces', sub: 'Spot the piece that nobody protects, and take it.' },
  attack: { title: 'Attack builder', sub: 'Wins that need two or three pieces working together.' },
  long: { title: 'Think ahead', sub: 'Longer puzzles, three to five moves deep.' },
  endgame: { title: 'Endgame puzzles', sub: 'Few pieces left. Precise moves win.' },
  redo: { title: 'Redo queue', sub: 'Puzzles you missed come back until you solve them for good.' },
  personal: { title: 'Your game puzzles', sub: 'Moments from your own games where there was a better move.' },
  theme: { title: 'Theme', sub: '' },
};

const ATTACK_STEPS = [
  'Step 1: count the attackers. Which of your pieces can join the attack on their king or weak piece?',
  'Step 2: find the defender. Which enemy piece is holding everything together? Can you remove it, lure it away, or block it?',
  'Step 3: strike. Checks and captures first, in the order that leaves them no time.',
];

function nextItem(mode, theme) {
  if (mode === 'redo') { const d = dueRedos(); return d.length ? { kind: d[0].p.type, p: d[0].p.type === 'l' ? puzzleById(d[0].p.id) : d[0].p.e, key: d[0].key, redo: true } : null; }
  if (mode === 'personal') {
    const list = S().personal.filter(x => !x.solved);
    if (!list.length) return null;
    const e = list[Math.floor(Math.random() * Math.min(list.length, 6))];
    return { kind: 'e', p: e, key: 'e:' + e.id };
  }
  let p;
  if (mode === 'basics') p = pickPuzzle({ themes: BASIC_THEMES, maxLen: S().pz.rating < 900 ? 4 : 0 });
  else if (mode === 'hanging') p = pickPuzzle({ themes: ['hangingPiece'] , maxLen: 4});
  else if (mode === 'attack') p = pickPuzzle({ themes: ATTACK_THEMES, minLen: 4, target: S().pz.rating + 50 });
  else if (mode === 'long') p = pickPuzzle({ themes: ['long', 'veryLong'], minLen: 6, target: S().pz.rating + 50 });
  else if (mode === 'endgame') p = pickPuzzle({ themes: ENDGAME_THEMES });
  else if (mode === 'theme' && theme) p = pickPuzzle({ themes: [theme] });
  else p = adaptivePick();
  return { kind: 'l', p, key: 'l:' + p.id };
}

export async function puzzleView(root, params = {}) {
  const mode = MODES[params.mode] ? params.mode : 'adaptive';
  const theme = params.theme;
  const m = MODES[mode];
  root.innerHTML = `
  <section class="play">
    <div class="board-col"><div id="pb" class="board"></div></div>
    <aside class="side">
      <div class="modechips">${['adaptive', 'basics', 'hanging', 'attack', 'long', 'endgame', 'redo', 'personal'].map(k =>
        `<a class="chip ${k === mode ? 'on' : ''}" href="#puzzles-${k}">${MODES[k].title}${k === 'redo' ? ` <b>${dueRedos().length}</b>` : ''}</a>`).join('')}</div>
      <h1>${esc(mode === 'theme' ? themeName(theme) : m.title)}</h1>
      <p class="muted">${esc(mode === 'theme' ? (THEME_INFO[theme]?.[1] || '') : m.sub)}</p>
      <div class="stat-row"><div><small>Puzzle rating</small><b id="prate">${S().pz.rating}</b></div><div><small>Streak</small><b id="pstreak">${S().pz.streak}</b></div><div><small>Solved</small><b id="psolved">${S().pz.solved}</b></div></div>
      <div id="pstatus" class="status">Loading puzzles…</div>
      <div id="pexplain" class="explain"></div>
      <div class="row wrap" id="pbtns">
        <button class="btn ghost" id="bhint">Hint</button>
        <button class="btn ghost" id="bsol">Show solution</button>
        <button class="btn ghost" id="bretry" hidden>Try again</button>
        <button class="btn" id="bnext">Next puzzle</button>
      </div>
      <p class="tiny muted" id="pmeta"></p>
    </aside>
  </section>`;
  const $ = s => root.querySelector(s) || document.createElement('div');
  const status = (html, cls = '') => { const e = $('#pstatus'); e.className = 'status ' + cls; e.innerHTML = html; };
  const explainBox = html => { $('#pexplain').innerHTML = html; };

  await loadPuzzles(got => status(`Loading puzzles… ${(got / 1048576).toFixed(1)} MB`));
  let cur = null, step = 0, failed = false, hints = 0, done = false, startFen = '', solving = false, attempts = 0;
  const board = makeBoard($('#pb'), { onMove: (mv) => onMove(mv) });

  function refreshStats() { $('#prate').textContent = S().pz.rating; $('#pstreak').textContent = S().pz.streak; $('#psolved').textContent = S().pz.solved; }

  function load() {
    cancel('pz');
    cur = nextItem(mode, theme);
    explainBox(''); hints = 0; failed = false; done = false; step = 0; attempts = 0;
    $('#bretry').hidden = true; $('#bsol').hidden = false; $('#bhint').hidden = false;
    if (!cur || !cur.p) {
      status(mode === 'redo' ? 'Nothing to redo right now. Missed puzzles come back here.' : 'No puzzles here yet. Review a game first, and the moments you missed will show up here.', 'good');
      board.lock();
      $('#pmeta').textContent = '';
      return;
    }
    if (cur.kind === 'l') {
      const p = cur.p;
      const c = new Chess(p.fen);
      const userColor = c.turn() === 'w' ? 'black' : 'white';
      board.load(p.fen, { orientation: userColor, userColor });
      board.lock();
      status(`<b>${userColor === 'white' ? 'White' : 'Black'} to move.</b> Your opponent moves first…`);
      setTimeout(() => {
        if (cur.p !== p) return;
        board.play(p.moves[0]);
        step = 1; startFen = board.chess.fen();
        board.lock(false);
        status(`<b>Your move</b> (${userColor}). ${mode === 'attack' ? 'Find the attack.' : p.themes.includes('mateIn1') ? 'Find checkmate.' : 'Find the best move.'}`);
        if (setting('cctReminder') && S().pz.rating < 900) explainBox('<p class="cct">Before you move: <b>checks? captures? threats?</b></p>');
      }, 650);
      $('#pmeta').innerHTML = `Puzzle ${esc(p.id)} · rated ${p.rating}${cur.redo ? ' · redo' : ''} · <a href="https://lichess.org/training/${esc(p.id)}">open on Lichess</a>`;
    } else {
      const e = cur.p;
      const c = new Chess(e.fen);
      const userColor = colorName(c.turn());
      board.load(e.fen, { orientation: userColor, userColor, lastMove: e.lastMove });
      startFen = e.fen; step = 1;
      status(`<b>${e.kind === 'save' ? 'Find a safe move.' : 'Find the best move.'}</b> ${esc(e.note || '')}`);
      $('#pmeta').textContent = e.from ? `From your game: ${e.from}` : '';
    }
  }

  function finish(win) {
    done = true; board.lock();
    $('#bhint').hidden = true; $('#bsol').hidden = true;
    let delta = 0;
    logDay('p'); if (win) logDay('ok');
    if (cur.kind === 'l') {
      markSeen(cur.p.id);
      if (!cur.redo && mode !== 'redo') delta = ratePuzzle(cur.p, win && hints === 0);
      if (!win || hints > 0) addRedo(cur.key, { type: 'l', id: cur.p.id });
    } else {
      if (win && hints === 0) { cur.p.solved = true; }
      else addRedo(cur.key, { type: 'e', e: cur.p });
      S().pz.themes['personal'] = S().pz.themes['personal'] || [0, 0];
    }
    if (cur.redo) redoResult(cur.key, win && hints === 0);
    taskProgress('puzzles');
    if (cur.redo) taskProgress('redo');
    save();
    refreshStats();
    const th = cur.kind === 'l' ? cur.p.themes.filter(t => THEME_INFO[t] && THEME_INFO[t][1]).slice(0, 3) : [];
    const thHtml = th.length ? `<div class="themes">${th.map(t => `<p><b>${esc(themeName(t))}:</b> ${esc(THEME_INFO[t][1])}</p>`).join('')}</div>` : '';
    if (win) {
      sound('good');
      status(`<b>Solved!</b> ${hints ? 'With a hint, so it comes back in your redo queue.' : ''} ${delta ? `<span class="delta up">${delta > 0 ? '+' : ''}${delta}</span>` : ''}`, 'good');
      $('#pexplain').insertAdjacentHTML('beforeend', thHtml);
    } else {
      status(`<b>Missed.</b> This one goes into your redo queue. ${delta ? `<span class="delta down">${delta}</span>` : ''}`, 'bad');
      $('#pexplain').insertAdjacentHTML('beforeend', thHtml);
    }
  }

  async function explainMiss(fenBefore, played, expected, pvRest) {
    explainBox('<p class="muted">Stockfish is checking your move…</p>');
    const c = new Chess(fenBefore);
    try { c.move({ from: played.slice(0, 2), to: played.slice(2, 4), promotion: played[4] }); } catch (e) {}
    const res = await analyse(c.fen(), { depth: 12, tag: 'pz' });
    if (!res) return;
    const why = explainBad(fenBefore, played, res.lines[0]);
    const goodLine = { move: expected, pv: pvRest, mate: null, cp: 300 };
    $('#pexplain').innerHTML = `<p><b>Why it fails:</b> ${esc(why)}</p>` + (expected ? `<p class="muted">Try again, or press Show solution.</p>` : '');
    if (res.lines[0]) board.arrow(res.lines[0].move, 'red');
  }

  async function onMove(mv) {
    if (done || !cur) return;
    const uci = mv.from + mv.to + (mv.promotion || '');
    if (cur.kind === 'l') {
      const p = cur.p;
      const expected = p.moves[step];
      const isLast = step === p.moves.length - 1;
      if (uci === expected || (isLast && board.chess.isCheckmate())) {
        step++;
        if (step >= p.moves.length) { finish(!failed); return; }
        status('<b>Good move!</b> Keep going…', 'good');
        board.lock();
        setTimeout(() => {
          board.play(p.moves[step]); step++;
          board.lock(false);
          status('<b>Your move.</b> What now?');
        }, 450);
      } else {
        sound('bad');
        if (!failed) { failed = true; }
        attempts++;
        status(`<b>${esc(mv.san)} is not the move.</b>`, 'bad');
        const before = board.chess.fen();
        board.undo();
        const fenBefore = board.chess.fen();
        board.lock(false);
        $('#bretry').hidden = true;
        explainMiss(fenBefore, uci, expected, p.moves.slice(step));
        if (attempts >= 3) showSolution();
      }
    } else {
      // engine-graded puzzle
      board.lock();
      status('Checking…');
      const before = startFen;
      const res = await analyse(before, { depth: 13, multipv: 3, tag: 'pz' });
      if (!res) return;
      const bestWp = winPct(scoreCp(res.lines[0]));
      let wp;
      const inList = res.lines.find(l => l.move === uci);
      if (inList) wp = winPct(scoreCp(inList));
      else { const r2 = await analyse(board.chess.fen(), { depth: 11, tag: 'pz' }); wp = 100 - winPct(scoreCp(r2?.lines[0])); }
      const e = cur.p;
      const okMove = e.kind === 'save' ? (bestWp - wp) < 8 : (uci === res.best || bestWp - wp < 4);
      if (okMove) {
        explainBox(`<p>${esc(explainGood(before, res.lines.find(l => l.move === uci) || res.lines[0]))}</p>`);
        finish(!failed);
      } else {
        failed = true; attempts++;
        sound('bad');
        status(`<b>${esc(mv.san)} is not it.</b>`, 'bad');
        const r2 = await analyse(board.chess.fen(), { depth: 11, tag: 'pz' });
        board.undo();
        board.lock(false);
        $('#pexplain').innerHTML = `<p><b>Why it fails:</b> ${esc(explainBad(before, uci, r2?.lines[0]))}</p><p class="muted">Try again, or press Show solution.</p>`;
        cur.best = res.lines[0];
        if (attempts >= 3) showSolution();
      }
    }
  }

  async function showSolution() {
    if (!cur || done) return;
    failed = true;
    if (cur.kind === 'l') {
      const p = cur.p;
      const fen = board.chess.fen();
      const line = { move: p.moves[step], pv: p.moves.slice(step) };
      board.clearShapes();
      board.arrow(p.moves[step], 'green');
      explainBox(`<p><b>Solution:</b> ${esc(sanLine3(fen, p.moves.slice(step), 8))}</p><p>${esc(explainGood(fen, { ...line, mate: p.themes.some(t => t.startsWith('mate')) ? Math.ceil((p.moves.length - step) / 2) : null }))}</p>`);
      board.lock();
      // play it out slowly
      let i = step;
      const tick = () => { if (cur.p !== p || i >= p.moves.length) { finish(false); return; } board.play(p.moves[i++]); setTimeout(tick, 700); };
      setTimeout(tick, 900);
    } else {
      const res = cur.best ? { lines: [cur.best] } : await analyse(startFen, { depth: 13, tag: 'pz' });
      const l = res.lines[0];
      board.arrow(l.move, 'green');
      explainBox(`<p><b>Best was ${esc(sanOf(startFen, l.move))}.</b> ${esc(explainGood(startFen, l))}</p>`);
      finish(false);
    }
  }

  $('#bnext').onclick = load;
  $('#bsol').onclick = showSolution;
  $('#bhint').onclick = async () => {
    if (!cur || done) return;
    hints++;
    const fen = board.chess.fen();
    let line;
    if (cur.kind === 'l') line = { move: cur.p.moves[step], pv: cur.p.moves.slice(step), mate: cur.p.themes.some(t => t.startsWith('mate')) ? 1 : null };
    else { const r = await analyse(fen, { depth: 12, tag: 'pz' }); line = r.lines[0]; cur.best = line; }
    let txt = hintFor(fen, line, Math.min(hints, 3));
    if (mode === 'attack' && hints <= 3) txt = ATTACK_STEPS[hints - 1] + (hints === 3 ? ' ' + hintFor(fen, line, 2) : '');
    if (hints === 2 && mode !== 'attack') board.mark(line.move.slice(0, 2), 'yellow');
    if (hints >= 3) { board.mark(line.move.slice(0, 2), 'yellow'); }
    if (hints >= 4) board.arrow(line.move, 'blue');
    $('#pexplain').insertAdjacentHTML('beforeend', `<p class="hint">Hint: ${esc(txt)}</p>`);
  };
  load();
  return () => { cancel('pz'); board.destroy(); };
}
