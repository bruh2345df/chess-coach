// Long-term player profile and progress page.
import { S, save, today } from './store.js';
import { esc, bar, lineChart } from './ui.js';
import { PNAME, MOTIF_NAMES } from './explain.js';
import { themeName, weakThemes } from './puzzledata.js';
import { weakOpenings, family } from './openings.js';
import { BOTS } from './bots.js';

export function computeProfile() {
  const games = S().games.filter(g => g.review);
  const hung = {}, missed = {}, phase = { opening: [], middlegame: [], endgame: [] };
  let caps = 0, checks = 0, castled = 0, castledN = 0, qoff = 0, n = 0, acc = [];
  for (const g of games) {
    const r = g.review; const side = g.color === 'black' ? 'b' : 'w';
    for (const [k, v] of Object.entries(r.hung || {})) hung[k] = (hung[k] || 0) + v;
    for (const [k, v] of Object.entries(r.missed || {})) missed[k] = (missed[k] || 0) + v;
    for (const k of Object.keys(phase)) if (r.phase?.[k] != null) phase[k].push(r.phase[k]);
    caps += r.style?.caps || 0; checks += r.style?.checks || 0;
    if (r.style?.castled) { castled += r.style.castled; castledN++; }
    if (r.style?.queensOff && r.style.queensOff < 40) qoff++;
    acc.push([g.reviewed || 0, r.acc[side]]);
    n++;
  }
  S().profileMotifs = missed;
  const avg = a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const style = [];
  if (n >= 2) {
    const c = caps / n, ch = checks / n;
    if (c > 0.3 || ch > 0.12) style.push(['Attacker', 'You like captures and checks. Make sure your attack has enough pieces before you start it.']);
    else if (c < 0.18) style.push(['Positional', 'You make many quiet moves. Remember to look for captures and checks every move too.']);
    if (qoff / n > 0.5) style.push(['Trader', 'Queens often come off early in your games. Practise endgames, they decide those games.']);
    if (castledN < n * 0.5) style.push(['King in the middle', 'You often don\'t castle. An uncastled king is the easiest target at every level.']);
    else if (castled / castledN > 24) style.push(['Late castler', `You castle around move ${Math.round(castled / castledN / 2)}. Try to castle by move 10.`]);
  }
  return { n, hung, missed, phase: { opening: avg(phase.opening), middlegame: avg(phase.middlegame), endgame: avg(phase.endgame) }, style, acc: acc.sort((a, b) => a[0] - b[0]) };
}

export function profileView(root) {
  const p = computeProfile();
  save();
  const s = S();
  const hungList = Object.entries(p.hung).sort((a, b) => b[1] - a[1]);
  const missList = Object.entries(p.missed).sort((a, b) => b[1] - a[1]);
  const maxH = Math.max(1, ...hungList.map(x => x[1])), maxM = Math.max(1, ...missList.map(x => x[1]));
  const th = Object.entries(s.pz.themes).filter(([t, [, tot]]) => tot >= 3 && t !== 'personal').map(([t, [ok, tot]]) => [t, ok / tot, tot]).sort((a, b) => a[1] - b[1]);
  const weakO = weakOpenings();
  const ops = {};
  for (const g of s.games) if (g.opening && g.my) { const k = family(g.opening) + ' (' + g.color + ')'; const e = ops[k] || (ops[k] = { w: 0, l: 0, d: 0 }); e[g.my === 'win' ? 'w' : g.my === 'loss' ? 'l' : 'd']++; }
  const phaseRow = (k, label) => `<div class="hrow"><span>${label}</span>${bar(p.phase[k] ?? 0)}<b>${p.phase[k] == null ? '–' : p.phase[k] + '%'}</b></div>`;
  const worstPhase = Object.entries(p.phase).filter(x => x[1] != null).sort((a, b) => a[1] - b[1])[0];
  root.innerHTML = `<section class="page">
    <h1>Your player profile</h1>
    <p class="lede">Built from ${p.n} reviewed game${p.n === 1 ? '' : 's'} and ${s.pz.solved + s.pz.failed} puzzles. It keeps learning, and your puzzles, daily plan and opening suggestions follow it.</p>
    ${p.n === 0 ? '<p class="callout">Review a few games (yours from chess.com or the bot games here) to fill in this page. Go to <a href="#review">Game review</a>.</p>' : ''}
    <div class="cols">
      <div class="card"><h2>Pieces you hang most</h2>${hungList.length ? hungList.map(([k, v]) => `<div class="hrow"><span>${esc(PNAME[k])}</span>${bar(v / maxH * 100, 'bad')}<b>${v}</b></div>`).join('') : '<p class="muted">No hung pieces found yet.</p>'}
        ${hungList.length ? `<p class="tiny">Before every move, ask: after this move, is my ${esc(PNAME[hungList[0][0]])} still protected?</p>` : ''}</div>
      <div class="card"><h2>What you miss</h2>${missList.length ? missList.map(([k, v]) => `<div class="hrow"><span>${esc(MOTIF_NAMES[k] || k)}</span>${bar(v / maxM * 100)}<b>${v}</b></div>`).join('') : '<p class="muted">Nothing yet.</p>'}</div>
      <div class="card"><h2>Accuracy by game phase</h2>${phaseRow('opening', 'Opening')}${phaseRow('middlegame', 'Middlegame')}${phaseRow('endgame', 'Endgame')}
        ${worstPhase ? `<p class="tiny">Your weakest phase is the <b>${worstPhase[0]}</b>.${worstPhase[0] === 'endgame' ? ' <a href="#endgames">Practise endgames</a>.' : worstPhase[0] === 'opening' ? ' <a href="#openings">Learn an opening line</a>.' : ' <a href="#puzzles-adaptive">Tactics puzzles</a> help most here.'}</p>` : ''}</div>
      <div class="card"><h2>Your style</h2>${p.style.length ? p.style.map(([n, d]) => `<p><b>${esc(n)}.</b> ${esc(d)}</p>`).join('') : '<p class="muted">Needs at least 2 reviewed games.</p>'}</div>
      <div class="card"><h2>Puzzle themes (weakest first)</h2>${th.length ? th.slice(0, 10).map(([t, r, n]) => `<div class="hrow"><a href="#puzzles-theme-${esc(t)}">${esc(themeName(t))}</a>${bar(r * 100, r < 0.5 ? 'bad' : '')}<b>${Math.round(r * 100)}%</b></div>`).join('') : '<p class="muted">Solve more puzzles to see this.</p>'}</div>
      <div class="card"><h2>Openings</h2>${weakO.length ? `<p class="callout warn">Openings that beat you: ${weakO.slice(0, 3).map(w => `<b>${esc(w.name)}</b> as ${w.color}`).join(', ')}.</p>` : ''}
        ${Object.keys(ops).length ? `<table class="otab"><thead><tr><th>Opening</th><th>W</th><th>D</th><th>L</th></tr></thead><tbody>${Object.entries(ops).sort((a, b) => (b[1].w + b[1].l + b[1].d) - (a[1].w + a[1].l + a[1].d)).slice(0, 12).map(([k, e]) => `<tr><td>${esc(k)}</td><td>${e.w}</td><td>${e.d}</td><td>${e.l}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Play or import games to see this.</p>'}</div>
    </div>
    <p class="tiny muted">Training focus right now: ${weakThemes(4).map(t => esc(themeName(t))).join(', ') || 'basics (free pieces, forks, short mates)'}.</p>
  </section>`;
}

export function progressView(root) {
  const s = S();
  const p = computeProfile();
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = today(d); days.push([k, s.log[k] || {}]); }
  const maxP = Math.max(1, ...days.map(([, l]) => l.p || 0));
  const hist = s.pz.history.length > 300 ? s.pz.history.filter((_, i, a) => i % Math.ceil(a.length / 300) === 0 || i === a.length - 1) : s.pz.history;
  const active = i => { const d = new Date(); d.setDate(d.getDate() - i); const l = s.log[today(d)]; return !!(l && (l.p || l.games || l.openings || l.endgames)); };
  let streakDays = 0; for (let i = active(0) ? 0 : 1; i < 3650 && active(i); i++) streakDays++;
  const botRows = BOTS.filter(b => s.bots[b.id]).map(b => { const st = s.bots[b.id]; return `<tr><td>${esc(b.name)}</td><td>${st.w}</td><td>${st.d}</td><td>${st.l}</td><td>${st.elo || '–'}</td></tr>`; }).join('');
  root.innerHTML = `<section class="page">
    <h1>Progress</h1>
    <div class="kpis big"><div><small>Puzzle rating</small><b>${s.pz.rating}</b><small>best ${s.pz.best}</small></div><div><small>Play rating</small><b>${s.playElo}</b></div><div><small>Puzzles solved</small><b>${s.pz.solved}</b><small>${s.pz.failed} missed</small></div><div><small>Training days in a row</small><b>${streakDays}</b></div></div>
    <div class="card"><h2>Puzzle rating</h2><div id="rchart"></div></div>
    <div class="card"><h2>Puzzles per day (last 30 days)</h2><div class="days">${days.map(([k, l]) => `<div title="${k}: ${l.p || 0} puzzles"><i style="height:${((l.p || 0) / maxP * 100).toFixed(0)}%"></i></div>`).join('')}</div><p class="tiny muted">Each bar is one day. Today is on the right.</p></div>
    <div class="card"><h2>Game accuracy (reviewed games)</h2><div id="achart"></div></div>
    <div class="cols">
      <div class="card"><h2>Bots</h2>${botRows ? `<table class="otab"><thead><tr><th>Bot</th><th>W</th><th>D</th><th>L</th><th>Adaptive level</th></tr></thead><tbody>${botRows}</tbody></table>` : '<p class="muted">No bot games yet.</p>'}</div>
      <div class="card"><h2>Training totals</h2><p>Openings practised: <b>${Object.values(s.openings).reduce((a, o) => a + o.reps, 0)}</b> times across ${Object.keys(s.openings).length} lines.</p><p>Endgame drills completed: <b>${Object.values(s.endgames).reduce((a, o) => a + (o.done || 0), 0)}</b>.</p><p>Games reviewed: <b>${p.n}</b>. Personal puzzles from your games: <b>${s.personal.length}</b> (${s.personal.filter(x => x.solved).length} solved).</p><p>Redo queue: <b>${s.redo.length}</b> puzzles.</p></div>
    </div>
  </section>`;
  const r1 = lineChart(root.querySelector('#rchart'), hist.map(h => [h[0], h[1]]));
  const r2 = lineChart(root.querySelector('#achart'), p.acc, { min: 0, max: 100, label: v => v + '%', color: 'var(--sky)' });
  return () => { r1.disconnect(); r2.disconnect(); };
}
