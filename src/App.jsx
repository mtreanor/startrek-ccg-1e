import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CardModal from './CardModal.jsx';
import { DeckPicker, DeckStar } from './DeckMenu.jsx';
import { OwnedMeter, SetFilter } from './Filters.jsx';
import { Symbol } from './Symbol.jsx';
import { loadText, rarityClass, rarityRank } from './cards.js';
import { Toggle } from './controls.jsx';
import { copiesIn } from './decks.js';
import { TYPED } from './icons.js';
import { PEOPLE, findPerson, sheetUrl } from './people.js';
import { ThemeContext, ThemePicker, useTheme } from './themes.jsx';
import { useCollection } from './useCollection.js';
import { useDecks } from './useDecks.js';

const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
const SORTS = {
  release: { label: 'Release', by: () => 0 },
  name: { label: 'Name', by: (a, b) => compare(a.name, b.name) },
  type: { label: 'Type', by: (a, b) => compare(a.type, b.type) || compare(a.name, b.name) },
  aff: { label: 'Affiliation', by: (a, b) => Number(!a.aff.length) - Number(!b.aff.length) || compare(a.aff.join(), b.aff.join()) || compare(a.name, b.name) },
  rarity: { label: 'Rarity', by: (a, b) => rarityRank(a.rarity) - rarityRank(b.rarity) || compare(a.name, b.name) },
  owned: { label: 'Owned first', by: (a, b) => b.copies - a.copies },
};
const DEFAULTS = { sets: null, type: '', aff: '', rarity: '', uni: '', quadrant: '', icon: '', ownership: 'all', deckOnly: false, sort: 'release', dir: 1 };
const PAGE = 120; // rows added at a time as you scroll

function loadView(key) {
  try {
    const v = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(key)) };
    if (!Object.hasOwn(SORTS, v.sort)) v.sort = DEFAULTS.sort;
    if (v.dir !== -1) v.dir = 1;
    if (!Array.isArray(v.sets)) v.sets = null;
    if (!['all', 'owned', 'missing'].includes(v.ownership)) v.ownership = 'all';
    return v;
  } catch { return DEFAULTS; }
}

// /startrek-ccg-1e/tom -> "tom"
function slugFromPath() {
  const path = window.location.pathname.slice(import.meta.env.BASE_URL.length);
  return decodeURIComponent(path).toLowerCase().split('/')[0].replace(/^index\.html$/, '');
}

export default function App() {
  const theme = useTheme();
  const slug = slugFromPath();
  const person = findPerson(slug);
  useEffect(() => { document.title = person ? `${person.name}'s Star Trek CCG Collection` : 'Star Trek CCG Collections'; }, [person]);
  return (
    <ThemeContext.Provider value={theme}>
      {person ? <Collection person={person} /> : <Home unknown={slug} />}
    </ThemeContext.Provider>
  );
}

const Logo = () => <img className="logo" src={`${import.meta.env.BASE_URL}enterprise-d.png`} alt="" width="54" height="54" />;

function Home({ unknown }) {
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><Logo /><h1>Star Trek CCG Collections</h1></div>
        <div className="actions"><ThemePicker /></div>
      </header>
      {unknown && <div className="notice error">No one called “{unknown}” here.</div>}
      <ul className="collection-list">
        {PEOPLE.map((p) => (
          <li key={p.slug}><a href={`${import.meta.env.BASE_URL}${p.slug}`}><strong>{p.name}'s Collection</strong><span>/{p.slug}</span></a></li>
        ))}
      </ul>
    </div>
  );
}

function Collection({ person }) {
  const TOKEN_KEY = `stccg-token:${person.slug}`;
  const VIEW_KEY = `stccg-view:${person.slug}`;
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [showUnlock, setShowUnlock] = useState(false);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);
  const toast = useCallback((message, kind = 'error') => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const lock = useCallback(() => { localStorage.removeItem(TOKEN_KEY); setToken(''); }, [TOKEN_KEY]);
  const rejected = useCallback(() => { lock(); setShowUnlock(true); toast('That password was rejected. Enter it again.'); }, [lock, toast]);

  const url = sheetUrl(person);
  const { status, cards, error, unknown, pending, reload, save } = useCollection({ url, token, onTokenRejected: rejected, toast });
  const online = status === 'ready' || status === 'refreshing';
  const canEdit = status === 'ready' && Boolean(token);
  const onLocked = useCallback(() => {
    if (status === 'refreshing') toast('Still refreshing. Try again in a moment.', 'info');
    else if (!online) toast('The spreadsheet isn’t connected, so nothing can be changed.', 'info');
    else { setShowUnlock(true); toast('Unlock editing (top right) first.', 'info'); }
  }, [online, status, toast]);
  const decks = useDecks({ person, cards, save, canEdit, onLocked, toast });
  const deck = decks.active;

  const setCopies = useCallback((card, copies) => {
    if (!canEdit) { onLocked(); return; }
    if (copies === 0 && card.copies > 1 && !window.confirm(`Mark all ${card.copies} copies of ${card.name} as not owned?`)) return;
    save(card, 'copies', copies);
  }, [canEdit, onLocked, save]);

  const [view, setView] = useState(() => loadView(VIEW_KEY));
  const change = (patch) => setView((v) => ({ ...v, ...patch }));
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* private mode */ } }, [VIEW_KEY, view]);
  const [search, setSearch] = useState('');
  const [inText, setInText] = useState(false);
  const [text, setText] = useState(null);
  useEffect(() => {
    if (inText && !text) loadText().then(setText).catch((err) => { setInText(false); toast(err.message); });
  }, [inText, text, toast]);
  const [openId, setOpenId] = useState(null);

  const setOptions = useMemo(() => {
    const byName = new Map(); // in release order, as the cards are
    for (const c of cards) {
      const o = byName.get(c.set) || { name: c.set, year: c.year, owned: 0, total: 0 };
      o.total++;
      if (c.copies) o.owned++;
      byName.set(c.set, o);
    }
    return [...byName.values()];
  }, [cards]);
  const types = useMemo(() => [...new Set(cards.map((c) => c.type))].sort(compare), [cards]);
  const affs = useMemo(() => [...new Set(cards.flatMap((c) => c.aff))].sort(compare), [cards]);
  const rarities = useMemo(() => [...new Set(cards.map((c) => c.rarity))].sort((a, b) => rarityRank(a) - rarityRank(b)), [cards]);

  const quadrants = useMemo(() => ['Alpha', 'Gamma', 'Delta', 'Mirror'].filter((q) => cards.some((c) => c.quadrant === q)), [cards]);
  const icons = useMemo(() => [...new Set(cards.flatMap((c) => c.icons || []))].sort(compare), [cards]);

  // The current list before All/Owned/Missing, which the owned meter counts.
  const scope = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const haystack = (c) => {
      const t = inText && text ? Object.values(text[c.id] || {}).join(' ') : '';
      return `${c.name} ${c.number || ''} ${t}`.toLowerCase().replace(/[’‘]/g, "'");
    };
    return cards.filter((c) =>
      (!view.sets || view.sets.includes(c.set)) &&
      (!view.type || c.type === view.type) &&
      (!view.aff || c.aff.includes(view.aff)) &&
      (!view.rarity || c.rarity === view.rarity) &&
      (!view.uni || c.uni === view.uni) &&
      (!view.quadrant || c.quadrant === view.quadrant) &&
      (!view.icon || c.icons?.includes(view.icon)) &&
      (!view.deckOnly || copiesIn(c, deck) > 0) &&
      (!words.length || ((h) => words.every((w) => h.includes(w.replace(/[’‘]/g, "'"))))(haystack(c))));
  }, [cards, search, inText, text, view.sets, view.type, view.aff, view.rarity, view.uni, view.quadrant, view.icon, view.deckOnly, deck]);
  const visible = useMemo(() => scope
    .filter((c) => view.ownership === 'all' || (view.ownership === 'owned') === c.copies > 0)
    .sort((a, b) => (SORTS[view.sort].by(a, b) || a.order - b.order) * view.dir), [scope, view.ownership, view.sort, view.dir]);
  const owned = scope.filter((c) => c.copies).length;
  const filtered = search || inText || Object.keys(DEFAULTS).some((k) => !['sort', 'dir'].includes(k) && view[k] !== DEFAULTS[k]);

  // Show the first rows, and more as the end of the list nears.
  const listKey = JSON.stringify([view, search, inText]);
  const [shown, setShown] = useState({ key: listKey, rows: PAGE });
  const rows = shown.key === listKey ? shown.rows : PAGE;
  const more = useRef(null);
  useEffect(() => {
    if (!more.current) return undefined;
    const seen = new IntersectionObserver((e) => { if (e[0].isIntersecting) setShown({ key: listKey, rows: rows + PAGE }); }, { rootMargin: '1200px' });
    seen.observe(more.current);
    return () => seen.disconnect();
  }, [listKey, rows, visible.length]);

  // Rows call the newest handlers without re-rendering when those change.
  const act = useRef();
  act.current = { open: setOpenId, copies: setCopies, star: (card) => decks.toggle(card, deck) };

  const open = cards.find((c) => c.id === openId);
  const toastList = <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>)}</div>;
  const header = (key, label, className) => (
    <th className={className} aria-sort={view.sort === key ? (view.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className="sort" onClick={() => change(view.sort === key ? { dir: -view.dir } : { sort: key, dir: 1 })}>
        {label}<span className="sort-arrow">{view.sort === key ? (view.dir === 1 ? '▲' : '▼') : ''}</span>
      </button>
    </th>
  );
  const choose = (key, all, options, label = (o) => o) => (
    <select value={view[key]} onChange={(e) => change({ [key]: e.target.value })} aria-label={all.replace('All ', '')}>
      <option value="">{all}</option>
      {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
    </select>
  );

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <a className="logo-link" href={import.meta.env.BASE_URL} aria-label="All collections" title="All collections"><Logo /></a>
          <h1>{person.name}'s Star Trek CCG</h1>
        </div>
        <div className="actions">
          <ThemePicker />
          {url && <button className="ghost" onClick={reload} disabled={status === 'loading' || status === 'refreshing'}>{status === 'refreshing' ? 'Refreshing…' : '↻ Refresh'}</button>}
          {online && (token
            ? <button className="ghost" onClick={lock}>🔓 Lock</button>
            : <button className="primary" onClick={() => setShowUnlock((v) => !v)}>🔒 Unlock editing</button>)}
          {showUnlock && !token && online && (
            <Unlock onCancel={() => setShowUnlock(false)} onSave={(t) => { localStorage.setItem(TOKEN_KEY, t); setToken(t); setShowUnlock(false); }} />
          )}
        </div>
      </header>

      {status === 'error' && <div className="notice error">{error} <button className="ghost" onClick={reload}>Try again</button></div>}
      {status === 'offline' && (error
        ? <div className="notice error">Couldn't load {person.name}'s spreadsheet, so what's owned isn't shown: {error} <button className="ghost" onClick={reload}>Try again</button></div>
        : <div className="notice">{person.name}'s spreadsheet isn't connected yet. You can browse every card, but not mark what's owned.</div>)}
      {online && unknown > 0 && <div className="notice">{unknown} spreadsheet {unknown === 1 ? 'row has an ID' : 'rows have IDs'} that no official card has, so {unknown === 1 ? 'it isn’t' : 'they aren’t'} shown.</div>}

      {status === 'loading' ? <div className="notice">Loading cards…</div> : cards.length > 0 && (
        <>
          <section className="filters">
            <div className="search">
              <input type="search" placeholder={inText ? 'Search names and card text…' : 'Search names…'} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
              <button type="button" className={inText ? 'active' : ''} aria-pressed={inText} title="Search lore, skills and game text too" onClick={() => setInText((v) => !v)}>Card text</button>
            </div>
            <SetFilter options={setOptions} selected={view.sets} onChange={(sets) => change({ sets })} />
            {choose('type', 'All types', types)}
            {choose('aff', 'All affiliations', affs)}
            {choose('rarity', 'All rarities', rarities)}
            {choose('quadrant', 'All quadrants', quadrants, (q) => `${q} Quadrant`)}
            {choose('icon', 'All symbols', icons)}
            {choose('uni', 'Universal or not', ['Universal', 'Enigma'], (u) => `${TYPED[u]} ${u}`)}
            <div className="segmented" role="group" aria-label="Ownership">
              {['all', 'owned', 'missing'].map((o) => (
                <button key={o} className={view.ownership === o ? 'active' : ''} aria-pressed={view.ownership === o} onClick={() => change({ ownership: o })}>{o[0].toUpperCase() + o.slice(1)}</button>
              ))}
            </div>
            <div className="deck-controls">
              <DeckPicker decks={decks} />
              <div className="segmented"><button className={view.deckOnly ? 'active' : ''} aria-pressed={view.deckOnly} title={`Show only the cards in ${deck}`} onClick={() => change({ deckOnly: !view.deckOnly })}>Deck only</button></div>
            </div>
            <div className="sort-control">
              <select value={view.sort} onChange={(e) => change({ sort: e.target.value, dir: 1 })} aria-label="Sort by">
                {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>Sort: {s.label}</option>)}
              </select>
              <button className="dir" onClick={() => change({ dir: -view.dir })} aria-label={view.dir === 1 ? 'Ascending; switch to descending' : 'Descending; switch to ascending'}>{view.dir === 1 ? '↑' : '↓'}</button>
            </div>
            {filtered && <button className="ghost" onClick={() => { setSearch(''); setInText(false); change({ ...DEFAULTS, sort: view.sort, dir: view.dir }); }}>Clear filters</button>}
            {online ? (
              <OwnedMeter owned={owned} total={scope.length} everything={scope.length === cards.length} deck={view.deckOnly ? deck : ''} shown={visible.length} ownership={view.ownership} onOwnership={(ownership) => change({ ownership })} />
            ) : <div className="owned-meter">{visible.length.toLocaleString()} cards</div>}
          </section>

          <div className="table-wrap">
            <table className="cards">
              <thead><tr>
                {header('owned', 'Have', 'col-owned')}
                {header('name', 'Name', 'col-name')}
                {header('type', 'Type', 'col-type')}
                {header('aff', 'Affiliation', 'col-aff')}
                {header('rarity', 'Rarity', 'col-rarity')}
                {header('release', 'Set', 'col-series')}
                <th className="col-star"><span className="star-head" title={`Stars add cards to ${deck}`}>Deck</span></th>
              </tr></thead>
              <tbody>
                {visible.slice(0, rows).map((c) => (
                  <Row key={c.id} card={c} deck={deck} act={act} copiesPending={pending.has(`${c.id}:copies`)} deckPending={pending.has(`${c.id}:decks`)} />
                ))}
                {visible.length === 0 && <tr><td colSpan={7} className="empty">No cards match these filters.</td></tr>}
              </tbody>
            </table>
            {rows < visible.length && <div ref={more} className="more" aria-hidden="true">Loading more…</div>}
          </div>
        </>
      )}

      {open && (
        <CardModal card={open} cards={cards} canEdit={canEdit} decks={decks} pending={pending} onCopies={setCopies} onSave={save} onOpen={setOpenId} onClose={() => setOpenId(null)} toasts={toastList} />
      )}
      {/* The card window sits above everything, so toasts show inside it while it's open. */}
      {!open && toastList}
    </div>
  );
}

const Row = memo(function Row({ card, deck, act, copiesPending, deckPending }) {
  const extra = [card.foil && 'foil', card.alt?.toLowerCase()].filter(Boolean).join(', ');
  return (
    <tr className={card.copies ? 'owned' : ''}>
      <td className="col-owned">
        <Toggle checked={card.copies > 0} label={`${card.copies ? 'Owned' : 'Not owned'}: ${card.name}, ${card.set}`} pending={copiesPending} onChange={(on) => act.current.copies(card, on ? card.kept || 1 : 0)} />
      </td>
      <td className="col-name">
        <button className="card-name" onClick={() => act.current.open(card.id)}>{card.uni && <><Symbol name={card.uni} /> </>}{card.name}</button>
        {card.icons && <span className="row-symbols">{card.icons.map((n) => <Symbol key={n} name={n} />)}</span>}
        {card.copies > 1 && <span className="copies">×{card.copies}</span>}
        {extra && <span className="extra">{extra}</span>}
        <span className="mobile-meta">
          <span className="mobile-type">{card.type}</span>{card.aff.length > 0 && <> · {card.aff.join(' / ')}</>}
          <span className="meta-series">{card.set}</span>
        </span>
      </td>
      <td className="col-type">{card.type}</td>
      <td className="col-aff">{card.aff.map((a, i) => <span key={a}>{i > 0 && ' / '}<span className="nowrap"><Symbol name={a} /> {a}</span></span>)}</td>
      <td className="col-rarity"><span className={`rarity-badge ${rarityClass(card.rarity)}`}>{card.rarity}</span></td>
      <td className="col-series">{card.set}</td>
      <td className="col-star"><DeckStar card={card} deck={deck} pending={deckPending} onToggle={() => act.current.star(card)} /></td>
    </tr>
  );
});

function Unlock({ onSave, onCancel }) {
  const [value, setValue] = useState('');
  return (
    <form className="unlock" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSave(value.trim()); }}>
      <label htmlFor="token">Password</label>
      <input id="token" type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
      <p className="hint">The TOKEN set in the spreadsheet's script. Saved in this browser only.</p>
      <div className="row">
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary">Unlock</button>
      </div>
    </form>
  );
}
