import { createContext, useContext } from 'react';
import { rangeLeft } from '../shared/rules.js';
import { idle } from '../shared/live.js';
import { pictureOf } from './api.jsx';
import { badge } from './Status.jsx';

export const GameContext = createContext(null);
export const useTable = () => useContext(GameContext);

export function CardImage({ card, eager }) {
  if (!card) return <div className="back" aria-hidden="true" />;
  const src = pictureOf(card);
  return src ? <img src={src} alt={card.name} draggable={false} loading={eager ? 'eager' : 'lazy'} /> : <div className="blank">{card.name}</div>;
}

// A card on the table. `plain` ones (in the side panel) don't slide when they move,
// since the same card is also on the board.
export function Card({ id, plain, style, host }) {
  const { v, me, def, sel, pointed, catalog, seats } = useTable();
  const c = v.cards[id];
  if (!c) return null;
  const d = def(id), down = !d || (!c.up && /^(seeds|sp|pl|at|on|table|stage)/.test(c.z));
  const aboard = v.zones[`on:${id}`]?.length || 0;
  const ship = d?.type === 'Ship' && !/^(hand|deck|discard|seed|out)/.test(c.z);
  const left = ship ? rangeLeft(v, catalog, id) : 0;
  const b = d && !/^(hand|deck|discard|seed|out|bonus|mis|qdeck|tent)/.test(c.z) ? badge(v, catalog, id, seats) : null;
  const cls = ['card', c.o === me ? 'mine' : 'theirs', idle(c) && 'stopped', c.dmg && 'damaged', down && 'down', sel.has(id) && 'sel', v.last.includes(id) && 'last', pointed?.id === id && 'pointed'].filter(Boolean).join(' ');
  return (
    <div className={cls} data-id={id} data-drop={`card:${id}`} data-flip={plain ? undefined : ''} data-peek={d ? id : undefined} style={style} title={d ? undefined : 'Face-down card'}>
      <div className="face"><CardImage card={d} />{down && d && <i className="veil" title="Face down to your opponent" />}</div>
      {c.stop && <span className="tag stop">Stopped</span>}
      {b && (b.label ? <span className={`tag fx ${b.bad ? 'bad' : ''} ${c.stop ? 'second' : ''}`} title={b.title}>{b.label}{b.n > 1 && <b>{b.n}</b>}{b.more > 0 && ` +${b.more}`}</span> : <span className="fxdot" title={b.title} />)}
      {c.dmg && <span className="tag dmg">Damaged</span>}
      {((aboard > 0 && !host) || ship) && <span className="chips">{aboard > 0 && !host && <b className="crew" title={`${aboard} aboard or attached`}>{aboard}</b>}{ship && <b className={left <= 0 ? 'spent' : ''} title="RANGE left">R{left}</b>}</span>}
      {c.n > 0 && <span className="count">{c.n}</span>}
      {c.note && <span className="note">{c.note}</span>}
    </div>
  );
}

// A ship or facility on the spaceline, showing who and what is aboard, with docked ships beside it.
export function Host({ id }) {
  const { v, me, def, sel, catalog, seats } = useTable();
  const held = v.zones[`on:${id}`] || [], docked = held.filter((k) => def(k)?.type === 'Ship');
  const crew = held.filter((k) => !docked.includes(k)).sort((a, b) => Number(def(b)?.type === 'Personnel') - Number(def(a)?.type === 'Personnel'));
  const shown = crew.length > 12 ? crew.slice(0, 11) : crew;
  return (
    <div className="host">
      <div className="hull"><Card id={id} host />{crew.length > 0 && (
        <div className="minis" data-drop={`card:${id}`}>
          {shown.map((k) => { const d = def(k), c = v.cards[k], b = d && badge(v, catalog, k, seats); return <i key={k} data-id={k} data-flip="" data-peek={d ? k : undefined} className={`mini ${c.o === me ? 'mine' : 'theirs'} ${idle(c) ? 'stopped' : ''} ${b ? b.bad ? 'marked bad' : 'marked' : ''} ${sel.has(k) ? 'sel' : ''}`} title={b?.title} aria-label={`${d?.name || 'Face-down card'}${b?.label ? `, ${b.label.toLowerCase()}` : ''}`} role="img"><CardImage card={d} /></i>; })}
          {crew.length > shown.length && <b title={`${crew.length} aboard`}>+{crew.length - shown.length}</b>}
        </div>
      )}</div>
      {docked.length > 0 && <div className="docked" aria-label="Docked here">{docked.map((k) => <Host key={k} id={k} />)}</div>}
    </div>
  );
}
