// Every theme has to be readable, and the two players easy to tell apart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync('play/src/themes.css', 'utf8');
const themes = Object.fromEntries([...css.matchAll(/html\[data-theme="(\w+)"\] \{([^}]*)\}/g)].map(([, id, body]) => [id, Object.fromEntries([...body.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, k, v]) => [k, v]))]));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex) => { const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const apart = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

test('each theme sets every colour the styles use', () => {
  assert.deepEqual(Object.keys(themes), ['tng', 'ds9', 'voyager']);
  const own = new Set(['cw', 'side', 'edge', 'dim', 'i', 'n']); // set where they're used
  const used = new Set(['play', 'table'].flatMap((f) => [...readFileSync(`play/src/${f}.css`, 'utf8').matchAll(/var\(--([\w-]+)(,)?/g)].filter((m) => !m[2] && !own.has(m[1])).map((m) => m[1])));
  for (const [id, t] of Object.entries(themes)) for (const v of used) assert.ok(t[v], `${id} has no --${v}`);
});

test('text is readable in every theme', () => {
  for (const [id, t] of Object.entries(themes)) {
    const pairs = [['on-you', 'you'], ['on-title', 'title'], ['btn-text', 'btn'], ['on-head', 'head'], ['alert-text', 'alert']];
    for (const text of ['text', 'muted', 'faint', 'title', 'you', 'them', 'good', 'ask', 'bad']) for (const on of ['bg', 'panel', 'raised', 'well']) pairs.push([text, on]);
    for (const [a, b] of pairs) assert.ok(contrast(t[a], t[b]) >= 4.5, `${id}: --${a} on --${b} is ${contrast(t[a], t[b]).toFixed(2)}`);
    for (const [a, b] of [['you', 'them'], ['good', 'ask'], ['good', 'bad'], ['ask', 'bad']]) assert.ok(apart(t[a], t[b]) > 90, `${id}: --${a} and --${b} look alike`);
  }
});
