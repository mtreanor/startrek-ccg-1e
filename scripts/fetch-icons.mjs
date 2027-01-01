// Downloads the card symbols in data/icons.json (name -> CardGuide wiki file)
// as public/icons/<slug>.png. Rerun to fill gaps.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { iconSlug } from '../src/icons.js';

mkdirSync('public/icons', { recursive: true });
const icons = JSON.parse(readFileSync('data/icons.json', 'utf8'));
const todo = Object.entries(icons).filter(([name]) => !existsSync(`public/icons/${iconSlug(name)}.png`));
const urls = new Map();
for (let i = 0; i < todo.length; i += 50) {
  const body = new URLSearchParams({
    action: 'query', prop: 'imageinfo', iiprop: 'url', format: 'json', formatversion: '2',
    titles: todo.slice(i, i + 50).map(([, file]) => `File:${file}`).join('|'),
  });
  const res = await fetch('https://cardguide.fandom.com/api.php', { method: 'POST', body, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  for (const p of (await res.json()).query.pages) if (p.imageinfo) urls.set(p.title.slice(5), p.imageinfo[0].url);
}
const failed = [];
async function get([name, file]) {
  try {
    const url = urls.get(file);
    if (!url) throw new Error('not on the wiki');
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await sharp(Buffer.from(await res.arrayBuffer())).png().toFile(`public/icons/${iconSlug(name)}.png`);
  } catch (e) { failed.push(`${name} (${file}): ${e.message}`); }
}
const queue = [...todo];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await get(queue.shift()); }));
console.log(`${todo.length - failed.length} of ${todo.length} saved`, failed);
