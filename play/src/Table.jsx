import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PHASES, PHASE_NAMES } from '../shared/engine.js';
import { isGear, judge, judgeBattle, rangeLeft, spanBetween, spots, unseedable, wormholes } from '../shared/rules.js';
import { spec } from '../shared/cards/index.js';
import { targets } from '../shared/guide.js';
import { isPile, placeOf, zone } from '../shared/zones.js';
import { Board, Hand, Strip } from './Board.jsx';
import Side from './Side.jsx';
import { CardImage, GameContext } from './Card.jsx';
import { AttemptWindow, BattleWindow, GuideWindow, PileWindow, StageWindow, StatusWindow } from './Windows.jsx';
import { Flip } from './Flip.jsx';
import { Peek, usePeek } from './Peek.jsx';
import { acting } from './turn.js';
import { cardMenu, pileMenu } from './menus.js';
import { gameLink, go } from './api.jsx';
import { useGame } from './useGame.js';

const still = { current: null };
// Seeding a card where it doesn't belong is a fair bluff; breaking the order of play isn't.
const bluff = (n) => !n.hard && String(n.may.to).startsWith('seeds:');

export default function Table({ code, seat, catalog, onRefused }) {
  const [pointed, setPointed] = useState(null);
  const { game, online, notice, clearNotice, send, act } = useGame(code, seat, {
    onRefused, onPoint: (m) => setPointed({ ...m, at: Date.now() }),
  });
  const v = game?.view;
  const [sel, setSel] = useState(() => new Set());
  const [hover, setHover] = useState(null);
  const [open, setOpen] = useState(null);    // what the side panel shows: a group's zone, or "loc:<mission>"
  const [aim, setAim] = useState(null);      // { ids, label, then } waiting for a place to be clicked
  const [drag, setDrag] = useState(null);    // { ids }
  const [menu, setMenu] = useState(null);
  const [pile, setPile] = useState(null);    // the pile window's zone
  const [marking, setMarking] = useState(null); // cards being given a status
  const [zoom, setZoom] = useState(1);
  const [big, setBig] = useState(null);
  const root = useRef(null), ghost = useRef(null);

  const me = v?.me ?? 0;
  const def = useCallback((id) => catalog.get(v?.cards[id]?.c), [catalog, v]);

  // The browser tab says so too, for when you're looking at something else.
  const yours = Boolean(v) && !v.solo && acting(v) === me;
  useEffect(() => { document.title = yours ? '● Your turn · Star Trek CCG' : `Game ${code} · Star Trek CCG`; }, [yours, code]);

  // Forget cards that went away.
  useEffect(() => {
    if (!v) return;
    setSel((s) => { const n = new Set([...s].filter((id) => v.cards[id])); return n.size === s.size ? s : n; });
    setOpen((o) => (o && (o.startsWith('loc:') ? !v.cards[o.slice(4)] : o.startsWith('on:') && !v.cards[o.slice(3)]) ? null : o));
    setHover((h) => (h && !v.cards[h] ? null : h));
    if (v.look) setPile(v.look.z);
  }, [v]);
  const looking = Boolean(v?.look);
  useEffect(() => { if (!looking) setPile((p) => (p && /^(deck|qdeck)/.test(p) ? null : p)); }, [looking]);
  useEffect(() => { if (!notice) return undefined; const t = setTimeout(clearNotice, notice.may ? 15000 : 7000); return () => clearTimeout(t); }, [notice, clearNotice]);
  useEffect(() => { if (!pointed) return undefined; const t = setTimeout(() => setPointed(null), 2600); return () => clearTimeout(t); }, [pointed]);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (!e.target.closest?.('.menu')) setMenu(null); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [menu]);

  const peek = usePeek(root, Boolean(v) && v.phase !== 'lobby');
  const peekZone = useMemo(() => peek && v?.cards[peek.id]?.z, [peek]); // eslint-disable-line -- if the card then moves away, its picture goes too

  const aims = useRef({}); // what the interrupt being dragged can be played on
  // ---- Where a card goes when it's dropped on something ----
  const dropOn = useCallback((ids, drop) => {
    if (!v || !ids.length) return null;
    const first = def(ids[0]), type = first?.type || '';
    // A seeded card dragged back to the cards you seed from.
    const pileAt = drop.startsWith('z:') ? drop.slice(2) : v.cards[drop.slice(5)]?.z;
    if (v.phase !== 'play' && ids.length === 1 && !isPile(v.cards[ids[0]].z) && pileAt && isPile(pileAt) && zone(pileAt).seat === me) return { t: 'unseed', id: ids[0] };
    // Interrupts are played in the middle of the table. Dropping one on something it can be
    // played on does that, with the choice already made.
    if (v.phase === 'play' && ids.length === 1 && ['Interrupt', 'Doorway'].includes(type) && isPile(v.cards[ids[0]].z) && spec(first)) {
      const p = drop.startsWith('z:') ? zone(drop.slice(2)) : null, id = drop.startsWith('loc:') ? drop.slice(4) : drop.startsWith('card:') ? drop.slice(5) : p && ['sp', 'pl', 'at'].includes(p.kind) ? p.loc : p?.kind === 'on' ? p.id : null;
      if (id && v.cards[id] && !isPile(v.cards[id].z)) {
        if (v.cards[id].z === 'stage') return { t: 'move', ids, to: 'stage' };
        if (aims.current.v !== v || aims.current.id !== ids[0]) aims.current = { v, id: ids[0], list: targets(v, catalog, me, ids[0]) };
        if (aims.current.list?.includes(id)) return { t: 'move', ids, to: 'stage', at: id };
        if (type === 'Interrupt') return { t: 'move', ids, to: v.cards[id].z === 'line' ? `at:${id}` : `on:${id}` };
      }
    }
    if (drop.startsWith('z:')) {
      let to = drop.slice(2);
      const z = zone(to);
      if (to.startsWith('line')) return type === 'Mission' ? { t: 'move', ids, to: 'line', index: Number(to.split('@')[1]) } : null;
      if (isPile(to) && z.seat !== me && ids.some((id) => v.cards[id].o === me)) to = `${z.kind}:${me}`; // cards go to their owner's piles
      return { t: 'move', ids, to };
    }
    if (drop.startsWith('loc:')) { // anywhere else at a location, or its mission card
      const loc = drop.slice(4), m = def(loc);
      const planet = m.marks.some((x) => x.includes('Planet'));
      if (type === 'Mission') return v.phase === 'mission' ? { t: 'move', ids, to: 'line', index: -1 } : { t: 'move', ids, to: `at:${loc}` };
      if (v.phase !== 'play' && (!first || ['Dilemma', 'Artifact'].includes(type) || (v.phase === 'dilemma' && zone(v.cards[ids[0]].z).kind === 'seed'))) return { t: 'move', ids, to: `seeds:${loc}` };
      // People can't float in space, but the game says so better than we could here.
      if (type === 'Personnel' || (first && isGear(first) && (planet || !/may be left at any/i.test(first.text || '')))) return { t: 'move', ids, to: `${planet ? 'pl' : 'sp'}:${loc}:${me}` };
      if (type === 'Facility' && !/outpost/i.test(first.name) && planet) return { t: 'move', ids, to: `pl:${loc}:${me}` };
      if (type === 'Ship' || type === 'Facility') return { t: 'move', ids, to: `sp:${loc}:${me}` };
      return { t: 'move', ids, to: `at:${loc}` };
    }
    const id = drop.slice(5), host = def(id), at = v.cards[id];
    if (!at || ids.includes(id)) return null;
    if (at.z === 'line') return dropOn(ids, `loc:${id}`);
    if (isPile(at.z)) { // onto a card in the hand: put it in that place
      const list = v.zones[at.z];
      return { t: 'move', ids, to: at.z, index: list.filter((k) => !ids.includes(k)).indexOf(id) + (list.indexOf(ids[0]) < list.indexOf(id) && list.includes(ids[0]) ? 1 : 0) };
    }
    if (['Ship', 'Facility', 'Site'].includes(host?.type)) return { t: 'move', ids, to: `on:${id}` };
    if (['Event', 'Interrupt', 'Dilemma', 'Artifact', 'Objective', 'Incident', 'Q card'].includes(type) && host) return { t: 'move', ids, to: `on:${id}` };
    return { t: 'move', ids, to: at.z };
  }, [v, def, me, catalog]);

  const drop = useCallback((ids, target) => {
    const action = dropOn(ids, target);
    if (!action) return;
    // Putting a card back where it was isn't a move.
    if (action.index === undefined && ids.every((id) => v.cards[id].z === action.to)) return;
    if (!act(action)) return;
    setSel(new Set());
    if (ids.length === 1 && /^(sp|pl|on|at)/.test(action.to) && ['Ship', 'Facility'].includes(def(ids[0])?.type)) setOpen(`on:${ids[0]}`); // the side panel follows a ship
  }, [dropOn, act, v, def]);

  // What the rules say to dropping these cards there, before anyone lets go.
  const verdict = useCallback((ids, target, then) => {
    if (then) { // choosing something to fire on
      if (!target.startsWith('card:') || !v.cards[target.slice(5)] || isPile(v.cards[target.slice(5)].z) || !['Ship', 'Facility', 'Dilemma'].includes(def(target.slice(5))?.type)) return null;
      return judgeBattle(v, me, { kind: 'ship', ids, target: target.slice(5) }, catalog);
    }
    const a = dropOn(ids, target);
    if (a?.t === 'unseed') { const { why } = unseedable(v, me, a.id, catalog); return { never: why ? [why] : [], rule: [] }; }
    return a && !ids.every((id) => v.cards[id]?.z === a.to) ? judge(v, me, ids, a.to, catalog, { index: a.index }) : null;
  }, [dropOn, v, def, me, catalog]);

  const startAim = useCallback((ids, label, then) => { setAim({ ids, label, then }); setMenu(null); }, []);

  // The obvious thing to do with a card in hand.
  const play = useCallback((id) => {
    const c = def(id);
    if (!c) return;
    setAim(null);
    if (v.phase === 'mission') { act({ t: 'move', ids: [id], to: 'line', index: -1 }); return; }
    if (v.phase === 'doorway') { act({ t: 'move', ids: [id], to: `table:${me}` }); return; }
    if (v.phase !== 'play') { startAim([id], `Choose where to seed ${c.name}`); return; }
    if (['Interrupt', 'Doorway', 'Q card'].includes(c.type)) { act({ t: 'move', ids: [id], to: 'stage' }); return; }
    if (['Personnel', 'Ship', 'Equipment'].includes(c.type)) {
      const homes = Object.keys(v.cards).filter((k) => v.cards[k].o === me && def(k)?.type === 'Facility' && !isPile(v.cards[k].z));
      const fit = homes.filter((k) => { const f = def(k); return c.type === 'Equipment' || f.aff[0] === 'Neutral' || c.aff.includes('Non-Aligned') || c.aff.some((a) => f.aff.includes(a)); });
      if (fit.length === 1) { act({ t: 'move', ids: [id], to: `on:${fit[0]}` }); return; }
      startAim([id], `Choose where ${c.name} reports`);
      return;
    }
    const s = spec(c);
    if (s && !s.on && c.type === 'Event') { act({ t: 'move', ids: [id], to: spots(c) ? `table:${me}` : 'stage' }); return; }
    if (s?.play && !s.on && c.type === 'Artifact') { act({ t: 'move', ids: [id], to: 'stage' }); return; }
    if (s?.on) { startAim([id], `Play ${c.name} on ${s.onText}`); return; }
    const where = spots(c);
    if (c.type === 'Event' && (!where || where.table)) { act({ t: 'move', ids: [id], to: where ? `table:${me}` : 'stage' }); return; }
    startAim([id], `Choose where to play ${c.name}`);
  }, [v, def, act, me, startAim]);

  const inspect = useCallback((id) => {
    const c = v.cards[id], d = def(id);
    if (!c) return;
    if (c.z === 'line') setOpen(`loc:${id}`);
    else if (['Ship', 'Facility', 'Site'].includes(d?.type)) setOpen(`on:${id}`);
    else if (/^(pl|sp|on)/.test(c.z)) setOpen(c.z);
  }, [v, def]);

  // ---- Clicking and dragging ----
  const live = useRef({});
  live.current = { v, sel, aim, drop, inspect, def, play, verdict };
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    let press = null, over = null, scroll = 0;
    const cardAt = (t) => t.closest?.('[data-id]');
    const exactly = (x, y, ids) => {
      for (const t of document.elementsFromPoint(x, y)) {
        if (!el.contains(t)) continue;
        const d = t.closest('[data-drop]');
        if (!d) continue;
        if (ids.some((id) => d.dataset.drop === `card:${id}`)) continue;
        return d;
      }
      return null;
    };
    // A near miss counts: the closest place within reach.
    const dropAt = (x, y, ids) => {
      for (const r of [0, 10, 24]) for (const [a, b] of r ? [[-r, 0], [r, 0], [0, -r], [0, r]] : [[0, 0]]) { const d = exactly(x + a, y + b, ids); if (d) return d; }
      return null;
    };
    const mark = (d) => { if (over === d) return; over?.classList.remove('over'); over = d; over?.classList.add('over'); if (ghost.current) { const r = d && press ? live.current.verdict(press.ids, d.dataset.drop) : null; ghost.current.dataset.why = r ? [...r.never, ...(r.hard || []), ...r.rule][0] || '' : ''; } };
    const finish = () => {
      clearTimeout(press?.held);
      mark(null); cancelAnimationFrame(scroll); scroll = 0;
      if (press?.going) { setDrag(null); }
      press = null;
      document.body.classList.remove('dragging');
    };
    const menuFor = (id, x, y) => { setSel((s) => (s.has(id) ? s : new Set([id]))); setMenu({ x, y, id }); };
    const down = (e) => {
      if (e.button !== 0 || e.target.closest('button, input, select, a, .menu')) return;
      const { aim: aiming, sel: picked, v: now } = live.current;
      if (aiming) return;
      const card = cardAt(e.target);
      if (!card) { if (e.target.closest('.board, .hand, .strip')) setSel(new Set()); return; }
      const id = card.dataset.id, c = now.cards[id];
      if (!c) return;
      const ids = picked.has(id) ? [...picked].filter((k) => now.cards[k]) : [id];
      press = { id, ids, x: e.clientX, y: e.clientY, pointer: e.pointerId, extra: e.shiftKey || e.metaKey || e.ctrlKey, fixed: c.z === 'line' && now.phase !== 'mission' && !e.altKey };
      // Holding a finger on a card does what a right-click does.
      if (e.pointerType === 'touch') press.held = setTimeout(() => { finish(); menuFor(id, e.clientX, e.clientY); }, 550);
    };
    const move = (e) => {
      if (!press || e.pointerId !== press.pointer) return;
      if (!press.going) {
        if (press.fixed || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 7) return;
        press.going = true;
        clearTimeout(press.held);
        document.body.classList.add('dragging');
        setDrag({ ids: press.ids });
        setMenu(null);
      }
      press.px = e.clientX; press.py = e.clientY;
      still.current = { x: e.clientX, y: e.clientY };
      if (ghost.current) ghost.current.style.translate = `${e.clientX}px ${e.clientY}px`;
      mark(dropAt(e.clientX, e.clientY, press.ids));
      // Near the edge of the spaceline, it scrolls.
      if (!scroll) {
        const tick = () => {
          const b = el.querySelector('.board');
          if (press?.going && b) {
            const r = b.getBoundingClientRect(), y = press.py > r.top && press.py < r.bottom;
            if (y && press.px > r.left && press.px < r.left + 50) b.scrollLeft -= 12;
            else if (y && press.px > r.right - 50 && press.px < r.right) b.scrollLeft += 12;
            scroll = requestAnimationFrame(tick);
          }
        };
        scroll = requestAnimationFrame(tick);
      }
    };
    const up = (e) => {
      if (!press || e.pointerId !== press.pointer) return;
      const p = press, target = p.going ? dropAt(e.clientX, e.clientY, p.ids) : null;
      finish();
      if (p.going) { if (target) live.current.drop(p.ids, target.dataset.drop); return; }
      setSel((s) => { const n = p.extra ? new Set(s) : new Set(); if (p.extra && s.has(p.id)) n.delete(p.id); else n.add(p.id); return n; });
      if (!p.extra) live.current.inspect(p.id);
    };
    // Choosing a place for a card: the next click is the place.
    const click = (e) => {
      const { aim: aiming } = live.current;
      if (!aiming || e.target.closest('button, input, .menu')) return;
      const d = dropAt(e.clientX, e.clientY, aiming.ids);
      if (!d) return;
      setAim(null);
      if (aiming.then) aiming.then(d.dataset.drop); else live.current.drop(aiming.ids, d.dataset.drop);
    };
    const double = (e) => {
      const card = cardAt(e.target), c = card && live.current.v.cards[card.dataset.id];
      if (!c || e.target.closest('button')) return;
      if (/^(hand|seed|mis)/.test(c.z) && c.o === live.current.v.me) live.current.play(card.dataset.id); else if (c.c) setBig(card.dataset.id);
    };
    const context = (e) => {
      const card = cardAt(e.target), stack = e.target.closest?.('[data-pile]');
      if (!card && !stack) return;
      e.preventDefault();
      finish();
      if (card) menuFor(card.dataset.id, e.clientX, e.clientY); else setMenu({ x: e.clientX, y: e.clientY, pile: stack.dataset.pile });
    };
    const enter = (e) => { const card = cardAt(e.target); if (card && !press?.going) setHover(card.dataset.id); };
    const key = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') { setAim(null); setMenu(null); setSel(new Set()); setBig(null); finish(); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); send({ t: 'undo' }); }
    };
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', finish);
    el.addEventListener('click', click); el.addEventListener('dblclick', double); el.addEventListener('contextmenu', context); el.addEventListener('pointerover', enter); window.addEventListener('keydown', key);
    return () => {
      finish();
      el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', finish);
      el.removeEventListener('click', click); el.removeEventListener('dblclick', double); el.removeEventListener('contextmenu', context); el.removeEventListener('pointerover', enter); window.removeEventListener('keydown', key);
    };
  }, [Boolean(v) && v.phase !== 'lobby', send]); // eslint-disable-line
  useLayoutEffect(() => { if (drag && ghost.current && still.current) ghost.current.style.translate = `${still.current.x}px ${still.current.y}px`; }, [drag]);

  // While cards are being moved, every place shows whether they can go there.
  useEffect(() => {
    const ids = drag?.ids || aim?.ids, el = root.current;
    if (!ids || !el) return undefined;
    const marked = [...el.querySelectorAll('[data-drop]')];
    for (const d of marked) { const r = verdict(ids, d.dataset.drop, drag ? undefined : aim?.then); if (r) d.dataset.can = r.never.length ? 'no' : r.hard?.length || r.rule.length ? 'ask' : 'yes'; }
    return () => { for (const d of marked) delete d.dataset.can; };
  }, [drag, aim, verdict]);

  // What a ship being dragged would spend to get to each location.
  const trips = useMemo(() => {
    const ids = drag?.ids || aim?.ids;
    if (!v || ids?.length !== 1 || def(ids[0])?.type !== 'Ship' || isPile(v.cards[ids[0]].z)) return null;
    const from = placeOf(v, v.cards[ids[0]].z), left = rangeLeft(v, catalog, ids[0]), free = wormholes(v, catalog);
    return from && Object.fromEntries(v.zones.line.map((loc) => { const span = spanBetween(v, catalog, from, loc, me); return [loc, { span: free ? 0 : span, ok: free || span <= left }]; }));
  }, [drag, aim, v, def, catalog, me]);

  const context = useMemo(() => v && ({
    v, me, them: 1 - me, catalog, def, act, send, sel, setSel, open, setOpen, setPile, setMenu, setHover, setBig, startAim, aim, drop, play, trips, pointed, setMarking, here: game.here,
    seats: v.seats.map((s, i) => s?.name || (i === me ? 'You' : 'Opponent')),
  }), [v, me, catalog, def, act, send, sel, open, startAim, aim, drop, play, trips, pointed, game]);

  if (!game) return <div className="page loading">{online ? 'Loading the game…' : 'Connecting to the game…'}</div>;
  if (v.phase === 'lobby') return <Lobby code={code} seat={seat} v={v} preset={game.preset} invite={game.invite} />;

  const mover = acting(v);
  const items = menu && (menu.id ? v.cards[menu.id] && cardMenu(context, sel.has(menu.id) ? [...sel] : [menu.id], menu.id) : pileMenu(context, menu.pile, menu.links));
  return (
    <GameContext.Provider value={context}>
      <Flip n={v.n} view={v} root={root}>
        <div ref={root} className={`table ${mover === me ? 'my-turn' : ''} ${drag ? 'is-dragging' : ''} ${aim ? 'is-aiming' : ''}`}>
          <TopBar code={code} seat={seat} game={game} online={online} zoom={zoom} setZoom={setZoom} />
          <Strip seat={1 - me} />
          <Board zoom={zoom} />
          <Strip seat={me} />
          <Hand />
          <Side hover={hover} />
          {peek && peekZone && v.cards[peek.id]?.z === peekZone && !drag && !aim && !menu && !big && <Peek card={def(peek.id)} at={peek.at} />}
          {(mover === me || (v.solo && mover !== null)) && <p key={mover} className={`flash ${mover === me ? 'mine' : 'theirs'}`} aria-hidden="true">{turnWords(v, context.seats)}</p>}
          {(v.attempt) && <AttemptWindow />}
          {v.guide && v.guide.id !== v.attempt?.cur && <GuideWindow />}
          {marking && <StatusWindow ids={marking} onClose={() => setMarking(null)} />}
          {v.battle && <BattleWindow />}
          <StageWindow />
          {pile && <PileWindow z={pile} onClose={() => { if (v.look) act({ t: 'unlook' }); setPile(null); }} />}
          {aim && <div className="banner aim">{aim.label}<button onClick={() => setAim(null)}>Cancel</button></div>}
          {v.hold !== null && <div className="banner hold">{v.hold === me ? 'You asked for a moment to respond' : `${context.seats[v.hold]} wants to respond. Wait a moment.`}{(v.hold === me || v.solo) && <button onClick={() => act({ t: 'hold' })}>Go ahead</button>}</div>}
          {notice && <div className="banner no" role="alert"><span>{notice.text}{notice.may && bluff(notice) && ' You can bluff: only you will know.'}</span>{notice.may && <button onClick={() => { clearNotice(); act({ ...notice.may, force: true }); }}>Do it anyway</button>}<button aria-label="Dismiss" onClick={clearNotice}>✕</button></div>}
          {items && <Menu {...menu} items={items} onClose={() => setMenu(null)} />}
          {drag && <div className="ghost" ref={ghost}>{drag.ids.slice(0, 5).map((id, i) => <div key={id} style={{ '--i': i }}><CardImage card={def(id)} /></div>)}{drag.ids.length > 1 && <b>{drag.ids.length}</b>}</div>}
          {big && def(big) && <div className="big" onClick={() => setBig(null)}><CardImage card={def(big)} /></div>}
          {v.phase === 'over' && <GameOver v={v} names={context.seats} />}
        </div>
      </Flip>
    </GameContext.Provider>
  );
}

function Menu({ x, y, items, onClose }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const r = box.current.getBoundingClientRect();
    box.current.style.left = `${Math.max(6, Math.min(x, window.innerWidth - r.width - 6))}px`;
    box.current.style.top = `${Math.max(6, Math.min(y, window.innerHeight - r.height - 6))}px`;
    box.current.querySelector('button')?.focus({ preventScroll: true });
  }, [x, y, items.length]);
  return (
    <div className="menu" role="menu" ref={box}>
      {items.map((it, i) => (it === '-' ? <hr key={i} /> : it.title ? <h4 key={i}>{it.title}</h4>
        : <button key={i} role="menuitem" onClick={() => { onClose(); it.run(); }}>{it.label}</button>))}
    </div>
  );
}

const turnWords = (v, names) => { const who = acting(v); return who === null ? 'Game over' : v.guide?.q ? (who === v.me && !v.solo ? 'Your choice' : `${names[who]} chooses`) : v.phase === 'play' && who !== v.turn && !v.guide ? (who === v.me && !v.solo ? 'Fire back?' : `${names[who]}: fire back?`) : who === v.me && !v.solo ? 'Your turn' : `${names[who]}’s turn`; };

// ---- The bar along the top: where the game is, and what to do next ----
function guide(v, names) {
  const me = v.me, mine = v.turn === me || (v.fast && v.phase !== 'mission'), them = names[1 - me];
  const seeding = { label: v.fast ? 'I’m done seeding' : 'Pass', action: { t: 'pass' } };
  if (PHASES.includes(v.phase) && v.phase !== 'play' && v.phase !== 'mission' && v.fast && v.passed[me]) return { text: `Waiting for ${them} to finish seeding.`, go: { label: 'Seed more', action: { t: 'unpass' } } };
  if (v.phase !== 'play' && v.phase !== 'over' && !mine) return { text: `${them} is seeding.` };
  switch (v.phase) {
    case 'doorway': return { text: 'Seed doorways onto your side of the table, then ' + (v.fast ? 'say you’re done.' : 'pass.'), go: seeding };
    case 'mission': return { text: 'Place your next mission at either end of the spaceline.' };
    case 'dilemma': return { text: 'Hide a dilemma or artifact under any mission' + (v.fast ? '. Say when you’re done.' : ', or pass.'), go: seeding };
    case 'facility': return { text: 'Place your outpost at a mission with your affiliation’s icon.', go: seeding };
    case 'over': return { text: 'The game is over.' };
    default:
  }
  if (v.guide) { const who = acting(v), you = who === me && !v.solo; return { text: v.guide.q ? `${you ? 'You have' : `${names[who]} has`} something to choose.` : `${you ? 'Check what the card does, then go ahead.' : `${names[who]} is working through a card.`}` }; }
  if (v.battle?.kind === 'ship' && v.battle.back === undefined) return { text: `${acting(v) === me && !v.solo ? 'You decide' : `${names[acting(v)]} decides`} whether to return fire.` };
  if (!mine) return { text: v.attempt ? `${them} is attempting a mission.` : `${them} is ${v.step === 'play' ? 'playing a card' : 'giving orders'}.` };
  if (v.attempt) return { text: 'Face each card under the mission, then solve it.' };
  if (v.zones.stage?.length) return { text: 'Do what the card in the middle says, then discard it.' };
  if (v.step === 'play') return { text: v.plays ? 'You’ve played your card. Give orders, or end your turn.' : 'Play one card, then give orders.', go: { label: 'Draw and end turn', action: { t: 'endTurn' } } };
  return { text: 'Give orders: beam, fly and attempt missions.', go: { label: 'Draw and end turn', action: { t: 'endTurn' } } };
}

function TopBar({ code, seat, game, online, zoom, setZoom }) {
  const { view: v, canUndo } = game;
  return <GameContext.Consumer>{({ act, send, me, seats, setMenu }) => {
    const g = guide(v, seats), mine = acting(v) === me;
    return (
      <header className="top">
        <button className="leave" onClick={() => go('/')} title="Back to games. This one is saved.">Games</button>
        <ol className="phases">
          {PHASES.map((p) => <li key={p} className={p === v.phase ? 'now' : PHASES.indexOf(p) < PHASES.indexOf(v.phase) ? 'done' : ''} aria-current={p === v.phase ? 'step' : undefined}>{p === 'play' && v.round ? `Turn ${v.round}` : PHASE_NAMES[p]}</li>)}
        </ol>
        <b className={`whose ${v.phase === 'over' ? '' : mine ? 'mine' : 'theirs'}`}>{turnWords(v, seats)}</b>
        <p className={`guide ${mine ? 'mine' : 'theirs'}`} aria-live="polite">{g.text}</p>
        {!online && <span className="flag bad">Reconnecting…</span>}
        {game.unsaved && <span className="flag bad">Not saving. Retrying…</span>}
        {g.go && <button className="go" onClick={() => act(g.go.action)}>{g.go.label}</button>}
        {v.phase !== 'over' && !v.solo && v.hold === null && <button onClick={() => act({ t: 'hold' })} title="Asks your opponent to pause so you can respond">Wait</button>}
        <button disabled={!canUndo} onClick={() => send({ t: 'undo' })} title="Take back the last move (Ctrl or ⌘ Z)">Undo</button>
        {v.solo && <button className={v.turn !== me && !g.go ? 'go' : ''} onClick={() => send({ t: 'as', seat: 1 - me })}>{v.turn !== me && !g.go ? `${seats[1 - me]}’s turn: switch` : `Switch to ${seats[1 - me]}`}</button>}
        <span className="zoom"><button aria-label="Smaller cards" disabled={zoom <= 0.7} onClick={() => setZoom((z) => Math.max(0.7, z - 0.15))}>−</button><button aria-label="Bigger cards" disabled={zoom >= 2} onClick={() => setZoom((z) => Math.min(2, z + 0.15))}>+</button></span>
        <button aria-label="More" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.right - 220, y: r.bottom + 4, pile: 'more', code, links: { mine: gameLink(code, seat.key), theirs: game.invite && gameLink(code, game.invite) } }); }}>More</button>
      </header>
    );
  }}</GameContext.Consumer>;
}

function Lobby({ code, seat, v, preset, invite }) {
  return (
    <div className="page narrow">
      <div className="box lobby">
        <h2>Waiting for your opponent</h2>
        <p>Each of you has a link that keeps working for the whole game, on any device. Anyone who opens a link plays as that player, so only share the second one.</p>
        <CopyLink label="Your link. Bookmark it" link={gameLink(code, seat.key)} />
        {invite && <CopyLink label="Your opponent’s link. Send it to them" link={gameLink(code, invite)} go />}
        <p className="hint">The game starts when they sit down. You’re playing {v.seats[v.me]?.deckName}{preset ? `, and they’ll play ${preset}` : ''}.</p>
        <button onClick={() => go('/')}>Back to games</button>
      </div>
    </div>
  );
}

function CopyLink({ label, link, go: main }) {
  const [copied, setCopied] = useState(false);
  return <label>{label}<span className="code"><input readOnly value={link} onFocus={(e) => e.target.select()} /><button type="button" className={main ? 'go' : ''} onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button></span></label>;
}

function GameOver({ v, names }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className="finale"><div className="box">
      <h2>{v.winner === null ? 'It’s a draw' : `${names[v.winner]} wins`}</h2>
      <p className="final">{names[0]} {v.score[0] + (v.extra?.[0] || 0)} · {names[1]} {v.score[1] + (v.extra?.[1] || 0)}</p>
      <div className="does"><button className="go" onClick={() => go('/')}>Back to games</button><button onClick={() => setHidden(true)}>Look at the table</button></div>
    </div></div>
  );
}
