import { TYPED, iconUrl, isIcon } from './icons.js';

// A card symbol, like the ones printed on the cards.
export function Symbol({ name }) {
  if (TYPED[name]) return <span className="symbol typed" role="img" aria-label={name} title={name}>{TYPED[name]}</span>;
  return <img className="symbol" src={iconUrl(name)} alt={name} title={name} />;
}

// Text with its [Staff] and the like shown as symbols. Other brackets stay as written.
export function Words({ text }) {
  return text.split(/(\[[^\]\n]+\])/).map((part, i) => (i % 2 && isIcon(part.slice(1, -1)) ? <Symbol key={i} name={part.slice(1, -1)} /> : part));
}
