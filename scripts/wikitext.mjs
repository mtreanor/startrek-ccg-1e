// Reads a CardGuide card page: its table of "|label / |value" rows as plain text.
import { readFileSync } from 'node:fs';

// Symbol picture -> its name. The wiki's own descriptions vary ("Engima").
const SYMBOLS = new Map(Object.entries(JSON.parse(readFileSync(new URL('../data/icons.json', import.meta.url), 'utf8'))).map(([name, file]) => [file.toLowerCase(), name]));
SYMBOLS.set('nonaligned.gif', 'Non-Aligned').set('nonalignedmission.jpg', 'Non-Aligned mission');

const ENTITIES = { nbsp: ' ', amp: '&', quot: '"', lt: '<', gt: '>', ndash: '–', mdash: '—', hellip: '…' };

export function plain(value) {
  let t = value
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\}(?=\d+px)/g, '|')
    .replace(/\[\[File:Skilldot[^\]]*\]\]/gi, '\n• ')
    // A symbol: its name, "[Staff]". Other pictures: their description, or file name.
    .replace(/\[\[(?:File|Image):([^\]|]+)((?:\|[^\]]*)?)\]\]/gi, (_, file, rest) => {
      const symbol = SYMBOLS.get(file.trim().replace(/_/g, ' ').toLowerCase());
      if (symbol) return `[${symbol}]`;
      const words = rest.split('|').map((s) => s.trim()).filter((s) => s && !/^(\d*x?\d+px|left|right|center|none|thumb|link=.*)$/i.test(s));
      return `[${words.at(-1) || file.replace(/\.\w+$/, '')}]`;
    })
    .replace(/\[\[:?(?:[^\]|]*\|)*([^\]|]*)\]\]/g, '$1')
    .replace(/\[https?:\S+\s+([^\]]*)\]/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<ref[\s\S]*?<\/ref>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/[\u00a0\u2009]/g, ' ');
  t = t.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n•\s*(?=\n|$)/g, '').replace(/\n{2,}/g, '\n');
  return t.trim();
}

export function readFields(wikitext) {
  const start = wikitext.search(/\{\|[^\n]*\n/);
  const table = start < 0 ? wikitext : wikitext.slice(start);
  const fields = {};
  for (const row of table.split(/^\|-.*$/m).slice(1)) {
    const cells = row.replace(/\n\|\}[\s\S]*$/, '').split(/^\|/m).slice(1);
    if (cells.length < 2) continue;
    // Labels can carry an "(Errata)" link; the text beside it is the original.
    const label = plain(cells[0].replace(/\(\s*\[\[[^\]]*\]\]\s*\)/g, '')).replace(/\u2011/g, '-').replace(/:$/, '').toLowerCase();
    // Drop cell attributes (style="..."|value). Some missions have two cells, one per player's side.
    const value = cells.slice(1).map((c) => plain(c.replace(/^\s*(?:\w+="[^"]*"\s*)+\|?/, ''))).filter(Boolean).join('\n');
    if (label && value && !(label in fields)) fields[label] = value;
  }
  return fields;
}
