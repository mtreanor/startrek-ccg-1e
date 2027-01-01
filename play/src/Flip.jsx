import { Component } from 'react';
import { zone } from '../shared/zones.js';

// Slides cards from where they were to where they are now, so you can follow what
// your opponent does. Cards that come from a pile slide out of it.
export class Flip extends Component {
  measure() {
    const spots = new Map();
    for (const el of this.props.root.current?.querySelectorAll('[data-flip]') || []) spots.set(el.dataset.id, el.getBoundingClientRect());
    for (const el of this.props.root.current?.querySelectorAll('[data-pile]') || []) spots.set(el.dataset.pile, el.getBoundingClientRect());
    return spots;
  }

  getSnapshotBeforeUpdate(prev) { return prev.n !== this.props.n && prev.view?.me === this.props.view.me ? this.measure() : null; }

  componentDidUpdate(prev, _, before) {
    if (!before || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { view, root } = this.props;
    for (const el of root.current?.querySelectorAll('[data-flip]') || []) {
      const id = el.dataset.id, card = view.cards[id];
      let from = before.get(id);
      if (!from && card && prev.view) {
        const old = prev.view.cards[id];
        const pile = old ? old.z : zone(card.z).kind === 'hand' ? `deck:${card.o}` : `hand:${card.o}`;
        from = before.get(pile);
      }
      if (!from) continue;
      const to = el.getBoundingClientRect();
      const dx = from.left - to.left, dy = from.top - to.top;
      if (Math.hypot(dx, dy) < 4 || !to.width) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${Math.min(2, from.width / to.width)})`, transformOrigin: '0 0', zIndex: 30 }, { transform: 'none', transformOrigin: '0 0', zIndex: 30 }], { duration: 380, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
  }

  render() { return this.props.children; }
}
