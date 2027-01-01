import { useRef, useState } from 'react';
import { num } from '../shared/catalog.js';
import { missionPoints } from '../shared/guide.js';
import { idle, liveTeam } from '../shared/live.js';
import { groupIds } from '../shared/engine.js';
import { unseedable } from '../shared/rules.js';
import { zone } from '../shared/zones.js';
import { Card, useTable } from './Card.jsx';
import { CardWords } from './bits.jsx';
import { Requires } from './Side.jsx';
import { GuideSteps } from './Guide.jsx';
import { StatusForm } from './Status.jsx';

// A panel over the table that can be dragged out of the way by its title.
function Window({ title, onClose, children, className = '' }) {
  const [at, setAt] = useState({ x: 0, y: 0 });
  const from = useRef(null);
  return (
    <section className={`window ${className}`} style={{ translate: `${at.x}px ${at.y}px` }} aria-label={title}>
      <header
        onPointerDown={(e) => { if (e.target.closest('button')) return; from.current = { x: e.clientX - at.x, y: e.clientY - at.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (from.current) setAt({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }); }}
        onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}>
        <h3>{title}</h3>{onClose && <button aria-label="Close" onClick={onClose}>✕</button>}
      </header>
      {children}
    </section>
  );
}

// Working through a card that isn't part of a mission attempt.
export function GuideWindow() {
  const { v, def, seats } = useTable();
  const g = v.guide, c = def(g.id);
  return (
    <Window title={`${c?.name || 'A card'}`} className="guided">
      <div className="facing"><Card id={g.id} plain />{c && <CardWords card={c} />}</div>
      {!v.solo && <p className="hint">{seats[g.seat]}’s card to work through.</p>}
      <GuideSteps />
    </Window>
  );
}

export function StatusWindow({ ids, onClose }) { return <Window title="Add a status" onClose={onClose} className="marking"><StatusForm ids={ids} onClose={onClose} /></Window>; }

export function AttemptWindow() {
  const { v, me, def, act, seats, setOpen, catalog } = useTable();
  const at = v.attempt, mission = def(at.loc), mine = at.seat === me || v.solo;
  const seeds = v.zones[`seeds:${at.loc}`] || [], left = seeds.filter((id) => !v.cards[id].up).length, found = seeds.length - left;
  const cur = at.cur && def(at.cur), wrong = at.cur && v.cards[at.cur].wrong, points = cur ? num(cur.points) : 0;
  const team = liveTeam(v, catalog, groupIds(v, at.grp).filter((id) => def(id) && v.cards[id].up && !idle(v.cards[id])));
  const worth = missionPoints(v, catalog, at.loc, at.grp, at.seat) || 0, guided = v.guide && v.guide.id === at.cur;
  const does = (how, more) => act({ t: 'resolve', how, ...more });
  return (
    <Window title={`Attempting ${mission.name}`} className="attempt">
      <p className="hint">{seats[at.seat]} · <button className="link" onClick={() => setOpen(at.grp)}>{team.count} personnel</button>, Integrity {team.integrity}, Cunning {team.cunning}, Strength {team.strength}</p>
      {cur ? (
        <>
          <div className="facing"><Card id={at.cur} /><CardWords card={cur} /></div>
          {guided ? <GuideSteps /> : mine ? (
            <div className="does">
              {!wrong && <button onClick={() => act({ t: 'guideMe', id: at.cur })}>Work it out for me</button>}
              {wrong && <button className="go" onClick={() => does('out')}>Mis-seeded: put it out of play</button>}
              <button className={wrong ? '' : 'go'} onClick={() => does('done')}>{points > 0 ? `Overcome: discard, +${points}` : 'Resolved: discard and carry on'}</button>
              {points > 0 && <button onClick={() => does('done', { points: false })}>Discard, no points</button>}
              <button onClick={() => does('stay')}>Not overcome: stays here, team stopped</button>
              <button onClick={() => does('stop')}>Discard it, team stopped</button>
            </div>
          ) : <p className="hint">{seats[at.seat]} is dealing with this.</p>}
          {!guided && <p className="hint">If it goes on a card or a mission, drag it there. Killed personnel go to the discard pile: drag them, or right-click.</p>}
        </>
      ) : (
        <>
          <p>{left ? `${left} ${left === 1 ? 'card' : 'cards'} still to face.` : 'Nothing left to face.'}{found > 0 && ` ${found} found here ${found === 1 ? 'is' : 'are'} earned by solving it.`}</p>
          <Requires mission={mission} team={team} />
          {mine && (
            <div className="does">
              {left > 0 && <button className="go" onClick={() => act({ t: 'reveal' })}>Face the next card</button>}
              {!left && <button className="go" onClick={() => { let p = worth; if (!worth) { const a = window.prompt('How many points is it worth?', '0'); if (a === null || !Number.isFinite(Number(a))) return; p = Number(a); } act({ t: 'solve', points: p }); }}>Solve it{worth ? `: +${worth}` : ''}</button>}
              {(!left || !team.count) && <button onClick={() => act({ t: 'endAttempt', stop: false })}>{team.count ? 'Don’t solve it. They can carry on' : 'End the attempt'}</button>}
              {left > 0 && team.count > 0 && <p className="hint">Once begun, an attempt goes on until everything here has been faced or the team is stopped.</p>}
            </div>
          )}
        </>
      )}
    </Window>
  );
}

// Cards being played or shown right now, in front of both players.
export function StageWindow() {
  const { v, act, me } = useTable();
  const ids = v.zones.stage.filter((id) => id !== v.attempt?.cur && id !== v.guide?.id);
  return (
    <div className={`stage ${ids.length ? '' : 'bare'}`} data-drop="z:stage" data-label="Play an interrupt or doorway here">
      {ids.map((id) => <div key={id} className="played"><Card id={id} />{!v.guide && <button onClick={() => act({ t: 'guideMe', id })}>Work it out for me</button>}<button onClick={() => act({ t: 'move', ids: [id], to: `discard:${v.cards[id].o}` })}>Discard</button>{v.cards[id].o === me && <button onClick={() => act({ t: 'move', ids: [id], to: `table:${me}` })}>Keep on table</button>}</div>)}
      {ids.length > 1 && <button onClick={() => act({ t: 'move', ids, to: `discard:${me}` })}>Discard all</button>}
    </div>
  );
}

export function PileWindow({ z, onClose }) {
  const { v, me, act, def, seats, catalog } = useTable();
  const { kind, seat, id } = zone(z);
  const ids = v.zones[z] || [], deck = kind === 'deck' || kind === 'qdeck';
  const title = kind === 'seeds' ? `Under ${def(id)?.name}` : `${seat === me ? 'Your' : `${seats[seat]}’s`} ${{ deck: 'draw deck', qdeck: 'Q-Continuum', discard: 'discard pile', out: 'out-of-play cards', bonus: 'point area', tent: 'Q’s Tent', hand: 'shown cards' }[kind]}`;
  return (
    <Window title={title} onClose={onClose} className="pilewin">
      <p className="hint">{kind === 'seeds' ? `The last one is on the bottom, and is faced first.${v.phase === 'play' ? '' : ' You can take back your own until play begins.'}` : deck ? `${v.look?.n ? 'Top card first.' : 'In order, top card first.'} Drag cards out, or right-click them.` : ids.length ? 'Newest first. Drag cards out, or right-click them.' : 'Nothing here.'}</p>
      <div className="spread">{ids.map((k) => (kind === 'seeds' && unseedable(v, me, k, catalog).phase ? <div key={k} className="seeded"><Card id={k} plain /><button onClick={() => act({ t: 'unseed', id: k })}>Take back</button></div> : <Card key={k} id={k} plain />))}</div>
      {deck && v.look && <div className="does"><button className="go" onClick={() => { act({ t: 'unlook', shuffle: true }); }} hidden={Boolean(v.look.n) || seat !== me}>Done: shuffle</button><button onClick={() => act({ t: 'unlook' })}>Done, without shuffling</button></div>}
    </Window>
  );
}

const RESULTS = ['', 'stun', 'kill'], WORDS = { '': 'unhurt', stun: 'stunned', kill: 'mortally wounded' };
export function BattleWindow() {
  const { v, def, act, seats } = useTable();
  const b = v.battle;
  if (b.kind === 'ship') {
    const foe = 1 - b.seat, mine = v.me === foe || v.solo;
    const shot = (x, side) => {
      const hit = def(x.target)?.name, fate = x.result === 'miss' ? 'The shields hold.' : x.result === 'direct' || v.cards[x.target]?.dmg ? `${hit} is destroyed${x.result === 'direct' ? ': more than double its SHIELDS' : ', as it was already damaged'}.` : `${hit} is damaged.`;
      return (
        <div key={side} className="shot">
          <h4>{side === 'a' ? `${seats[b.seat]} fires` : `${seats[foe]} returns fire`}</h4>
          <div className="versus">
            <div><div className="spread">{x.ids.map((id) => <Card key={id} id={id} plain />)}</div><p>WEAPONS <b>{x.weapons}</b></p></div>
            <em>against</em>
            <div><Card id={x.target} plain /><p>SHIELDS <b>{x.shields}</b>{x.cover > 0 && <small> with {x.cover} from the dock</small>}</p></div>
          </div>
          <p>{fate} <label>Result <select value={x.result} onChange={(e) => act({ t: 'battleSet', side, result: e.target.value })}><option value="miss">miss</option><option value="hit">hit</option><option value="direct">direct hit</option></select></label></p>
        </div>
      );
    };
    return (
      <Window title="Ship battle" className="battle">
        {shot(b, 'a')}
        {b.back && shot(b.back, 'b')}
        {b.back === undefined && (mine ? <div className="does">{b.ids.map((id) => <button key={id} className="go" onClick={() => act({ t: 'fireBack', target: id })}>Return fire on {def(id)?.name}</button>)}<button onClick={() => act({ t: 'fireBack' })}>Hold fire</button></div> : <p>Waiting for {seats[foe]} to return fire or not.</p>)}
        <p className="hint">These count equipment, events and statuses. Change a result if a card says so. Everyone involved is stopped afterwards.</p>
        {b.back !== undefined && <div className="does"><button className="go" onClick={() => act({ t: 'battleEnd' })}>Finish the battle</button></div>}
      </Window>
    );
  }
  const total = (side, r, s) => b.rows.reduce((t, row) => t + (row[side] && !row[r] ? row[s] : 0), 0);
  const A = total('a', 'ra', 's') + (b.plus?.[b.seat] || 0), B = total('b', 'rb', 'r') + (b.plus?.[1 - b.seat] || 0);
  const Side = ({ row, i, side }) => {
    const id = row[side], r = side === 'a' ? 'ra' : 'rb';
    if (!id) return <span className="nobody">no opponent</span>;
    return <button className={row[r]} title="Click to change what happens" onClick={() => act({ t: 'battleSet', row: i, side, result: RESULTS[(RESULTS.indexOf(row[r]) + 1) % 3] })}><b>{def(id)?.name}</b> {side === 'a' ? row.s : row.r}<small>{WORDS[row[r]]}</small></button>;
  };
  return (
    <Window title="Personnel battle" className="battle">
      <table><thead><tr><th>{seats[b.seat]}</th><th>{seats[1 - b.seat]}</th></tr></thead>
        <tbody>{b.rows.map((row, i) => <tr key={i}><td><Side row={row} i={i} side="a" /></td><td><Side row={row} i={i} side="b" /></td></tr>)}</tbody>
        <tfoot><tr><td>STRENGTH left <b>{A}</b></td><td>STRENGTH left <b>{B}</b></td></tr></tfoot>
      </table>
      <p className="hint">{A === B ? 'A tie, so nobody wins.' : `${seats[A > B ? b.seat : 1 - b.seat]} wins and kills one more at random.`} Click a fighter if a card changes their result.</p>
      <div className="does"><button className="go" onClick={() => act({ t: 'battleEnd' })}>Finish the battle</button></div>
    </Window>
  );
}
