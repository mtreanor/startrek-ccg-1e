import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { PEOPLE, sheetUrl } from '../../src/people.js';
import { loadSheet } from '../../src/sheet.js';
import { SECTIONS, SECTION_NAMES, checkDeck, countOf, emptyDeck, sectionFor } from '../shared/catalog.js';
import { Link, api, go, pictureOf } from './api.jsx';
import { Peek, usePeek } from './Peek.jsx';
import { CardWords, Header } from './bits.jsx';

const CORE = ['Premiere Limited', 'Alternate Universe', 'Q-Continuum'];
const TYPES = ['Mission', 'Dilemma', 'Artifact', 'Facility', 'Doorway', 'Personnel', 'Ship', 'Equipment', 'Event', 'Interrupt', 'Q card'];

export function Decks({ catalog }) {
  const [decks, setDecks] = useState(null);
  const [error, setError] = useState('');
  const load = () => api('GET', 'decks').then(setDecks, (e) => setError(e.message));
  useEffect(() => { load(); }, []);
  async function create(deck) { try { go(`/decks/${(await api('POST', 'decks', deck)).id}`); } catch (e) { setError(e.message); } }
  async function remove(deck) {
    if (!window.confirm(`Delete ${deck.name}? Games already started with it carry on.`)) return;
    try { await api('DELETE', `decks/${deck.id}`); load(); } catch (e) { setError(e.message); }
  }
  return (
    <div className="page">
      <Header here="decks" />
      {error && <p className="notice bad">{error}</p>}
      <div className="row"><h2>Decks</h2><button className="go" onClick={() => create({ ...emptyDeck(), name: 'New deck' })}>New deck</button></div>
      <ul className="decks">
        {decks?.map((d) => {
          const problems = checkDeck(d, catalog);
          const face = Object.keys({ ...d.cards.draw, ...d.cards.missions }).map((id) => catalog.get(id)).find((c) => c?.type === 'Ship' || c?.type === 'Personnel');
          return (
            <li key={d.id} className="box">
              {face && <img src={pictureOf(face)} alt="" loading="lazy" />}
              <div>
                <b>{d.name}</b>
                <span>{countOf(d.cards.missions)} missions · {countOf(d.cards.seed)} seed · {countOf(d.cards.draw)} draw{countOf(d.cards.q) ? ` · ${countOf(d.cards.q)} Q` : ''}</span>
                <span className={problems.length ? 'warn' : 'fine'}>{problems.length ? problems[0] : 'Ready to play'}</span>
                <div className="does">
                  {d.starter ? <button onClick={() => create({ name: `${d.name} copy`, cards: d.cards })}>Copy and edit</button>
                    : <><button onClick={() => go(`/decks/${d.id}`)}>Edit</button><button onClick={() => create({ name: `${d.name} copy`, cards: d.cards })}>Copy</button><button className="quiet" onClick={() => remove(d)}>Delete</button></>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <FromCollection catalog={catalog} onCreate={create} />
    </div>
  );
}

// Decks made on the collection site, which live in each person's spreadsheet.
function FromCollection({ catalog, onCreate }) {
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function look(person) {
    setBusy(person.name); setError('');
    try {
      const { byId } = await loadSheet(sheetUrl(person));
      const decks = new Map();
      for (const [id, row] of byId) {
        const card = catalog.get(id);
        for (const { name, copies } of card ? row.decks : []) {
          const key = name.toLowerCase();
          if (!decks.has(key)) decks.set(key, { ...emptyDeck(), name });
          decks.get(key).cards[sectionFor(card)][id] = copies;
        }
      }
      setFound({ person, decks: [...decks.values()] });
    } catch (e) { setError(`${person.name}’s collection didn’t load: ${e.message}`); }
    setBusy('');
  }
  return (
    <section className="box">
      <h2>From a collection</h2>
      <p className="hint">Makes a copy here of a deck built on the collection site. Later changes there don’t carry over.</p>
      <div className="does">{PEOPLE.filter((p) => p.appsScriptUrl).map((p) => <button key={p.slug} disabled={Boolean(busy)} onClick={() => look(p)}>{busy === p.name ? 'Loading…' : `${p.name}’s decks`}</button>)}</div>
      {error && <p className="notice bad">{error}</p>}
      {found && !found.decks.length && <p className="hint">{found.person.name} has no decks yet. They’re made with the ★ on the collection site.</p>}
      {found?.decks.map((d) => <div className="row line" key={d.name}><span>{d.name} <small>{SECTIONS.reduce((n, s) => n + countOf(d.cards[s]), 0)} cards</small></span><button onClick={() => onCreate(d)}>Bring in</button></div>)}
    </section>
  );
}

export function DeckBuilder({ id, catalog }) {
  const [deck, setDeck] = useState(null);
  const [saved, setSaved] = useState('saved');
  const [error, setError] = useState('');
  const [view, setView] = useState({ q: '', type: '', aff: '', sets: 'core' });
  const [focus, setFocus] = useState(null);
  const [limit, setLimit] = useState(60);
  const query = useDeferredValue(view);
  const root = useRef(null), peek = usePeek(root, Boolean(deck));
  const latest = useRef(null);
  useEffect(() => { api('GET', 'decks').then((all) => { const d = all.find((x) => x.id === id && !x.starter); if (d) setDeck(d); else setError('That deck isn’t there any more.'); }, (e) => setError(e.message)); }, [id]);

  // Saves itself a moment after each change, and straight away when leaving.
  const busy = useRef(null);
  const save = useRef(async () => {
    while (busy.current) await busy.current; // one at a time, so an older copy can't land last
    const d = latest.current;
    if (!d) return;
    latest.current = null;
    let done;
    busy.current = new Promise((r) => { done = r; });
    setSaved('saving');
    try { await api('PUT', `decks/${d.id}`, { ...d, name: d.name.trim() || 'Untitled deck' }); setSaved(latest.current ? 'saving' : 'saved'); setError(''); } catch (e) { latest.current ||= d; setSaved('failed'); setError(e.message); }
    busy.current = null;
    done();
  }).current;
  function change(next) { setDeck(next); latest.current = next; setSaved('saving'); }
  useEffect(() => { if (!latest.current) return undefined; const t = setTimeout(save, 600); return () => clearTimeout(t); }, [deck, save]);
  useEffect(() => {
    const warn = (e) => { if (latest.current) { save(); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); save(); };
  }, [save]);

  const put = (section, cardId, by) => {
    const n = Math.max(0, (deck.cards[section][cardId] || 0) + by);
    const { [cardId]: _, ...rest } = deck.cards[section];
    change({ ...deck, cards: { ...deck.cards, [section]: n ? { ...deck.cards[section], [cardId]: n } : rest } });
  };
  const shift = (from, to, cardId) => {
    const { [cardId]: n, ...rest } = deck.cards[from];
    change({ ...deck, cards: { ...deck.cards, [from]: rest, [to]: { ...deck.cards[to], [cardId]: (deck.cards[to][cardId] || 0) + n } } });
  };

  const sets = useMemo(() => [...new Set([...catalog.values()].map((c) => c.set))], [catalog]);
  const results = useMemo(() => {
    const words = query.q.toLowerCase().split(/\s+/).filter(Boolean), seen = new Set();
    return [...catalog.values()].filter((c) => {
      if (query.sets === 'core' ? !CORE.includes(c.set) : query.sets !== 'all' && c.set !== query.sets) return false;
      if (query.type && c.type !== query.type) return false;
      if (query.aff && !(c.type === 'Mission' ? c.attempt?.includes(`[${query.aff}]`) : c.aff.includes(query.aff))) return false;
      if (words.length) { const hay = `${c.name} ${c.skills || ''} ${c.text || ''} ${c.classification || ''} ${c.requires || ''}`.toLowerCase(); if (!words.every((w) => hay.includes(w))) return false; }
      if (query.sets === 'all') { const key = `${c.name}|${c.type}`; if (seen.has(key)) return false; seen.add(key); }
      return true;
    });
  }, [catalog, query]);
  const filter = (patch) => { setView((v) => ({ ...v, ...patch })); setLimit(60); };

  if (!deck) return <div className="page"><Header here="decks" />{error ? <p className="notice bad">{error}</p> : <p className="hint">Loading…</p>}</div>;
  const problems = checkDeck(deck, catalog);
  const inDeck = (cardId) => SECTIONS.reduce((n, s) => n + (deck.cards[s][cardId] || 0), 0);
  const shown = focus && catalog.get(focus);
  return (
    <div className="builder" ref={root}>
      {peek && <Peek card={catalog.get(peek.id)} at={peek.at} />}
      <Header here="decks"><span className={`saved ${saved}`}>{{ saved: 'Saved', saving: 'Saving…', failed: 'Not saved' }[saved]}</span></Header>
      <div className="finder">
        <div className="filters">
          <input type="search" placeholder="Search names, skills and text" aria-label="Search cards" value={view.q} onChange={(e) => filter({ q: e.target.value })} />
          <select aria-label="Type" value={view.type} onChange={(e) => filter({ type: e.target.value })}><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          <select aria-label="Affiliation" value={view.aff} onChange={(e) => filter({ aff: e.target.value })}><option value="">All affiliations</option>{['Federation', 'Klingon', 'Romulan', 'Non-Aligned', 'Neutral', ...(view.sets === 'core' ? [] : ['Bajoran', 'Borg', 'Cardassian', 'Dominion', 'Ferengi', 'Hirogen', 'Kazon', 'Starfleet', 'Vidiian'])].map((a) => <option key={a}>{a}</option>)}</select>
          <select aria-label="Sets" value={view.sets} onChange={(e) => filter({ sets: e.target.value })}><option value="core">Premiere, AU and Q-Continuum</option><option value="all">Every set</option>{sets.map((s) => <option key={s}>{s}</option>)}</select>
          <span className="hint">{results.length} cards</span>
        </div>
        <div className="grid">
          {results.slice(0, limit).map((c) => (
            <button key={c.id} className="pick" data-peek={c.id} aria-label={`Add ${c.name}`} onClick={() => put(sectionFor(c), c.id, 1)} onMouseEnter={() => setFocus(c.id)} onFocus={() => setFocus(c.id)}>
              {pictureOf(c) ? <img src={pictureOf(c)} alt="" loading="lazy" /> : <span>{c.name}</span>}
              {inDeck(c.id) > 0 && <b>{inDeck(c.id)}</b>}
            </button>
          ))}
        </div>
        {results.length > limit && <button className="more" onClick={() => setLimit((n) => n + 120)}>Show more</button>}
      </div>
      <aside className="list">
        <input className="name" aria-label="Deck name" value={deck.name} maxLength={60} onChange={(e) => change({ ...deck, name: e.target.value })} />
        {error && <p className="notice bad">{error} <button onClick={() => save()}>Try again</button></p>}
        {problems.length ? <ul className="problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="fine">Ready to play</p>}
        {shown && <div className="glance">{pictureOf(shown) && <img src={pictureOf(shown)} alt="" />}<CardWords card={shown} /></div>}
        {SECTIONS.map((s) => {
          const rows = Object.entries(deck.cards[s]).map(([cid, n]) => [catalog.get(cid), n]).filter(([c]) => c).sort(([a], [b]) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
          if (!rows.length && (s === 'q' || s === 'tent')) return null;
          const n = countOf(deck.cards[s]);
          return (
            <section key={s}>
              <h3>{SECTION_NAMES[s]} <span>{s === 'missions' ? `${n} of 6` : s === 'seed' ? `${n} of up to 30` : s === 'draw' ? `${n}, at least 30` : n}</span></h3>
              {!rows.length && <p className="hint">{s === 'missions' ? 'Click missions to add them.' : s === 'seed' ? 'Dilemmas, artifacts, an outpost and doorways.' : 'Personnel, ships, events and the rest.'}</p>}
              {rows.map(([c, k], i) => (
                <div key={c.id}>
                  {rows[i - 1]?.[0].type !== c.type && s !== 'missions' && s !== 'q' && <h4>{c.type} <span>{rows.filter(([x]) => x.type === c.type).reduce((a, [, x]) => a + x, 0)}</span></h4>}
                  <div className="entry" data-peek={c.id} onMouseEnter={() => setFocus(c.id)}>
                    <span>{c.name}</span>
                    {s !== 'missions' && s !== 'q' && <select aria-label={`Section for ${c.name}`} title="Move to another part of the deck" value={s} onChange={(e) => shift(s, e.target.value, c.id)}><option value="seed">Seed</option><option value="draw">Draw</option><option value="tent">Tent</option></select>}
                    <button aria-label={`Remove one ${c.name}`} onClick={() => put(s, c.id, -1)}>−</button><b>{k}</b><button aria-label={`Add one ${c.name}`} onClick={() => put(s, c.id, 1)}>+</button>
                  </div>
                </div>
              ))}
            </section>
          );
        })}
        <p className="hint"><Link to="/decks">Back to decks</Link></p>
      </aside>
    </div>
  );
}
