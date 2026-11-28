import { build } from 'esbuild';
import fs from 'fs';
const r = await build({ entryPoints: ['src/game.js'], bundle: true, minify: true, format: 'esm', target: 'es2020', write: false, legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync('src/index.html', 'utf8').replace('{{SCRIPT}}', () => js);
fs.writeFileSync('dist/index.html', html);
console.log('built', (html.length / 1024).toFixed(1) + ' KB');
