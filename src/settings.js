import { S, save, replaceState, resetState, DEFAULT_SETTINGS } from './store.js';
import { esc, dialog, toast } from './ui.js';
import { engineKind } from './engine.js';

const FEATURES = [
  ['daily', 'Daily plan', 'A short list of what to train each day.'],
  ['puzzles', 'Adaptive puzzles', 'The main endless puzzle mode.'],
  ['hanging', 'Hanging piece drills', ''],
  ['bestmove', 'Best move mode', 'Good / better / best grading with retries.'],
  ['attack', 'Attack builder', ''],
  ['long', 'Think-ahead puzzles', ''],
  ['redo', 'Redo queue', 'Missed puzzles come back later.'],
  ['bots', 'Famous player bots', ''],
  ['practice', 'Stockfish practice', ''],
  ['review', 'Game review and coach', ''],
  ['openings', 'Opening trainer', ''],
  ['endgames', 'Endgame drills', ''],
  ['profile', 'Player profile', ''],
  ['progress', 'Progress page', ''],
];
const TOGGLES = [
  ['blunderCheck', 'Blunder check', 'In bot and practice games, warns you before you hang a piece or walk into mate.'],
  ['blunderAuto', 'Let blunder check fade out', 'Warnings only for big blunders once you blunder less, and they turn off after 5 clean games.'],
  ['cctReminder', '"Checks, captures, threats?" reminder', 'A reminder above the board before your move.'],
  ['takebacks', 'Takebacks against bots', 'Stockfish practice always allows takebacks.'],
  ['showDests', 'Show legal moves', 'Dots on the squares a piece can move to.'],
  ['autoQueen', 'Always promote to a queen', 'Skip the promotion menu.'],
  ['sound', 'Sounds', ''],
];

export function settingsView(root) {
  const st = S().settings;
  const tog = (id, on, label, help, attr) => `<label class="tog"><input type="checkbox" ${attr}="${id}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${help ? `<br><small class="muted">${esc(help)}</small>` : ''}</span></label>`;
  root.innerHTML = `<section class="page narrow">
    <h1>Settings</h1>
    <h2>Helpers</h2>
    <div class="togs">${TOGGLES.map(([k, l, h]) => tog(k, st[k], l, h, 'data-set')).join('')}</div>
    <h2>Features</h2>
    <p class="muted">Turn off anything you don't use. It disappears from the menu and the daily plan.</p>
    <div class="togs two">${FEATURES.map(([k, l, h]) => tog(k, st.features[k] !== false, l, h, 'data-feat')).join('')}</div>
    <h2>Daily plan</h2>
    <div class="row wrap gap">
      <label>Puzzles per day <input type="number" min="1" max="100" id="ppd" value="${st.plan.puzzles}"></label>
      <label>Redo puzzles per day <input type="number" min="0" max="20" id="rpd" value="${st.plan.redo}"></label>
    </div>
    <div class="togs">${[['opening', 'One opening line'], ['endgame', 'One endgame drill'], ['bot', 'One bot game']].map(([k, l]) => tog(k, st.plan[k], l, '', 'data-plan')).join('')}</div>
    <h2>Engine</h2>
    <label>Review depth <select id="depth">${[[12, 'Fast'], [16, 'Normal'], [18, 'Deep'], [20, 'Deepest (slow)']].map(([v, l]) => `<option value="${v}" ${st.analysisDepth === v ? 'selected' : ''}>${l} (depth ${v})</option>`).join('')}</select></label>
    <label class="tog"><input type="checkbox" data-set="strongEngine" ${st.strongEngine ? 'checked' : ''}><span><b>Full-strength engine for game review</b><br><small class="muted">Closer to chess.com's grades. Downloads about 95 MB once, then it's saved by your browser. Best on a computer. Reviews take a bit longer.</small></span></label>
    <p class="tiny muted">Engine: ${esc(engineKind() || 'loads when first needed')}. Everything runs in your browser.</p>
    <h2>Your data</h2>
    <p class="muted">Your progress is saved only in this browser, on this device. Nothing is sent anywhere. Copy a backup to move it to another browser or device.</p>
    <div class="row wrap gap"><button class="btn ghost" id="bcopy">Copy backup</button><button class="btn ghost" id="bload">Restore from backup</button><button class="btn ghost danger" id="breset">Reset everything</button></div>
    <textarea id="bbox" rows="4" hidden placeholder="Paste a backup here, then press Restore again"></textarea>
    <h2>About</h2>
    <p class="tiny muted">Puzzles: the Lichess puzzle database (CC0). Opening names: lichess-org/chess-openings (CC0). Engine: Stockfish (GPL-3, stockfishchess.org) via stockfish.js. Board: chessground (GPL-3). Bots imitate styles, they are not the real players.</p>
  </section>`;
  root.querySelectorAll('[data-set]').forEach(el => el.onchange = () => { st[el.dataset.set] = el.checked; save(); });
  root.querySelectorAll('[data-feat]').forEach(el => el.onchange = () => { st.features[el.dataset.feat] = el.checked; S().daily = null; save(); window.dispatchEvent(new Event('navchange')); });
  root.querySelectorAll('[data-plan]').forEach(el => el.onchange = () => { st.plan[el.dataset.plan] = el.checked; S().daily = null; save(); });
  root.querySelector('#ppd').onchange = e => { st.plan.puzzles = Math.max(1, Math.min(100, +e.target.value || 10)); S().daily = null; save(); };
  root.querySelector('#rpd').onchange = e => { st.plan.redo = Math.max(0, Math.min(20, +e.target.value || 0)); S().daily = null; save(); };
  root.querySelector('#depth').onchange = e => { st.analysisDepth = +e.target.value; save(); };
  root.querySelector('#bcopy').onclick = async () => {
    const txt = JSON.stringify(S());
    try { await navigator.clipboard.writeText(txt); toast('Backup copied. Paste it somewhere safe.'); }
    catch (e) { const b = root.querySelector('#bbox'); b.hidden = false; b.value = txt; b.select(); toast('Select the text and copy it.'); }
  };
  root.querySelector('#bload').onclick = async () => {
    const b = root.querySelector('#bbox');
    if (b.hidden || !b.value.trim()) { b.hidden = false; b.value = ''; b.focus(); return; }
    try { const obj = JSON.parse(b.value); if (!obj || !obj.pz) throw 0; replaceState(obj); toast('Backup restored.'); setTimeout(() => location.reload(), 600); }
    catch (e) { toast('That doesn\'t look like a backup.'); }
  };
  root.querySelector('#breset').onclick = async () => {
    const ok = await dialog('<h3>Reset everything?</h3><p>This deletes your ratings, games, profile and settings in this browser. It cannot be undone.</p>', [{ label: 'Cancel', value: false, primary: true }, { label: 'Reset', value: true }]);
    if (ok) { resetState(); location.reload(); }
  };
}
