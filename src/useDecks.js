import { useEffect, useMemo, useState } from 'react';
import { cleanDeckName, copiesIn, sameName, withDeck } from './decks.js';

const prefsKey = (slug) => `stccg-decks:${slug}`;
function loadPrefs(slug) {
  try {
    const p = JSON.parse(localStorage.getItem(prefsKey(slug))) || {};
    return { active: String(p.active || ''), empty: Array.isArray(p.empty) ? p.empty.filter((n) => typeof n === 'string') : [] };
  } catch { return { active: '', empty: [] }; }
}

// A person's decks. Which cards are in them lives in the sheet; the active
// deck, and decks with no cards yet, in this browser.
export function useDecks({ person, cards, save, canEdit, onLocked, toast }) {
  const [prefs, setPrefs] = useState(() => loadPrefs(person.slug));
  useEffect(() => {
    try { localStorage.setItem(prefsKey(person.slug), JSON.stringify(prefs)); } catch { /* private mode */ }
  }, [person.slug, prefs]);

  const list = useMemo(() => {
    const decks = [];
    const add = (name, copies) => {
      const d = decks.find((x) => sameName(x.name, name));
      if (d) d.count += copies; else decks.push({ name, count: copies });
    };
    for (const c of cards) for (const d of c.decks) add(d.name, d.copies);
    for (const name of prefs.empty) add(name, 0);
    if (!decks.length) add('Deck 1', 0);
    return decks.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [cards, prefs.empty]);
  const active = list.find((d) => sameName(d.name, prefs.active))?.name || list[0].name;
  const without = (names, name) => names.filter((n) => !sameName(n, name));

  const setCopies = (card, deck, copies) => {
    if (!canEdit) { onLocked(); return; }
    save(card, 'decks', withDeck(card.decks, deck, copies));
  };
  const badName = () => { toast('Deck names need a letter.', 'info'); return false; };

  return {
    list, active, setCopies,
    setActive: (name) => setPrefs((p) => ({ ...p, active: name })),
    toggle: (card, deck) => setCopies(card, deck, copiesIn(card, deck) ? 0 : 1),
    createDeck: (raw) => {
      const name = cleanDeckName(raw);
      if (!name) return badName();
      const existing = list.find((d) => sameName(d.name, name));
      setPrefs((p) => ({ active: existing?.name || name, empty: existing ? p.empty : [...p.empty, name] }));
      return true;
    },
    renameDeck: (from, raw) => {
      const to = cleanDeckName(raw);
      if (!to) return badName();
      if (list.some((d) => sameName(d.name, to) && !sameName(d.name, from))) { toast(`There's already a deck called ${to}.`, 'info'); return false; }
      const members = cards.filter((c) => copiesIn(c, from));
      if (members.length && !canEdit) { onLocked(); return false; }
      for (const c of members) save(c, 'decks', c.decks.map((d) => (sameName(d.name, from) ? { ...d, name: to } : d)));
      setPrefs((p) => ({ active: to, empty: [...without(without(p.empty, from), to), to] }));
      return true;
    },
    deleteDeck: (name) => {
      const members = cards.filter((c) => copiesIn(c, name));
      if (members.length && !canEdit) { onLocked(); return false; }
      for (const c of members) save(c, 'decks', withDeck(c.decks, name, 0));
      setPrefs((p) => ({ active: '', empty: without(p.empty, name) }));
      return true;
    },
  };
}
