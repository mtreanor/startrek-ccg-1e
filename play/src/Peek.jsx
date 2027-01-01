import { useEffect, useState } from 'react';
import { CardImage } from './Card.jsx';

// Pointing at anything marked data-peek="<card>" shows that card at reading size, for as
// long as the mouse stays on it. The short wait keeps cards from flashing up on the way past.
export function usePeek(root, ready = true) {
  const [peek, setPeek] = useState(null);
  useEffect(() => {
    const el = root.current;
    if (!ready || !el) return undefined;
    let on = null, timer = 0, shut = 0;
    const clear = () => { clearTimeout(timer); if (on) { on = null; shut = Date.now(); setPeek(null); } };
    const over = (e) => {
      const spot = e.pointerType === 'touch' || e.buttons ? null : e.target.closest?.('[data-peek]');
      if (spot && spot === on) return;
      const soon = on || Date.now() - shut < 150;
      clear();
      if (!spot) return;
      on = spot;
      timer = setTimeout(() => { if (spot.isConnected) setPeek({ id: spot.dataset.peek, at: spot.getBoundingClientRect() }); }, soon ? 90 : 250);
    };
    el.addEventListener('pointerover', over); el.addEventListener('pointerleave', clear);
    return () => { clearTimeout(timer); el.removeEventListener('pointerover', over); el.removeEventListener('pointerleave', clear); };
  }, [ready]); // eslint-disable-line
  return peek;
}

// Beside the small card, on the roomier side; above it when it's in the hand. It never covers it.
export function Peek({ card, at }) {
  const wide = window.innerWidth, tall = window.innerHeight, ratio = 500 / 699, above = at.top > tall * 0.7;
  const right = wide - at.right >= at.left, room = above ? at.top - 18 : (right ? wide - at.right : at.left) / ratio - 30;
  const height = Math.min(699, tall - 16, room), width = height * ratio;
  if (!card || height < 200) return null;
  const middle = (from, size, big, limit) => Math.max(8, Math.min(limit - big - 8, from + size / 2 - big / 2));
  const style = { height, width, left: above ? middle(at.left, at.width, width, wide) : right ? at.right + 12 : at.left - width - 12, top: above ? at.top - height - 10 : middle(at.top, at.height, height, tall) };
  return <div className="peek" style={style} aria-hidden="true"><CardImage card={card} eager /></div>;
}
