// Where things are on the grid, for drawing and naming only. No reasoning lives
// here (D49): which candidates exist or follow always comes from the engine.

export const HOUSES = ["row", "column", "box"].flatMap(kind => Array.from({ length: 9 }, (_, index) => ({ kind, index })));
export const ROWS = "ABCDEFGHJ"; // no I, so that it is never read as 1

export const rowOf = cell => Math.floor(cell / 9);
export const colOf = cell => cell % 9;
const boxOf = cell => Math.floor(rowOf(cell) / 3) * 3 + Math.floor(colOf(cell) / 3);
export const cellName = cell => `${ROWS[rowOf(cell)]}${colOf(cell) + 1}`;
export const key = fact => `${fact.cell}:${fact.digit}`;
export const digitsOf = puzzle => [...puzzle].map(Number); // a puzzle's 81 digits, 0 for empty

// The cell an arrow key moves to from `cell`, or null at the board's edge (or
// for any other key).
const STEPS = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
export function stepCell(cell, arrow) {
  const to = cell + (STEPS[arrow] ?? NaN);
  if (!(to >= 0 && to <= 80) || (Math.abs(STEPS[arrow]) === 1 && rowOf(to) !== rowOf(cell))) return null;
  return to;
}

// The cells of a constraint: one cell, or a row, column or box.
export function houseCells(constraint) {
  if (!constraint) return [];
  const i = constraint.index;
  switch (constraint.kind) {
    case "cell": return [i];
    case "row": return Array.from({ length: 9 }, (_, c) => i * 9 + c);
    case "column": return Array.from({ length: 9 }, (_, r) => r * 9 + i);
    case "box": {
      const top = Math.floor(i / 3) * 3;
      const left = (i % 3) * 3;
      return Array.from({ length: 9 }, (_, n) => (top + Math.floor(n / 3)) * 9 + left + (n % 3));
    }
    default: return [];
  }
}

// Two cells in one row, column or box.
export function sees(a, b) {
  return a !== b && (rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b));
}
