import { makeCatalog } from '../shared/catalog.js';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };

export const memory = {
  get name() { return read('stccg-play-name', ''); }, set name(v) { write('stccg-play-name', v); },
  get password() { return read('stccg-play-password', ''); }, set password(v) { write('stccg-play-password', v); },
  // Games this browser has a link to, latest last: code -> { key, seat }
  seat: (code) => read('stccg-play-seats', {})[code] || null,
  sit({ code, key, seat }) { memory.leave(code); write('stccg-play-seats', { ...read('stccg-play-seats', {}), [code]: { key, seat } }); },
  get links() { return Object.entries(read('stccg-play-seats', {})).reverse().slice(0, 20).map(([code, { key }]) => `${code}:${key}`).join(','); },
  leave(code) { const { [code]: _, ...rest } = read('stccg-play-seats', {}); write('stccg-play-seats', rest); },
};

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, { method, headers: { 'Content-Type': 'application/json', 'x-password': encodeURIComponent(memory.password), 'x-links': memory.links }, body: body && JSON.stringify(body) });
  } catch { throw new Error('The server can’t be reached. Check your connection and try again.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw Object.assign(new Error(data?.error || `The server had a problem (${res.status}).`), { status: res.status });
  return data;
}

let catalog = null;
export function loadCatalog() {
  const get = (name) => fetch(`/data/${name}.json`).then((r) => { if (!r.ok) throw new Error('The card list didn’t load. Refresh to try again.'); return r.json(); });
  catalog ||= Promise.all([get('cards'), get('text')]).then(([list, text]) => makeCatalog(list, text));
  catalog.catch(() => { catalog = null; });
  return catalog;
}

// A player's own address for a game. It works on any device, for as long as the game exists.
export const gamePath = (code, key) => `/game/${code}/${key}`;
export const gameLink = (code, key) => window.location.origin + gamePath(code, key);

export const pictureOf = (card) => (card?.image ? `/cards/${card.image}.webp` : null);
export function go(path) { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')); window.scrollTo(0, 0); }
export function Link({ to, children, ...rest }) {
  return <a href={to} {...rest} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to); }}>{children}</a>;
}
