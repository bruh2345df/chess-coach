// Daily plan, built from your profile, plus the home page.
import { S, save, today, feature } from './store.js';
import { esc, bar } from './ui.js';

let deps = null; // late-bound to avoid import cycles
export function bindDaily(d) { deps = d; }

export function buildPlan() {
  const s = S();
  const p = s.settings.plan;
  const tasks = [];
  if (feature('puzzles')) tasks.push({ type: 'puzzles', n: p.puzzles || 10, done: 0 });
  const redoDue = deps.dueRedos().length;
  if (p.redo && feature('redo') && redoDue) tasks.push({ type: 'redo', n: Math.min(p.redo || 3, redoDue), done: 0 });
  if (p.opening && feature('openings')) { const l = deps.nextLineForPlan(); tasks.push({ type: 'opening', id: l.id, name: l.name, n: 1, done: 0 }); }
  if (p.endgame && feature('endgames')) {
    const undone = deps.DRILLS.filter(d => !s.endgames[d.id]?.done);
    const d = undone[0] || deps.DRILLS[Math.floor(Math.random() * deps.DRILLS.length)];
    tasks.push({ type: 'endgame', id: d.id, name: d.name, n: 1, done: 0 });
  }
  if (p.bot && feature('bots')) tasks.push({ type: 'bot', n: 1, done: 0 });
  if (feature('review') && s.games.some(g => !g.review)) tasks.push({ type: 'review', n: 1, done: 0 });
  s.daily = { date: today(), tasks };
  save();
  return s.daily;
}
export function plan() {
  const s = S();
  if (!s.daily || s.daily.date !== today()) buildPlan();
  return s.daily;
}
export function taskProgress(type) {
  if (!feature('daily') || !deps) return;
  const d = plan();
  for (const t of d.tasks) if (t.type === type && t.done < t.n) { t.done++; break; }
  save();
}

function taskLink(t) {
  switch (t.type) {
    case 'puzzles': return ['#puzzles-adaptive', `Solve ${t.n} puzzles`, 'Mixed puzzles at your level, weighted toward the patterns you miss.'];
    case 'redo': return ['#puzzles-redo', `Redo ${t.n} missed puzzle${t.n > 1 ? 's' : ''}`, 'Puzzles you got wrong before.'];
    case 'opening': return [`#openings-${t.id}`, `Practise one opening line: ${t.name}`, 'Play it from memory.'];
    case 'endgame': return [`#endgames-${t.id}`, `Endgame drill: ${t.name}`, 'Reach the goal within the move limit.'];
    case 'bot': return ['#play', 'Play one bot game', 'Use what you practised. Blunder check has your back.'];
    case 'review': return ['#review', 'Review a game with the coach', 'Find the better moves yourself.'];
  }
  return ['#', '', ''];
}

export function homeView(root) {
  const s = S();
  const d = feature('daily') ? plan() : null;
  const total = d ? d.tasks.reduce((a, t) => a + t.n, 0) : 0;
  const done = d ? d.tasks.reduce((a, t) => a + Math.min(t.n, t.done), 0) : 0;
  const weak = deps.weakThemes(3);
  const lastLog = s.log[today()] || {};
  root.innerHTML = `<section class="hero">
    <div class="hero-in">
      <div>
        <h1>Today's training</h1>
        <p class="lede">${d ? (done >= total ? 'All done for today. Nice work! Extra puzzles still count.' : `${done} of ${total} steps done. A short session every day beats a long one once a week.`) : 'The daily plan is switched off in Settings.'}</p>
        <div class="kpis"><div><small>Puzzle rating</small><b>${s.pz.rating}</b></div><div><small>Play rating</small><b>${s.playElo}</b></div><div><small>Today</small><b>${lastLog.p || 0}</b><small>puzzles</small></div><div><small>Redo queue</small><b>${s.redo.length}</b></div></div>
      </div>
      ${d ? `<ol class="plan">${d.tasks.map(t => { const [href, title, sub] = taskLink(t); const ok = t.done >= t.n; return `<li class="${ok ? 'done' : ''}"><a href="${href}"><span class="tick">${ok ? '✓' : ''}</span><span><b>${esc(title)}</b><br><small>${esc(sub)}</small></span><span class="cnt">${Math.min(t.done, t.n)}/${t.n}</span></a></li>`; }).join('')}</ol>` : ''}
    </div>
  </section>
  <section class="page">
    ${weak.length ? `<p class="callout">Your weak spots right now: ${weak.map(t => `<a href="#puzzles-theme-${esc(t)}">${esc(deps.themeName(t))}</a>`).join(', ')}. Puzzles lean toward these automatically.</p>` : '<p class="callout">Solve some puzzles and review a game or two. The site learns your weak spots and steers your training toward them.</p>'}
    <div class="tiles">
      ${feature('puzzles') ? '<a class="tile" href="#puzzles-adaptive"><b>Puzzles</b><span>Endless, adaptive, beginner-focused</span></a>' : ''}
      ${feature('hanging') ? '<a class="tile" href="#puzzles-hanging"><b>Hanging pieces</b><span>Take the free piece</span></a>' : ''}
      ${feature('bestmove') ? '<a class="tile" href="#bestmove"><b>Best move</b><span>Good, better, best, with retries</span></a>' : ''}
      ${feature('attack') ? '<a class="tile" href="#puzzles-attack"><b>Attack builder</b><span>Multi-piece attacks</span></a>' : ''}
      ${feature('long') ? '<a class="tile" href="#puzzles-long"><b>Think ahead</b><span>3 to 5 move puzzles</span></a>' : ''}
      ${feature('bots') ? '<a class="tile" href="#play"><b>Play bots</b><span>Fischer, Tal, Capablanca and more</span></a>' : ''}
      ${feature('review') ? '<a class="tile" href="#review"><b>Game review</b><span>Coach, accuracy, personal puzzles</span></a>' : ''}
      ${feature('openings') ? '<a class="tile" href="#openings"><b>Openings</b><span>Learn lines with spaced repetition</span></a>' : ''}
      ${feature('endgames') ? '<a class="tile" href="#endgames"><b>Endgames</b><span>Must-know endings vs Stockfish</span></a>' : ''}
      ${feature('profile') ? '<a class="tile" href="#profile"><b>Your profile</b><span>Habits, style, weak spots</span></a>' : ''}
    </div>
    ${d ? '<p class="tiny"><button class="linkbtn" id="replan">Rebuild today\'s plan</button></p>' : ''}
  </section>`;
  const rp = root.querySelector('#replan'); if (rp) rp.onclick = () => { buildPlan(); homeView(root); };
}
