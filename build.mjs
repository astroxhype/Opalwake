import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('dist',{recursive:true});
const settings={bundle:true,minify:true,target:['es2021','safari16'],legalComments:'none'};
await Promise.all([
  build({...settings,entryPoints:['auto.js'],format:'iife',globalName:'Opalwake',outfile:'dist/opalwake.js'}),
  build({...settings,entryPoints:['kit.js'],format:'esm',outfile:'dist/opalwake.mjs'}),
  build({...settings,entryPoints:['kit.css'],outfile:'dist/opalwake.css'}),
  copyFile('starter.html','dist/index.html'),
  copyFile('reflections.html','dist/reflections.html'),
  copyFile('menu.html','dist/menu.html'),
  copyFile('opalwake-logo.png','dist/opalwake-logo.png'),
  copyFile('README.md','dist/README.md')
]);
