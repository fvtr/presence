// Bundles one file of the app's source the way the build does, and loads it.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

export async function load(name) {
  const outfile = path.join(root, 'test/.out', `${process.pid}-${path.basename(name)}.cjs`);
  await esbuild.build({ entryPoints: [path.join(root, `src/${name}.ts`)], outfile, bundle: true, platform: 'node', external: ['ws', '@xhayper/discord-rpc'], logLevel: 'error' });
  return createRequire(import.meta.url)(outfile);
}
