import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';

// Community installs receive only three files. Preserve all redistributed
// licences alongside the code, embedded skills and bird icon in main.js.
const notices = ['LICENSE', 'assets/PHOSPHOR-LICENSE', 'assets/CROSS-SPAWN-LICENSE',
  'assets/skills/OBSIDIAN-SKILLS-LICENSE', 'assets/DIFF-LICENSE', 'assets/FFLATE-LICENSE', 'assets/PDF-LIB-LICENSE', 'assets/PDF-FONTS-LICENSE', 'assets/PDF-UPNG-LICENSE', 'assets/PAKO-LICENSE', 'assets/TSLIB-COPYRIGHT', 'assets/TSLIB-LICENSE'];
const licenseBanner = '/*\n' + notices.map(path => path + ':\n' +
  readFileSync(new URL('./' + path, import.meta.url), 'utf8')).join('\n')
  .replace(/\*\//g, '* /') + '\n*/';
// tools/lab asks for its own output folder and a source map; the code itself is the same.
const lab = process.env.OWLA_LAB_OUT;
await esbuild.build({entryPoints:['src/main.ts'],bundle:true,minify:true,platform:'node',format:'cjs',target:'es2022',external:['obsidian','electron','@codemirror/state','@codemirror/view'],outfile:lab?lab+'/main.js':'main.js',...(lab?{sourcemap:'external'}:{}),banner:{js:licenseBanner},logLevel:'info'});
