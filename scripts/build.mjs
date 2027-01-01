import esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateIcons } from './gen-icons.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const watch = process.argv.includes('--watch');

rmSync(dist, { recursive: true, force: true });
mkdirSync(path.join(dist, 'assets'), { recursive: true });
generateIcons(path.join(dist, 'assets'), path.join(root, 'build'));

const copyStatic = () => {
  cpSync(path.join(root, 'src/renderer/index.html'), path.join(dist, 'index.html'));
  cpSync(path.join(root, 'src/renderer/styles.css'), path.join(dist, 'styles.css'));
};
copyStatic();

const common = { bundle: true, sourcemap: false, logLevel: 'info', target: 'node24' };
const builds = [
  {
    entryPoints: [path.join(root, 'src/main/main.ts')],
    outfile: path.join(dist, 'main.js'),
    platform: 'node',
    external: ['electron', '@xhayper/discord-rpc', 'ws'],
    ...common,
  },
  {
    entryPoints: [path.join(root, 'src/preload/preload.ts')],
    outfile: path.join(dist, 'preload.js'),
    platform: 'node',
    external: ['electron'],
    ...common,
  },
  {
    entryPoints: [path.join(root, 'src/renderer/renderer.ts')],
    outfile: path.join(dist, 'renderer.js'),
    platform: 'browser',
    ...common,
    target: 'chrome150',
  },
];

if (watch) {
  for (const b of builds) {
    const ctx = await esbuild.context(b);
    await ctx.watch();
  }
  console.log('esbuild: watching for changes…');
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
  console.log('built into dist/');
}
