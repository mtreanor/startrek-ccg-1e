// Stops the build unless the site holds exactly Decipher's official printings:
// the sets and counts in data/expected-sets.json, and nothing else.
import { existsSync, readFileSync } from 'node:fs';
import { parseCsv } from './csv.mjs';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const problems = [];
const official = parseCsv(readFileSync('data/official-cards.csv', 'utf8'));
const expected = read('data/expected-sets.json');
const cards = read('public/data/cards.json');

const counts = {};
for (const c of official) counts[c.Set] = (counts[c.Set] || 0) + 1;
for (const set of new Set([...Object.keys(counts), ...Object.keys(expected)])) {
  if (counts[set] !== expected[set]) problems.push(`${set}: ${counts[set] || 0} cards, expected ${expected[set] || 0}`);
}
const ids = new Set(official.map((c) => c.ID));
if (ids.size !== official.length) problems.push('official-cards.csv repeats an ID');
for (const c of cards) if (!ids.has(c.id)) problems.push(`${c.id} isn't in official-cards.csv`);
if (cards.length !== official.length) problems.push(`cards.json has ${cards.length} cards, the official list ${official.length}; run scripts/build-cards.mjs`);
const missing = cards.filter((c) => c.image !== '' && !existsSync(`public/cards/${c.image || c.id}.webp`));
if (missing.length) problems.push(`${missing.length} images missing, such as ${missing[0].id}; run scripts/fetch-images.mjs`);

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${cards.length} official printings in ${Object.keys(expected).length} sets; nothing else.`);
