import { useState } from 'react';
import { spec } from '../shared/cards/index.js';
import { STATUSES, changeWords, fxOf, fxWords, live, timeLeft } from '../shared/live.js';
import { useTable } from './Card.jsx';

// The badge on a card: the thing about it that matters most, and how long it lasts.
const ORDER = ['captive', 'stasis', 'off', 'away', 'stun', 'timer', 'hold', 'orders', 'cloak', 'control', 'closed', 'safe', 'mark', 'ident', 'skill', 'stat'];
export function badge(v, catalog, id, names) {
  const c = v.cards[id], fx = [...fxOf(c)].filter((f) => f.k !== 'stop').sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
  const d = !fx.length && !c.stop && /^(pl|on|sp)/.test(c.z) ? live(v, catalog, id) : null, changes = d?.changes || [];
  const asleep = changes.find((a) => a.off);
  const all = [...(c.mute ? ['Its effect is switched off'] : []), ...fx.map((f) => fxWords(f, names)), ...changes.map((a) => `${changeWords(a) || 'Disabled'} (${a.by})`)];
  if (!all.length) return null;
  const f = fx[0], label = c.mute ? 'Ignored' : f ? STATUSES[f.k] : asleep ? 'Disabled' : '';
  return { label, n: f?.t?.n, more: fx.length - 1, bad: Boolean(f && ['captive', 'stasis', 'off', 'away', 'stun', 'timer'].includes(f.k)) || Boolean(asleep), title: all.join('\n') };
}

// Everything affecting one card, with a way to take each thing off.
export function StatusList({ id }) {
  const { v, catalog, act, seats, def, setMarking } = useTable();
  const c = v.cards[id], printed = def(id);
  if (!c || !printed || /^(hand|deck|seed|mis|qdeck|tent|discard|out|bonus)/.test(c.z)) return null;
  const now = live(v, catalog, id), fx = fxOf(c), changes = (now.changes || []).filter((a) => a.src), keys = ['integrity', 'cunning', 'strength', 'range', 'weapons', 'shields'].filter((k) => now[k] !== printed[k]);
  const does = spec(printed), active = does && (does.mod || does.hold || does.stops || does.tick);
  return (
    <div className="statuses">
      {keys.length > 0 && <p className="now">Now: {keys.map((k) => <span key={k}>{k[0].toUpperCase() + k.slice(1)} <b>{now[k]}</b><small> printed {printed[k] || 0}</small></span>)}</p>}
      <ul>
        {c.stop && !fx.some((f) => f.k === 'stop') && <li><span>Stopped, until the end of this turn</span><button onClick={() => act({ t: 'stop', ids: [id], on: false })}>Remove</button></li>}
        {c.dmg && <li><span>Damaged</span><button onClick={() => act({ t: 'damage', ids: [id] })}>Repair</button></li>}
        {fx.map((f) => <li key={f.i}><span>{fxWords(f, seats)}{f.by && <small>{f.by}</small>}</span>{f.t && <span className="turns" title={timeLeft(f, seats)}><button aria-label="One turn less" disabled={f.t.n < 2} onClick={() => act({ t: 'setStatus', id, i: f.i, n: f.t.n - 1 })}>−</button>{f.t.n}<button aria-label="One turn more" onClick={() => act({ t: 'setStatus', id, i: f.i, n: f.t.n + 1 })}>+</button></span>}<button onClick={() => act({ t: 'dropStatus', id, i: f.i })}>Remove</button></li>)}
        {changes.map((a, i) => <li key={`${a.src}${i}`}><span>{changeWords(a) || 'Disabled'}<small>{a.by}</small></span><button title={`Switches ${a.by} off for every card, without moving it`} onClick={() => act({ t: 'mute', id: a.src })}>Ignore</button></li>)}
        {(active || c.mute) && <li><span>{c.mute ? 'This card’s own effect is switched off' : 'This card’s own effect is working'}</span><button onClick={() => act({ t: 'mute', id })}>{c.mute ? 'Switch on' : 'Ignore it'}</button></li>}
      </ul>
      <button className="link" onClick={() => setMarking([id])}>Add a status…</button>
    </div>
  );
}

const KINDS = [['stun', 'Can’t act (stunned)'], ['off', 'Disabled'], ['stasis', 'In stasis'], ['hold', 'Can’t move'], ['captive', 'Held captive'], ['stat', 'Change its numbers'], ['skill', 'Give it a skill'], ['lose', 'Take away its skills'], ['timer', 'Start a countdown'], ['mark', 'Just a label']];
const SKILLS = ['OFFICER', 'ENGINEER', 'MEDICAL', 'SCIENCE', 'SECURITY', 'Anthropology', 'Archaeology', 'Astrophysics', 'Biology', 'Computer Skill', 'Cybernetics', 'Diplomacy', 'Empathy', 'Exobiology', 'Geology', 'Greed', 'Honor', 'Leadership', 'Mindmeld', 'Music', 'Navigation', 'Physics', 'Stellar Cartography', 'Transporter Skill', 'Treachery', 'Youth'];
export function StatusForm({ ids, onClose }) {
  const { v, me, def, act, seats } = useTable();
  const ship = ['Ship', 'Facility'].includes(def(ids[0])?.type), stats = ship ? ['range', 'weapons', 'shields'] : ['integrity', 'cunning', 'strength'];
  const [k, setK] = useState('stun'), [s, setS] = useState({}), [skill, setSkill] = useState(SKILLS[0]), [say, setSay] = useState(''), [until, setUntil] = useState('any'), [n, setN] = useState(1), [then, setThen] = useState('');
  const send = (e) => {
    e.preventDefault();
    const time = until === 'ever' ? undefined : { w: 'end', seat: until === 'any' ? null : Number(until), n: Number(n) || 1 };
    if (act({ t: 'addStatus', ids, k: k === 'lose' ? 'skill' : k, time, ...(k === 'stat' && { s }), ...(k === 'skill' && { add: [skill] }), ...(k === 'lose' && { lose: 'all' }), ...(k === 'timer' && { then }), ...(say && { say }) })) onClose();
  };
  return (
    <form className="status-form" onSubmit={send}>
      <p className="hint">{ids.length > 1 ? `${ids.length} cards` : def(ids[0])?.name}. Both of you will see it, and either of you can take it off.</p>
      <label>Status <select value={k} onChange={(e) => { setK(e.target.value); if (e.target.value === 'timer' && until === 'ever') setUntil('any'); }}>{KINDS.filter(([x]) => !ship || !['skill', 'lose', 'captive'].includes(x)).map(([x, label]) => <option key={x} value={x}>{label}</option>)}</select></label>
      {k === 'stat' && <div className="does">{stats.map((x) => <label key={x}>{x[0].toUpperCase() + x.slice(1)} <input type="number" placeholder="0" value={s[x] || ''} onChange={(e) => setS({ ...s, [x]: e.target.value })} /></label>)}</div>}
      {k === 'skill' && <label>Skill <select value={skill} onChange={(e) => setSkill(e.target.value)}>{SKILLS.map((x) => <option key={x}>{x}</option>)}</select></label>}
      {k === 'timer' && <label>When it runs out <select value={then} onChange={(e) => setThen(e.target.value)}><option value="">just tell us</option><option value="discard">discard it</option>{!ship && <option value="kill">they die</option>}</select></label>}
      <label>{k === 'timer' ? 'Happens at the end of' : 'Lasts until the end of'} <select value={until} onChange={(e) => setUntil(e.target.value)}><option value="any">this turn, or any turn</option><option value={me}>your turn</option><option value={1 - me}>{seats[1 - me]}’s turn</option>{k !== 'timer' && <option value="ever">no limit: until it’s removed</option>}</select></label>
      {until !== 'ever' && <label>How many of those turns <input type="number" min="1" max="20" value={n} onChange={(e) => setN(e.target.value)} /></label>}
      <label>Note <input value={say} maxLength={60} placeholder="Optional" onChange={(e) => setSay(e.target.value)} /></label>
      <div className="does"><button className="go" disabled={v.phase !== 'play'}>Add it</button><button type="button" onClick={onClose}>Cancel</button></div>
    </form>
  );
}
