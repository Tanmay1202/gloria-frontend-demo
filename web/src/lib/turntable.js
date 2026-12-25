// The table holds `count` plates evenly spaced. `turn` is how far it has been turned, in plates:
// turn 0 puts plate 0 in front, turn 1 puts plate 1 in front, and it can keep going either way.

/** Which plate is in front, for any turn, including halfway and negative ones. */
export function frontIndex(turn, count) {
  return ((Math.round(turn) % count) + count) % count;
}

/** Where a plate sits: x and y are -1..1 across the table, `near` is 1 in front and 0 at the back. */
export function platePlace(index, turn, count) {
  const angle = ((index - turn) / count) * 2 * Math.PI;
  return { x: Math.sin(angle), y: Math.cos(angle), near: (1 + Math.cos(angle)) / 2 };
}

/** Where the table should stop after being let go: a flick carries it at most one extra plate. */
export function restingTurn(turn, velocity) {
  return Math.round(turn + Math.max(-0.6, Math.min(0.6, velocity * 0.18)));
}
