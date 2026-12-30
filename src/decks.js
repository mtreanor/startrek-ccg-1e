// Decks. The sheet's "Decks" column holds the decks a card is in, with copy
// counts in curly braces: "Borg {2}, Klingon" (no braces means 1).
const COUNT = /^(.+?)\s*\{\s*(\d+)\s*\}$/;

export const sameName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0;

export function parseDecks(raw) {
  const decks = [];
  for (const part of String(raw ?? '').split(',')) {
    const t = part.trim();
    if (!t) continue;
    const m = COUNT.exec(t);
    const name = m ? m[1] : t;
    const copies = m ? Math.max(1, Number(m[2])) : 1;
    if (!decks.some((d) => sameName(d.name, name))) decks.push({ name, copies });
  }
  return decks;
}

export const formatDecks = (decks) => decks.map((d) => (d.copies === 1 ? d.name : `${d.name} {${d.copies}}`)).join(', ');

export const copiesIn = (card, deck) => card.decks.find((d) => sameName(d.name, deck))?.copies ?? 0;

// A card's decks with one deck set to some copies; 0 takes it out.
export function withDeck(decks, deck, copies) {
  const at = decks.findIndex((d) => sameName(d.name, deck));
  if (copies < 1) return decks.filter((_, i) => i !== at);
  return at < 0 ? [...decks, { name: deck, copies }] : decks.map((d, i) => (i === at ? { ...d, copies } : d));
}

// A name that reads back the same from the sheet: a letter, no commas or braces.
export function cleanDeckName(raw) {
  const name = String(raw ?? '').replace(/[,{}]/g, ' ').replace(/^['=+\-@\s]+/, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  return /\p{L}/u.test(name) ? name : '';
}
