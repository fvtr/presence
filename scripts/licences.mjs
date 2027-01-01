// Writes THIRD-PARTY.txt from the packages that end up in the installer. With --check it only compares.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'THIRD-PARTY.txt');
const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8')).packages;

const shipped = Object.entries(lock)
  .filter(([where, p]) => where && !p.dev && !p.devOptional && !p.optional)
  .map(([where, p]) => {
    const dir = path.join(root, where);
    const inside = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    // These two are published without their licence, so it comes from https://github.com/sapphiredev/utilities.
    const licence = inside ? path.join(dir, inside) : where.includes('@sapphire/') && p.license === 'MIT' ? path.join(root, 'licences/sapphire.md') : null;
    if (!licence) throw new Error(`${where} comes without a licence file, look at it by hand`);
    return { name: where.split('node_modules/').pop(), version: p.version, kind: p.license, text: readFileSync(licence, 'utf8').replace(/\r\n/g, '\n').trim() };
  })
  .sort((a, b) => (a.name < b.name ? -1 : 1));

const line = '='.repeat(80);
const text = `Presence is built on Electron (MIT, https://github.com/electron/electron), which contains Chromium and Node.js.
Their licences are LICENSE.electron.txt and LICENSES.chromium.html next to the program.

It also contains these packages:

${shipped.map((p) => `${p.name} ${p.version} (${p.kind})`).join('\n')}

${shipped.map((p) => `${line}\n${p.name}\n${line}\n\n${p.text}\n`).join('\n')}`;

if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) throw new Error('THIRD-PARTY.txt is out of date: npm run licences');
} else {
  writeFileSync(file, text);
}
