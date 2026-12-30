// Downloads each official card's scan from the CardGuide wiki, already scaled
// to 500px wide, and saves it as public/cards/<id>.webp. Rerun to fill gaps.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { parseCsv } from './csv.mjs';

sharp.concurrency(1);
mkdirSync('public/cards', { recursive: true });
const todo = parseCsv(readFileSync('data/official-cards.csv', 'utf8'))
  .filter((c) => c.Image && !existsSync(`public/cards/${c.ID}.webp`));
const total = todo.length;
const failed = [];
let done = 0;
async function get(card) {
  const [base, query] = card.Image.split('?');
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${base}/scale-to-width-down/500?${query}`, { headers: { Accept: 'image/webp,*/*' }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 500, withoutEnlargement: true }).webp({ quality: 72 }).toFile(`public/cards/${card.ID}.webp`);
      return;
    } catch (e) {
      if (attempt === 3) failed.push(`${card.ID}: ${e.message}`);
      else await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}
await Promise.all(Array.from({ length: 8 }, async () => {
  while (todo.length) { await get(todo.shift()); if (++done % 500 === 0) console.log(`${done}/${total}`); }
}));
console.log(`${total - failed.length} of ${total} saved`, failed);
