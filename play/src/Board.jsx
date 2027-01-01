import { useEffect, useRef, useState } from 'react';
import { spanOf } from '../shared/rules.js';
import { acting } from './turn.js';
import { Card, CardImage, Host, useTable } from './Card.jsx';

function Zone({ z, label, className = '' }) {
  const { v, def } = useTable();
  const ids = v.zones[z] || [];
  return <div className={`zone ${ids.length ? '' : 'empty'} ${className}`} data-drop={`z:${z}`} data-label={label}>{ids.map((id) => (/^(sp|pl)/.test(z) && ['Ship', 'Facility', 'Site'].includes(def(id)?.type) ? <Host key={id} id={id} /> : <Card key={id} id={id} />))}</div>;
}

export function Board({ zoom }) {
  const { v, me, def } = useTable();
  const box = useRef(null);
  const [{ width: wide, height }, setSize] = useState({ width: 1000, height: 500 });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // Docked ships make a location wider.
  const moored = (z) => (v.zones[z] || []).reduce((n, id) => n + (v.zones[`on:${id}`] || []).filter((k) => def(k)?.type === 'Ship').length, 0);
  const docks = v.zones.line.reduce((n, loc) => n + 0.85 * Math.max(...[0, 1].map((s) => moored(`sp:${loc}:${s}`))), 0);
  // Five cards deep: orbit and surface on each side of the mission.
  // Shrunk a little if that lets the whole spaceline show at once.
  const deep = Math.max(46, Math.min(110, (height - 84) / 5 / 1.398)), fit = (wide - 110) / Math.max(1, v.zones.line.length + docks) - 22;
  const width = Math.max(Math.min(deep, 56), Math.min(deep, fit)) * zoom;
  const placing = v.phase === 'mission';
  return (
    <main className="board" ref={box} style={{ '--cw': `${width}px` }}>
      {!v.zones.line.length && <div className="zone first" data-drop="z:line@0" data-label="The first mission goes here" />}
      <div className="line">
        {v.zones.line.map((loc, i) => (
          <div key={loc} className="slot">
            {placing && i === 0 && <div className="gap" data-drop="z:line@0" />}
            <Location loc={loc} me={me} />
            {placing && <div className="gap" data-drop={`z:line@${i + 1}`} />}
          </div>
        ))}
      </div>
    </main>
  );
}

function Location({ loc, me }) {
  const { v, def, trips, catalog, open, setPile, aim } = useTable();
  const m = def(loc), card = v.cards[loc];
  const planet = m.marks.some((x) => x.includes('Planet'));
  const seeds = v.zones[`seeds:${loc}`] || [], here = v.attempt?.loc === loc, trip = trips?.[loc];
  // A space mission has no planet, but a player can insist; then it shows, and “Move to…” offers it.
  const ground = (seat) => planet || v.zones[`pl:${loc}:${seat}`]?.length > 0 || (v.phase === 'play' && aim && !aim.then && aim.ids.every((id) => ['Personnel', 'Equipment', 'Facility'].includes(def(id)?.type)));
  const side = (seat) => [
    <Zone key="sp" z={`sp:${loc}:${seat}`} label={planet ? 'Orbit' : 'Space'} className="sp" />,
    ground(seat) && <Zone key="pl" z={`pl:${loc}:${seat}`} label="Planet" className="pl" />,
  ];
  return (
    <section className={`loc ${here ? 'attempting' : ''} ${open === `loc:${loc}` ? 'open' : ''} ${card.solved !== undefined ? 'solved' : ''}`} aria-label={m.name} data-drop={`loc:${loc}`}>
      <div className="half far">{side(1 - me)}</div>
      <div className={`mission ${card.o === me ? 'mine' : 'theirs'}`}>
        <div className="at">{(v.zones[`at:${loc}`] || []).map((id) => <Card key={id} id={id} />)}</div>
        {seeds.length > 0 && <button className="seeds" title="Cards seeded here" onClick={() => setPile(`seeds:${loc}`)}>{seeds.slice(0, 6).map((id) => <i key={id} className={v.cards[id].o === me ? 'mine' : ''} />)}<b>{seeds.length}</b></button>}
        <Card id={loc} />
        <p className="facts"><span title="Span">Span {spanOf(v, catalog, loc)}</span><span title="Points">{card.solved !== undefined ? 'Solved' : `${m.points || 0} pts`}</span></p>
        {trip && trip.span > 0 && <span className={`trip ${trip.ok ? '' : 'far'}`}>{trip.ok ? `Uses ${trip.span}` : `${trip.span}: too far`}</span>}
      </div>
      <div className="half near">{side(me).reverse()}</div>
    </section>
  );
}

const PILE_NAMES = { deck: 'Deck', discard: 'Discard', bonus: 'Earned', out: 'Out', qdeck: 'Q', tent: 'Tent' };
function Pile({ kind, seat }) {
  const { v, def, setPile, setMenu } = useTable();
  const z = `${kind}:${seat}`, n = v.counts[z] || 0;
  if (!n && !['deck', 'discard'].includes(kind)) return null;
  const secret = ['deck', 'qdeck', 'tent'].includes(kind), top = !secret && v.zones[z]?.[0];
  return (
    <button className={`pile ${kind}`} data-pile={z} data-peek={top || undefined} data-drop={`z:${z}`} title={secret ? `${PILE_NAMES[kind]}: ${n} cards` : `Look at the ${PILE_NAMES[kind].toLowerCase()} pile`}
      onClick={(e) => { if (kind === 'tent' && seat === v.me) setPile(z); else if (secret) setMenu({ x: e.clientX, y: e.clientY, pile: z }); else setPile(z); }}>
      {n ? <CardImage card={top ? def(top) : null} /> : <div className="none" />}<span>{PILE_NAMES[kind]} <b>{n}</b></span>
    </button>
  );
}

// One player's strip: name, points, cards on the table, piles.
export function Strip({ seat }) {
  const { v, me, seats, here, setMenu } = useTable();
  const mine = seat === me, hand = v.counts[`hand:${seat}`] || 0;
  return (
    <section className={`strip ${mine ? 'mine' : 'theirs'} ${acting(v) === seat ? 'turn' : ''}`} aria-label={`${seats[seat]}’s table`}>
      <div className="who">
        <b>{seats[seat]}{!here[seat] && <small> away</small>}</b>
        <button className="points" title="Change the score" onClick={(e) => setMenu({ x: e.clientX, y: e.clientY, pile: `score:${seat}` })}>{v.score[seat] + (v.extra?.[seat] || 0)}<small> pts</small></button>
      </div>
      {!mine && <button className="fan" data-pile={`hand:${seat}`} title={`${hand} cards in hand`} onClick={(e) => setMenu({ x: e.clientX, y: e.clientY, pile: `hand:${seat}` })}>{Array.from({ length: Math.min(hand, 10) }, (_, i) => <i key={i} />)}<span>Hand <b>{hand}</b></span></button>}
      <Zone z={`table:${seat}`} label={mine ? 'Your table: events and doorways' : `${seats[seat]}’s table`} className="table-zone" />
      <div className="piles">{['bonus', 'out', 'tent', 'qdeck', 'discard', 'deck'].map((k) => <Pile key={k} kind={k} seat={seat} />)}</div>
    </section>
  );
}

// Your hand; while seeding, the cards you seed from.
export function Hand() {
  const { v, me, def } = useTable();
  const kind = v.phase === 'mission' ? 'mis' : ['doorway', 'dilemma', 'facility'].includes(v.phase) ? 'seed' : 'hand';
  const z = `${kind}:${me}`, ids = v.zones[z] || [];
  const fits = { doorway: ['Doorway', 'Objective', 'Incident', 'Event'], dilemma: ['Dilemma', 'Artifact', 'Doorway'], facility: ['Facility', 'Site'] }[v.phase];
  const order = fits && kind === 'seed' ? [...ids].sort((a, b) => Number(fits.includes(def(b).type)) - Number(fits.includes(def(a).type))) : ids;
  return (
    <section className={`hand ${kind}`} data-drop={`z:${z}`} data-pile={`hand:${me}`} aria-label={kind === 'hand' ? 'Your hand' : 'Cards to seed'}>
      {!ids.length && <p>{kind === 'hand' ? 'Your hand is empty.' : 'Nothing left to seed.'}</p>}
      <div className="row-of-cards" style={{ '--n': ids.length }}>
        {order.map((id, i) => <Card key={id} id={id} style={fits && !fits.includes(def(id).type) ? { '--dim': 0.38 } : kind === 'mis' && i > 0 ? { '--dim': 0.55 } : undefined} />)}
      </div>
    </section>
  );
}
