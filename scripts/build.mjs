// Bundle game/src/main.js + three.js into a single classic script (game/game.js)
// so the game runs offline, including from file://.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = await build({
  entryPoints: [path.join(root, 'game/src/main.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome100', 'firefox100', 'safari15'],
  minify: process.env.MINIFY === '1',
  sourcemap: false,
  legalComments: 'none',
  outfile: path.join(root, 'game/game.js'),
  logLevel: 'info',
});
if (result.errors.length) process.exit(1);
