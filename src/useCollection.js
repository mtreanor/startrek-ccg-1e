import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCards } from './cards.js';
import { formatDecks } from './decks.js';
import { fixCounts, loadSheet, saveCell } from './sheet.js';

const MAX_SAVES = 4; // at once, so renaming a big deck doesn't flood the script

// The official cards joined to a person's sheet, and saving to it.
//   status  loading | ready | refreshing | error (no cards) | offline (cards, but no sheet)
export function useCollection({ url, token, onTokenRejected, toast }) {
  const [state, setState] = useState({ status: 'loading', cards: [], error: '', unknown: 0 });
  const [pending, setPending] = useState(() => new Set());
  const sheet = useRef(null);
  const live = useRef({});
  live.current = { url, token };

  const saved = useRef(new Map()); // cell -> value the sheet has
  const wanted = useRef(new Map()); // cell -> value shown on the page
  const queues = useRef(new Map());

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, status: s.cards.length ? 'refreshing' : 'loading', error: '' }));
    await Promise.allSettled(queues.current.values()); // let saves land first
    let cards;
    try { cards = await loadCards(); } catch (err) {
      setState({ status: 'error', cards: [], error: err.message, unknown: 0 });
      return;
    }
    const empty = (c) => ({ ...c, row: null, copies: 0, decks: [], notes: '' });
    if (!url) { sheet.current = null; setState({ status: 'offline', cards: cards.map(empty), error: '', unknown: 0 }); return; }
    try {
      const loaded = await loadSheet(url);
      sheet.current = loaded;
      saved.current.clear();
      wanted.current.clear();
      const joined = cards.map((c) => ({ ...empty(c), ...loaded.byId.get(c.id) }));
      const known = joined.filter((c) => c.row).length;
      setState({ status: 'ready', cards: joined, error: '', unknown: loaded.byId.size - known });
    } catch (err) {
      setState((s) => ({ status: 'offline', cards: s.cards.length ? s.cards : cards.map(empty), error: err.message, unknown: 0 }));
    }
  }, [url]);
  useEffect(() => { reload(); }, [reload]);

  const show = (id, field, value) => setState((s) => ({ ...s, cards: s.cards.map((c) => (c.id === id ? { ...c, [field]: value, ...(field === 'copies' && { kept: 0 }) } : c)) }));
  const same = (field, a, b) => (field === 'decks' ? formatDecks(a) === formatDecks(b) : a === b);

  const running = useRef(0);
  const waiting = useRef([]);
  const slot = () => (running.current < MAX_SAVES ? (running.current++, Promise.resolve()) : new Promise((r) => waiting.current.push(r)));
  const release = () => { const next = waiting.current.shift(); if (next) next(); else running.current--; };

  // Shows the change at once. A cell's saves run in order and send its newest
  // value; a failed save goes back to the last value the sheet took.
  const save = useCallback((card, field, value) => {
    if (!card.row) { toast(`${card.name} (${card.set}) isn't in the spreadsheet. Add its row from data/sheet-import.csv.`); return; }
    const cell = `${card.id}:${field}`;
    if (!saved.current.has(cell)) saved.current.set(cell, card[field]);
    wanted.current.set(cell, value);
    show(card.id, field, value);
    setPending((p) => new Set(p).add(cell));
    const run = (queues.current.get(cell) || Promise.resolve()).then(async () => {
      const next = wanted.current.get(cell);
      if (same(field, next, saved.current.get(cell))) return;
      await slot();
      try {
        await saveCell({ ...live.current, sheet: sheet.current, card, field, value: next });
        saved.current.set(cell, next);
      } finally { release(); }
    }).catch((err) => {
      const back = saved.current.get(cell);
      wanted.current.set(cell, back);
      show(card.id, field, back);
      if (/invalid token/i.test(err.message)) onTokenRejected();
      else toast(`Couldn't save ${card.name}: ${err.message}`);
    }).finally(() => {
      if (queues.current.get(cell) !== run) return;
      queues.current.delete(cell);
      setPending((p) => { const next = new Set(p); next.delete(cell); return next; });
    });
    queues.current.set(cell, run);
  }, [onTokenRejected, toast]);

  // Boxes checked in the sheet normally get their count there. Any that didn't
  // are fixed here, once editing is unlocked; the page already shows them as 1.
  useEffect(() => {
    if (state.status !== 'ready' || !token || !sheet.current?.uncounted) return;
    sheet.current.uncounted = 0;
    fixCounts({ url, token }).catch((err) => {
      if (/invalid token/i.test(err.message)) onTokenRejected();
      else toast(`Couldn't fill in missing counts in the spreadsheet: ${err.message}`, 'info');
    });
  }, [state.status, token, url, onTokenRejected, toast]);

  // Closing the page mid-save would lose the change.
  useEffect(() => {
    if (!pending.size) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending.size]);

  return { ...state, pending, reload, save };
}
