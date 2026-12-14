// Builds the static site into dist/: bundles src/, copies data, libraries and the Stockfish engine.
import { build } from 'esbuild';
import fs from 'fs';
const out = 'dist';
fs.rmSync(out, { recursive: true, force: true });
for (const d of ['', '/data', '/lib', '/engine']) fs.mkdirSync(out + d, { recursive: true });
const cp = (a, b) => fs.copyFileSync(a, `${out}/${b}`);
cp('src/index.html', 'index.html');
cp('src/style.css', 'app.css');
for (const f of fs.readdirSync('data')) cp(`data/${f}`, `data/${f}`);
const cg = 'node_modules/@lichess-org/chessground';
for (const f of ['chessground.base.css', 'chessground.brown.css', 'chessground.cburnett.css']) cp(`${cg}/assets/${f}`, `lib/${f}`);
cp(`${cg}/dist/chessground.min.js`, 'lib/chessground.min.js');
cp('node_modules/chess.js/dist/esm/chess.js', 'lib/chess.js');
const sf = 'node_modules/stockfish/bin';
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm', 'stockfish-19-asm.js', 'stockfish-19-single.js', 'stockfish-19-single.wasm']) cp(`${sf}/${f}`, `engine/${f}`);
cp('node_modules/stockfish/Copying.txt', 'engine/Copying.txt');
fs.writeFileSync(`${out}/.nojekyll`, '');
await build({
  entryPoints: ['src/main.js'], bundle: true, format: 'esm', target: 'es2020', minify: true,
  external: ['chess.js', '@lichess-org/chessground'], outfile: `${out}/app.js`, logLevel: 'warning',
});
console.log('Built to dist/');
