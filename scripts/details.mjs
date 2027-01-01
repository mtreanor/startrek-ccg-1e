// The spreadsheet's card columns, which follow the ones you edit.
export const DETAILS = ['Released', 'Card Number', 'Border', 'Affiliation', 'Class', 'Universal/Enigma', 'Universe', 'Quadrant', 'Icons',
  'Integrity', 'Cunning', 'Strength', 'Range', 'Weapons', 'Shields', 'Hull', 'Points', 'Attack', 'Defense'];

export const EXPANSIONS = new Set(['Deep Space Nine', 'Voyager', 'Blaze of Glory', 'The Dominion', 'The Borg', 'First Contact', 'Holodeck Adventures',
  'The Trouble With Tribbles', 'The Motion Pictures', 'Rules of Acquisition', 'Mirror, Mirror', 'Promo', 'All Good Things', 'The Fajo Collection']);

// Measured from the scans. Every other printing is black.
const WHITE = new Set(["Premiere Unlimited '94", "Premiere Unlimited '95", 'Warp Pack', 'First Anthology', 'Introductory Two-Player Game']);
const WHITE_CARDS = new Set(['u-s-s-defiant-ds9', 'seven-of-nine-td', 'admiral-riker-td', 'captain-kirk-td', 'worf-son-of-mogh-td']);
function border({ id, set, type }) {
  if (set === 'Trouble with Tribbles Starter Reprints') return ''; // no scans of these to tell from
  if (set === "Collector's Tin") return 'Silver';
  // The two-player game's premium cards are black, the rest of it white.
  if (set === 'Introductory Two-Player Game' && (type === 'Personnel' || id === 'data-laughing-i2pg')) return 'Black';
  return WHITE.has(set) || WHITE_CARDS.has(id) ? 'White' : 'Black';
}

// OFFICER -> Officer, K'VORT CLASS -> K'Vort Class, V.I.P. as it is
const title = (s) => s.toLowerCase().replace(/v\.i\.p\./g, 'V.I.P.').replace(/(^|[\s'\-+/(])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\s*\+\s*/g, ' + ')
  .replace(/\bVi\b/, 'VI').replace(/^Nx /, 'NX ').replace("Son'A", "Son'a").replace('-Of-', '-of-').replace("K'T'Inga", "K't'inga");
const TYPED = { Universal: '❖', Enigma: '✶' };

// card: an entry of cards.json; text: its entry in text.json.
export function detailRow(card, text) {
  const icons = card.icons || [];
  const drone = /IDENTIFICATION: ([^\n]*DRONE)/i.exec(text.lore || '')?.[1]; // Borg have no classification
  const kind = text.classification || text.shipClass || text.facility || drone || '';
  const universe = ['Alternate Universe', 'Hologram', 'Orb'].find((n) => icons.includes(n)) || '';
  return [card.year, card.number?.split(/[ *]/)[0] ?? '', border(card), (card.aff || []).join(' / '), title(kind), TYPED[card.uni] || '',
    universe, card.quadrant || '', icons.join(', '),
    ...['integrity', 'cunning', 'strength', 'range', 'weapons', 'shields', 'hull', 'points', 'attack', 'defense'].map((k) => text[k] ?? '')];
}
