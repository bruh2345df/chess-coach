# Chess coach

A free chess training site that runs entirely in your browser. There are no accounts, and your progress is saved in your browser.

- Endless adaptive puzzles (Lichess puzzle database) with a redo queue, hanging-piece drills, an attack builder and think-ahead puzzles
- Best move mode: Stockfish grades your move as good, better or best
- Famous-player style bots (easy, balanced, challenging, adaptive) and Stockfish practice with takebacks
- Blunder check that warns before you hang a piece, and fades out as you improve
- Game review for chess.com games (by username, PGN paste or upload) and games played on the site, with a coach that takes you back to your mistakes
- Your mistakes become personal puzzles
- Opening trainer with spaced repetition, endgame drills, a player profile, a progress page and a daily plan
- Settings to switch any feature off

## Build

```
npm ci
npm run build   # outputs dist/
```

Every push to `main` builds the site and publishes it to GitHub Pages (see `.github/workflows/pages.yml`).

## Credits

Puzzles: Lichess puzzle database (CC0). Opening names: lichess-org/chess-openings (CC0). Engine: Stockfish via stockfish.js (GPL-3). Board: chessground (GPL-3). Rules: chess.js (BSD-2). The bots imitate playing styles. They are not the real players.
