// The official card list, built by scripts/build-cards.mjs.
const base = import.meta.env?.BASE_URL ?? '/';

const files = new Map();
function getJson(name) {
  if (!files.has(name)) {
    const load = fetch(`${base}data/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(`Couldn't load ${name}.json (HTTP ${res.status})`);
      return res.json();
    });
    load.catch(() => files.delete(name)); // try again next time
    files.set(name, load);
  }
  return files.get(name);
}

export const loadCards = () => getJson('cards').then((list) => list.map((c, i) => ({ aff: [], ...c, order: i })));
// Lore, game text and stats by card id: bigger, so it loads after the list.
export const loadText = () => getJson('text');

export const imageUrl = (card) => (card.image === '' ? null : `${base}cards/${card.image || card.id}.webp`);
export const wikiUrl = (card) => (card.wiki ? `https://cardguide.fandom.com/wiki/${card.wiki}` : null);

export const nameKey = (name) => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

const RARITIES = ['Common', 'Uncommon', 'Rare', 'Bonus Rare', 'Rare Plus', 'Super Rare', 'Very Rare', 'Ultra Rare', 'Starter', 'Premium', 'Preview', 'Promo', 'Box Topper', 'Case Topper'];
export const rarityRank = (r) => { const i = RARITIES.indexOf(r); return i < 0 ? RARITIES.length : i; };
export function rarityClass(r) {
  const rank = rarityRank(r);
  return rank === 0 ? 'r-common' : rank === 1 ? 'r-uncommon' : rank <= 4 ? 'r-rare' : rank <= 7 ? 'r-mythic-rare' : 'r-special';
}
