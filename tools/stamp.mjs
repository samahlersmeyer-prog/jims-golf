// node tools/stamp.mjs : run before every commit. Tests first, then a new cache version so phones update.
import { execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
execFileSync('node', ['tools/test.mjs'], { stdio: 'inherit' });
const sw = readFileSync('sw.js', 'utf8'), files = JSON.parse(sw.match(/FILES = (\[.*\])/)[1]), h = createHash('sha256');
for (const f of files) h.update(readFileSync(f === './' ? 'index.html' : f));
h.update(sw.replace(/const V = .*/, '')); const v = 'jg-' + h.digest('hex').slice(0, 12);
writeFileSync('sw.js', sw.replace(/const V = ".*"/, `const V = "${v}"`)); console.log(v);
