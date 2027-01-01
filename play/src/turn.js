// Whose move it is: a seat, or null when nobody's. It isn't always the player whose turn
// it is: a card can ask the other player something, and a ship that's fired on decides
// whether to shoot back.
export function acting(v) {
  if (v.phase === 'over' || v.phase === 'lobby') return null;
  if (v.phase === 'play') return v.guide ? v.guide.q?.who ?? v.guide.seat : v.battle?.kind === 'ship' && v.battle.back === undefined ? 1 - v.battle.seat : v.turn;
  if (v.fast && v.phase !== 'mission') return v.passed[v.me] ? 1 - v.me : v.me; // both seed at once
  return v.turn;
}
