// Where a card can be. A zone is a string, and state.zones maps it to card ids in order.
//   hand:0 deck:0 discard:0 out:0 bonus:0 seed:0 mis:0 qdeck:0 tent:0   a player's piles
//   table:0     a player's cards on the table, away from the spaceline
//   line        the spaceline: missions, left to right. A location is its mission's id
//   seeds:<m>   face down under a mission; the last one is the bottom card, met first
//   at:<m>      played on the mission itself
//   sp:<m>:0    a player's side of a location, in space
//   pl:<m>:0    a player's side of a location, on the planet
//   on:<card>   aboard a ship, in a facility, or attached to a card
//   stage       being revealed or played right now, in the middle of the table
export const PILES = ['hand', 'deck', 'discard', 'out', 'bonus', 'seed', 'mis', 'qdeck', 'tent'];
const SECRET = ['hand', 'deck', 'seed', 'mis', 'qdeck', 'tent'];

export function zone(z) {
  const [kind, a, b] = String(z).split(':');
  if (PILES.includes(kind) || kind === 'table') return { kind, seat: Number(a) };
  if (kind === 'sp' || kind === 'pl') return { kind, loc: a, seat: Number(b) };
  if (kind === 'seeds' || kind === 'at') return { kind, id: a, loc: a };
  if (kind === 'on') return { kind, id: a };
  return { kind };
}

export const isPile = (z) => PILES.includes(zone(z).kind);
export const isSecret = (z) => SECRET.includes(zone(z).kind);
export const inside = (z) => !isPile(z); // in play, or on its way

// Is this somewhere a card can go in this game?
export function exists(state, z) {
  if (typeof z !== 'string') return false;
  const p = zone(z);
  const seat = p.seat === 0 || p.seat === 1;
  if (PILES.includes(p.kind) || p.kind === 'table') return seat && z === `${p.kind}:${p.seat}`;
  if (p.kind === 'sp' || p.kind === 'pl') return seat && state.zones.line.includes(p.loc) && z === `${p.kind}:${p.loc}:${p.seat}`;
  if (p.kind === 'seeds' || p.kind === 'at') return state.zones.line.includes(p.id) && z === `${p.kind}:${p.id}`;
  if (p.kind === 'on') return Object.hasOwn(state.cards, p.id) && z === `on:${p.id}` && inside(state.cards[p.id].z);
  return z === 'line' || z === 'stage';
}

// The location a zone is at, or null.
export function placeOf(state, z) {
  for (let hops = 0; hops < 20; hops++) {
    const p = zone(z);
    if (p.loc) return p.loc;
    if (p.kind !== 'on') return null;
    const host = state.cards[p.id];
    if (!host) return null;
    if (host.z === 'line') return p.id;
    z = host.z;
  }
  return null;
}

// Everything aboard or attached to a card, all the way down.
export function under(state, id) {
  return (state.zones[`on:${id}`] || []).flatMap((k) => [k, ...under(state, k)]);
}
