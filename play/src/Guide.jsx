import { useEffect, useState } from 'react';
import { leaveWords, opWords } from '../shared/guide.js';
import { num } from '../shared/catalog.js';
import { isPile, zone } from '../shared/zones.js';
import { CardImage, useTable } from './Card.jsx';

const HEAD = { face: 'What happens', play: 'What it does', use: 'What it does', tick: 'This happens now', due: 'Time’s up' };

// The game working through a card: what it checked, anything to choose, and what will
// happen. Nothing changes until someone agrees, and any line can be left out.
export function GuideSteps() {
  const { v, me, def, act, seats } = useTable();
  const g = v.guide, q = g.q;
  const [skip, setSkip] = useState(() => new Set());
  const key = `${v.n}:${g.id}:${g.ops.length}`;
  useEffect(() => { setSkip(new Set()); }, [key]);
  const name = (id) => def(id)?.name || 'a face-down card';
  const where = (z) => { const p = zone(z); return isPile(z) ? { hand: 'hand', deck: 'the draw deck', qdeck: 'the Q-Continuum', discard: 'the discard pile', seeds: 'the seeds' }[p.kind] || 'a pile' : p.loc ? `${{ pl: 'the planet at ', sp: 'space at ', seeds: 'the seed cards under ' }[p.kind] || ''}${name(p.loc)}` : p.kind === 'on' ? name(p.id) : 'the table'; };
  const mine = g.seat === me || v.solo, mySay = q && (q.who === me || v.solo), c = def(g.id);
  const lines = g.ops.map((o, i) => [i, opWords(o, name, seats, { where })]).filter(([, w]) => w);
  const end = q ? '' : leaveWords(g.leave, c?.name, c?.type === 'Dilemma' ? num(c.points) : 0, where);
  const held = v.hold !== null && v.hold !== g.seat && !v.solo;
  const flip = (i) => setSkip((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; });
  return (
    <div className="steps">
      {g.checks.length > 0 && <ul className="checks">{g.checks.map((k, i) => <li key={i} className={k.ok ? 'yes' : 'no'}>{k.ok ? '✓' : '✕'} {k.req.replace(/ x(\d+)/g, ' ×$1')}</li>)}</ul>}
      {g.notes.map((n) => <p key={n}>{n}</p>)}
      {(lines.length > 0 || end) && (
        <div><h4>{q ? 'So far' : HEAD[g.kind] || 'What happens'}</h4>
          <ul className="plan">
            {lines.map(([i, w]) => <li key={i} className={skip.has(i) ? 'left-out' : ''}>{mine && !q ? <label><input type="checkbox" checked={!skip.has(i)} onChange={() => flip(i)} /><span>{w}</span></label> : <span>{w}</span>}</li>)}
            {end && <li className="end"><span>{end}</span></li>}
          </ul>
        </div>
      )}
      {!q && !lines.length && !end && !g.error && !g.notes.length && <p>Nothing more happens.</p>}
      {q && (mySay ? <Question key={`${v.n}:${q.text}`} q={q} whose={v.solo && q.who !== me ? seats[q.who] : ''} /> : <p className="hint">{seats[q.who]} is choosing: {q.text}</p>)}
      {mine ? (
        <div className="does">
          {!q && !g.error && <button className="go" disabled={held} onClick={() => act({ t: 'doIt', skip: [...skip] })}>{!lines.length && !end ? 'Carry on' : skip.size ? 'Do the rest' : 'Do it'}</button>}
          <button onClick={() => act({ t: 'byHand' })} title="Closes this. You move the cards yourself.">I’ll do it by hand</button>
          {!q && !g.rolled && g.asked && <button onClick={() => act({ t: 'again' })}>Choose again</button>}
        </div>
      ) : !q && <p className="hint">Waiting for {seats[g.seat]}. Press Wait if you want to respond first.</p>}
      {mine && !q && lines.length > 0 && <p className="hint">Untick anything that shouldn’t happen.</p>}
    </div>
  );
}

function Question({ q, whose }) {
  const { v, act, def } = useTable();
  const [picked, setPicked] = useState([]);
  const [n, setN] = useState(q.min);
  const say = (x) => act({ t: 'answer', v: x }), one = q.n === 1 && !q.upTo;
  const tap = (x) => { if (one) { say(q.type === 'pick' || q.type === 'choose' ? [x] : x); return; } setPicked((p) => (p.includes(x) ? p.filter((k) => k !== x) : p.length < q.n ? [...p, x] : p)); };
  const ready = q.upTo ? picked.length > 0 : picked.length === q.n;
  return (
    <div className="question">
      <h4>{whose && `${whose}: `}{q.text}{!one && q.n > 1 && q.type !== 'rand' && <small> {picked.length} of {q.upTo ? `up to ${q.n}` : q.n}</small>}</h4>
      {q.type === 'pick' && <div className="options">{q.from.map((id) => { const d = q.blind ? null : def(id), at = v.cards[id]; const place = at && /^(pl|sp|on|at)/.test(at.z) ? zone(at.z) : null, spot = place && def(place.loc || place.id)?.name; return <button key={id} className={picked.includes(id) ? 'on' : ''} aria-pressed={picked.includes(id)} data-peek={d ? id : undefined} onClick={() => tap(id)}><CardImage card={d} /><span>{d?.name || 'Face down'}{spot && <small>{spot}</small>}</span></button>; })}</div>}
      {q.type === 'ask' && <div className="does">{q.options.map(([k, label]) => <button key={k} className="go" onClick={() => say(k)}>{label}</button>)}</div>}
      {q.type === 'choose' && <div className="does">{q.options.map((x) => <button key={x} className={picked.includes(x) ? 'go' : ''} aria-pressed={picked.includes(x)} onClick={() => tap(x)}>{x}</button>)}</div>}
      {q.type === 'num' && <div className="does"><input type="number" aria-label={q.text} min={q.min} max={q.max} value={n} onChange={(e) => setN(e.target.value)} /><button className="go" onClick={() => say(Number(n))}>Choose</button></div>}
      {q.type === 'rand' && <div className="does"><button className="go" onClick={() => say()}>Pick at random</button></div>}
      {!one && ['pick', 'choose'].includes(q.type) && <div className="does"><button className="go" disabled={!ready} onClick={() => say(picked)}>Choose {picked.length > 1 ? `these ${picked.length}` : 'this'}</button>{q.upTo && <button onClick={() => say(q.from.slice(0, q.n))}>Choose all</button>}</div>}
    </div>
  );
}
