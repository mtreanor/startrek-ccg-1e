// After a build, gives each person a real page (dist/tom/index.html), so
// /startrek-ccg-1e/tom opens directly on GitHub Pages.
import { copyFileSync, mkdirSync } from 'node:fs';
import { PEOPLE } from '../src/people.js';

for (const { slug } of PEOPLE) {
  mkdirSync(`dist/${slug}`, { recursive: true });
  copyFileSync('dist/index.html', `dist/${slug}/index.html`);
}
copyFileSync('dist/index.html', 'dist/404.html'); // other addresses: "No one called … here"
console.log(`Pages for ${PEOPLE.map((p) => `/${p.slug}`).join(', ')}`);
