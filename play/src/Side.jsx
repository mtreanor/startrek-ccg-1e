import { useEffect, useRef, useState } from 'react';
import { Words } from '../../src/Symbol.jsx';
import { checkRequires, checkStaffing, teamOf } from '../shared/catalog.js';
import { groupIds } from '../shared/engine.js';
import { clean, fullRange, judgeAttempt, judgeBattle, rangeLeft } from '../shared/rules.js';
import { placeOf, zone } from '../shared/zones.js';
import { Card, CardImage, useTable } from './Card.jsx';
import { CardWords } from './bits.jsx';

export default function Side({ hover }) {
  const { v, def, sel, open, setBig } = useTable();
  const [tab, setTab] = useState('log');
  useEffect(() => { if (open) setTab('group'); }, [open]);
  const [read, setRead] = useState(0);
  const chats = v.log.filter((l) => l.chat).length;
  useEffect(() => { if (tab === 'log') setRead(chats); }, [tab, chats]);
  const id = hover && def(hover) ? hover : [...sel].at(-1), card = id && def(id);
  // Pointing at a card in this panel shows it at reading size, beside the panel.
  const [peek, setPeek] = useState(null);
  const point = (e) => {
    if (e.pointerType === 'touch' || e.buttons) { setPeek(null); return; }
    const on = e.target.closest('.closer') ? id : e.target.closest('.card')?.dataset.id;
    setPeek(on && def(on) ? on : null);
  };
  const large = peek && v.cards[peek] && def(peek);
  return (
    <aside className="side" onPointerOver={point} onPointerDown={() => setPeek(null)} onPointerLeave={() => setPeek(null)}>
      {large && <div className="peek" aria-hidden="true"><CardImage card={large} eager /></div>}
      <div className="preview">
        {card ? <><button className="closer" title="Look closer" onClick={() => setBig(id)}><CardImage card={card} eager /></button><CardWords card={card} /></> : <p className="hint">Point at a card to read it. Right-click for everything you can do with it.</p>}
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'group'} onClick={() => setTab('group')}>Here</button>
        <button role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>Log{tab !== 'log' && chats > read ? ` (${chats - read} new)` : ''}</button>
      </div>
      {tab === 'log' ? <Log /> : <div className="panel">{!open ? <p className="hint">Click a ship, an outpost, an Away Team or a mission to see who’s there and what they can do.</p> : open.startsWith('loc:') ? <Mission loc={open.slice(4)} /> : <Group grp={open} />}</div>}
    </aside>
  );
}

function Log() {
  const { v, me, send } = useTable();
  const [words, setWords] = useState('');
  const end = useRef(null);
  useEffect(() => { const log = end.current?.closest('.log'); if (log) log.scrollTop = log.scrollHeight; }, [v.n]);
  return (
    <>
      <div className="log" aria-live="polite">
        {v.log.map((l) => (
          <div key={l.n} className={['entry', l.chat && 'chat', l.mark && 'mark', l.big && 'big-news', l.undone && 'undone', l.seat === me ? 'mine' : l.seat === null ? '' : 'theirs'].filter(Boolean).join(' ')}>
            {l.chat && <b>{v.seats[l.seat].name}: </b>}{l.text}
            {!l.undone && l.warn?.map((w) => <small key={w}>{w}</small>)}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="say" onSubmit={(e) => { e.preventDefault(); if (words.trim() && send({ t: 'chat', text: words })) setWords(''); }}>
        <input aria-label="Message" placeholder="Say something" value={words} maxLength={400} onChange={(e) => setWords(e.target.value)} /><button>Send</button>
      </form>
    </>
  );
}

// Does this team meet the mission's requirements, as far as the cards' printed skills go?
export function Requires({ mission, team }) {
  const ways = checkRequires(mission.requires, team);
  if (!ways.length) return <p className="hint">No printed requirements.</p>;
  return (
    <div className="requires">
      {ways.map((way, i) => (
        <div key={i}>{i > 0 && <em>or</em>}
          <ul>{way.map((t, k) => <li key={k} className={t.ok === null ? 'maybe' : t.ok ? 'yes' : 'no'}>{t.ok === null ? '?' : t.ok ? '✓' : '✕'} {t.term}{t.have !== undefined && !t.ok ? <small> have {t.have}</small> : ''}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

const activeTeam = (v, def, grp) => teamOf(groupIds(v, grp).filter((id) => def(id) && v.cards[id].up && !v.cards[id].stop).map(def));

function Group({ grp }) {
  const { v, me, def, act, catalog, sel, setSel, startAim, setOpen } = useTable();
  const z = zone(grp), host = z.kind === 'on' ? def(z.id) : null, ids = v.zones[grp] || [];
  const loc = placeOf(v, grp), mission = loc && def(loc);
  const team = activeTeam(v, def, grp), card = host && v.cards[z.id];
  const mine = ids.filter((id) => v.cards[id].o === me && !['Ship', 'Facility'].includes(def(id)?.type)), people = ids.filter((id) => def(id)?.type === 'Personnel');
  const stopped = people.filter((id) => v.cards[id].stop).length;
  const staff = host?.type === 'Ship' && checkStaffing(host, ids.filter((id) => !v.cards[id].stop).map(def).filter(Boolean));
  const title = host ? host.name : `${z.kind === 'pl' ? 'Away Team' : 'In space'}${mission ? ` at ${mission.name}` : ''}`;
  const planet = mission?.marks.some((m) => m.includes('Planet')), canTry = z.kind === 'pl' || host?.type === 'Ship';
  const picked = mine.filter((id) => sel.has(id));
  return (
    <div className="group" data-drop={`z:${grp}`}>
      <h3>{title}</h3>
      {host?.type === 'Ship' && <p className={staff.ok ? 'fine' : 'warn'}>{staff.ok ? 'Staffed and ready' : `Can’t fly: ${staff.why}`} · RANGE {rangeLeft(v, catalog, z.id)} of {fullRange(v, catalog, z.id)}{card.dmg && ', damaged'}</p>}
      <div className="crewlist">{ids.map((id) => <Card key={id} id={id} plain />)}</div>
      {!ids.length && <p className="hint">{host ? 'Nobody is aboard. Drag cards here or onto the ship.' : 'Nobody is here.'}</p>}
      <div className="does">
        {mine.length > 1 && <button onClick={() => setSel(new Set(picked.length === mine.length ? [] : mine))}>{picked.length === mine.length ? 'Select none' : 'Select all'}</button>}
        {picked.length > 0 && <button className="go" onClick={() => startAim(picked, `Beam ${picked.length} ${picked.length === 1 ? 'card' : 'cards'} to…`)}>Beam {picked.length} to…</button>}
        {canTry && team.count > 0 && mine.length > 0 && !v.attempt && v.phase === 'play' && v.cards[loc]?.solved === undefined && <Attempt grp={grp} label="Attempt mission" />}
        {people.length > 1 && <button onClick={() => act({ t: 'random', grp })}>Random selection</button>}
        {people.length > 0 && mine.length > 0 && loc && <Fight grp={grp} loc={loc} />}
      </div>
      {team.count > 0 && (
        <>
          <p className="totals"><span>Integrity <b>{team.integrity}</b></span><span>Cunning <b>{team.cunning}</b></span><span>Strength <b>{team.strength}</b></span></p>
          <p className="skills">{[...team.skills].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s, n]) => <span key={s}>{s}{n !== 1 ? ` ×${n}` : ''}</span>)}</p>
          <p className="hint">As printed, {team.count} personnel{stopped ? `, leaving out ${stopped} stopped` : ''}. Equipment and events aren’t counted.</p>
        </>
      )}
      {mission && canTry && team.count > 0 && v.cards[loc].solved === undefined && <><h4>{mission.name} <button className="link" onClick={() => setOpen(`loc:${loc}`)}>Details</button></h4><Requires mission={mission} team={team} /></>}
      {z.kind === 'pl' && !planet && <p className="warn">This is a space mission.</p>}
    </div>
  );
}

// Offered when it's allowed; otherwise it says why not. Clicking still lets a card's text overrule.
function Attempt({ grp, label }) {
  const { v, me, catalog, act } = useTable();
  const r = judgeAttempt(v, me, grp, catalog), ok = clean(r);
  return <button className={ok ? 'go' : 'unlikely'} disabled={r.never.length > 0} title={ok ? undefined : [...r.never, ...r.rule].join(' ')} onClick={() => act({ t: 'attempt', grp })}>{label}</button>;
}

// Personnel battles: pick which of the other side's groups here to fight.
function Fight({ grp, loc }) {
  const { v, me, def, act, catalog } = useTable();
  const foes = Object.keys(v.zones).filter((z) => /^(pl|on)/.test(z) && placeOf(v, z) === loc && v.zones[z].some((id) => v.cards[id].o !== me && def(id)?.type === 'Personnel') && !judgeBattle(v, me, { kind: 'away', a: grp, b: z }, catalog).never.length);
  if (!foes.length) return null;
  return foes.map((z) => <button key={z} onClick={() => act({ t: 'battle', kind: 'away', a: grp, b: z })}>Fight {z.startsWith('on:') ? `crew of ${def(z.slice(3))?.name}` : 'their Away Team'}</button>);
}

function Mission({ loc }) {
  const { v, me, def, act, seats, setOpen, setPile } = useTable();
  const m = def(loc), card = v.cards[loc], seeds = v.zones[`seeds:${loc}`] || [];
  const groups = Object.keys(v.zones).filter((z) => /^(pl|on)/.test(z) && v.zones[z].length && placeOf(v, z) === loc && (z.startsWith('pl') ? zone(z).seat === me : def(z.slice(3))?.type === 'Ship' && v.cards[z.slice(3)].o === me));
  return (
    <div className="group">
      <h3>{m.name}</h3>
      <p className="hint">{card.shared ? 'Both players’ mission' : `${seats[card.o]}’s mission`} · {card.solved !== undefined ? `solved by ${seats[card.solved]}` : `${m.points || 'no'} points`} · {seeds.length} seed {seeds.length === 1 ? 'card' : 'cards'}{seeds.length > 0 && <> <button className="link" onClick={() => setPile(`seeds:${loc}`)}>See them</button></>}</p>
      {m.requires && <p>{m.requires}</p>}
      {m.attempt && <p>Attempted by <Words text={m.attempt} /></p>}
      {card.solved === undefined && groups.map((g) => (
        <div key={g} className="option">
          <h4><button className="link" onClick={() => setOpen(g)}>{g.startsWith('pl') ? 'Your Away Team' : def(g.slice(3)).name}</button></h4>
          <Requires mission={m} team={activeTeam(v, def, g)} />
          {!v.attempt && v.phase === 'play' && <Attempt grp={g} label="Attempt with them" />}
        </div>
      ))}
      {!groups.length && <p className="hint">You have nobody here.</p>}
    </div>
  );
}
