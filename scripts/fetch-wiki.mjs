// Saves the CardGuide wiki page behind every card in data/official-cards.csv
// to .cache/wiki.json (page title -> wikitext). Rerun to fill in what's missing.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parseCsv } from './csv.mjs';

const OUT = '.cache/wiki.json';
mkdirSync('.cache', { recursive: true });
const pages = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const titleOf = (url) => decodeURIComponent(url.split('/wiki/')[1]).replace(/_/g, ' ');
const wanted = [...new Set(parseCsv(readFileSync('data/official-cards.csv', 'utf8'))
  .filter((c) => c['Wiki Page']).map((c) => titleOf(c['Wiki Page'])))].filter((t) => !(t in pages));
const batches = [];
for (let i = 0; i < wanted.length; i += 50) batches.push(wanted.slice(i, i + 50));

async function run(titles) {
  const body = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    format: 'json', formatversion: '2', redirects: '1', titles: titles.join('|'),
  });
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch('https://cardguide.fandom.com/api.php', { method: 'POST', body });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { query } = await res.json();
      const alias = new Map([...(query.normalized || []), ...(query.redirects || [])].map((r) => [r.from, r.to]));
      const text = new Map(query.pages.map((p) => [p.title, p.revisions?.[0]?.slots.main.content ?? null]));
      for (const t of titles) {
        let to = t;
        for (let i = 0; i < 3 && alias.has(to); i++) to = alias.get(to);
        if (text.get(to)) pages[t] = text.get(to);
      }
      return;
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}
await Promise.all([0, 1, 2, 3].map(async () => { while (batches.length) await run(batches.shift()); }));
writeFileSync(OUT, JSON.stringify(pages));
const missing = wanted.filter((t) => !(t in pages));
console.log(`${Object.keys(pages).length} pages saved, ${missing.length} missing`, missing.slice(0, 20));
