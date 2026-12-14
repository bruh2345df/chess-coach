import { S, feature } from './store.js';
import { esc } from './ui.js';
import { puzzleView } from './puzzles.js';
import { bestMoveView } from './bestmove.js';
import { playMenu, gameView } from './play.js';
import { reviewMenu, reviewView } from './review.js';
import { openingsMenu, openingTrainer, loadOpenings, nextLineForPlan } from './openings.js';
import { endgamesMenu, endgameDrill, DRILLS } from './endgames.js';
import { profileView, progressView, computeProfile } from './profile.js';
import { settingsView } from './settings.js';
import { homeView, bindDaily } from './daily.js';
import { dueRedos, weakThemes, themeName, loadPuzzles } from './puzzledata.js';
import { engineReady } from './engine.js';

bindDaily({ dueRedos, nextLineForPlan, DRILLS, weakThemes, themeName });

const NAV = [
  ['home', 'Today', 'daily'],
  ['puzzles-adaptive', 'Puzzles', 'puzzles'],
  ['bestmove', 'Best move', 'bestmove'],
  ['play', 'Play', 'bots'],
  ['review', 'Review', 'review'],
  ['openings', 'Openings', 'openings'],
  ['endgames', 'Endgames', 'endgames'],
  ['profile', 'Profile', 'profile'],
  ['progress', 'Progress', 'progress'],
  ['options', 'Settings', null],
];

function renderNav() {
  const cur = (location.hash.slice(1) || 'home').split('-')[0];
  document.getElementById('nav').innerHTML = NAV.filter(([, , f]) => !f || feature(f) || (f === 'bots' && feature('practice')))
    .map(([h, l]) => `<a href="#${h}" class="${h.split('-')[0] === cur ? 'on' : ''}">${esc(l)}</a>`).join('');
}

let cleanup = null;
async function route() {
  if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
  const root = document.getElementById('main');
  const h = location.hash.slice(1) || 'home';
  const [v, a, b, c] = h.split('-');
  renderNav();
  window.scrollTo(0, 0);
  try {
    switch (v) {
      case 'puzzles': cleanup = await puzzleView(root, { mode: a || 'adaptive', theme: b }); break;
      case 'bestmove': cleanup = await bestMoveView(root); break;
      case 'play':
        if (a) cleanup = await gameView(root, { opp: a, mode: b, color: c });
        else playMenu(root);
        break;
      case 'review':
        if (a) cleanup = await reviewView(root, h.slice('review-'.length));
        else cleanup = reviewMenu(root);
        break;
      case 'openings': if (a) cleanup = openingTrainer(root, h.slice('openings-'.length)); else openingsMenu(root); break;
      case 'endgames': if (a) cleanup = endgameDrill(root, h.slice('endgames-'.length)); else endgamesMenu(root); break;
      case 'profile': profileView(root); break;
      case 'progress': cleanup = progressView(root); break;
      case 'options': settingsView(root); break;
      default: homeView(root);
    }
  } catch (e) {
    console.error(e);
    root.innerHTML = `<section class="page"><h1>Something went wrong</h1><p class="muted">${esc(e && e.message)}</p><p><a href="#home">Back to today</a></p></section>`;
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('navchange', renderNav);
(async () => {
  await loadOpenings();
  computeProfile();
  route();
  // warm up in the background
  setTimeout(() => { engineReady().catch(() => {}); loadPuzzles().catch(() => {}); }, 300);
})();
