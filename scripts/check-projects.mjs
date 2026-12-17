#!/usr/bin/env node
// Validates src/projects.js and its cover files. Runs before `npm run dev` and `npm run build`
// (so a broken entry fails the GitHub Pages deploy instead of shipping), or alone: `npm run check`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projects, KINDS } from '../src/projects.js';
import { validateProjects } from '../src/validate.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pub = path.join(root, 'public');
const LIMIT = { cover: 400 * 1024, video: 4 * 1024 * 1024 };
const kb = (n) => `${Math.round(n / 1024)} KB`;

const { errors, warnings } = validateProjects(projects, KINDS);

// Width and height from a JPEG or PNG header, without dependencies.
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let o = 2; o < b.length; ) {
      if (b[o] !== 0xff) return null;
      const marker = b[o + 1];
      const len = b.readUInt16BE(o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { w: b.readUInt16BE(o + 7), h: b.readUInt16BE(o + 5) };
      }
      o += 2 + len;
    }
  }
  return null;
}

for (const p of projects) {
  for (const f of ['cover', 'video']) {
    if (typeof p[f] !== 'string') continue;
    const file = path.join(pub, p[f]);
    if (!fs.existsSync(file)) {
      errors.push(`${p.id}: ${f} file public/${p[f]} does not exist`);
      continue;
    }
    const size = fs.statSync(file).size;
    if (size > LIMIT[f]) warnings.push(`${p.id}: public/${p[f]} is ${kb(size)} (keep ${f}s under ${kb(LIMIT[f])}; see README)`);
    if (f === 'cover') {
      const dim = imageSize(file);
      if (!dim) warnings.push(`${p.id}: could not read the size of public/${p[f]} (use JPG or PNG)`);
      else if (Math.abs(dim.w / dim.h - 1.6) > 0.03) {
        errors.push(`${p.id}: cover is ${dim.w}x${dim.h}; it must be 16:10 (e.g. 1600x1000), or it will look stretched`);
      }
    }
  }
}

for (const m of warnings) console.warn(`  warn  ${m}`);
for (const m of errors) console.error(`  error ${m}`);
if (errors.length) {
  console.error(`\nprojects.js: ${errors.length} error(s). Fix them before running or deploying the site.`);
  process.exit(1);
}
console.log(`projects.js: ${projects.length} projects OK${warnings.length ? `, ${warnings.length} warning(s)` : ''}.`);
