// A player's sheet: their moves as a list of facts, and their own marks (notes),
// with undo and redo over both. Pure: the engine says what the facts mean
// (service.position), this only edits the sheet. Notes are never facts: they are
// the player's view, and the engine never reads them (D19, D70).
//
// A sheet is { facts, notes }; notes map a cell to { corner, centre, crossed },
// each a sorted list of digits. A crossed corner is still only a note (D158):
// the pencil never changes facts.

import { HOUSES, houseCells, sees } from "./geometry.js";

export const same = (a, b) => a.cell === b.cell && a.digit === b.digit && a.value === b.value;
export const factKey = f => `${f.cell}:${f.digit}:${f.value ? 1 : 0}`;
export const added = (before, after) => after.filter(f => !before.some(g => same(f, g)));

export const sheet = (facts = [], notes = {}) => ({ facts, notes });
export const begun = s => s.facts.length > 0 || Object.keys(s.notes).length > 0;

// The ink visible while the engine is still answering the latest edit.
export function writtenGrid(givens, facts) {
  const grid = [...givens];
  for (const fact of facts) if (fact.value) grid[fact.cell] = fact.digit;
  return grid;
}

// Place `digit` in `cell`, replacing the player's own placement there and
// clearing any earlier removal of the same digit in that cell.
export function place(facts, cell, digit) {
  return [...facts.filter(f => !(f.cell === cell && (f.value || f.digit === digit))), { cell, digit, value: true }];
}

export const noted = (notes, cell, kind, digit) => notes[cell]?.[kind]?.includes(digit) ?? false;

const adding = (list, digit) => [...new Set([...list, digit])].sort();
const dropping = (list, digit) => list.filter(d => d !== digit);

function editNotes(notes, cells, edit) {
  const out = { ...notes };
  for (const cell of cells) {
    const entry = edit({ corner: [], centre: [], crossed: [], ...out[cell] });
    if (entry.corner.length || entry.centre.length || entry.crossed.length) out[cell] = entry;
    else delete out[cell];
  }
  return out;
}

// A corner or centre note for `digit` in each of `cells`: taken out of all of
// them when every one has it, else put in each. A corner written over its
// cross is plain again.
export function toggleNote(notes, cells, kind, digit) {
  if (!cells.length) return notes;
  const all = cells.every(cell => noted(notes, cell, kind, digit));
  return editNotes(notes, cells, entry => (all ? { ...entry, [kind]: dropping(entry[kind], digit) } : {
    ...entry, [kind]: adding(entry[kind], digit), ...(kind === "corner" && { crossed: dropping(entry.crossed, digit) }),
  }));
}

// What the player did in `cells`, a layer at a time: their placements first
// (their notes stay for when the cell is empty again), then their removals and notes.
export function erase(s, cells) {
  const inCells = f => cells.includes(f.cell);
  if (s.facts.some(f => f.value && inCells(f))) return sheet(s.facts.filter(f => !(f.value && inCells(f))), s.notes);
  if (!s.facts.some(inCells) && !cells.some(cell => cell in s.notes)) return s;
  const notes = { ...s.notes };
  for (const cell of cells) delete notes[cell];
  return sheet(s.facts.filter(f => !inCells(f)), notes);
}

export function owns(s, cells) {
  return cells.some(cell => cell in s.notes || s.facts.some(f => f.cell === cell));
}

// Crossed corner notes as negative facts, in cell and digit order.
export function crossed(notes) {
  return Object.keys(notes).map(Number).sort((a, b) => a - b)
    .flatMap(cell => (notes[cell]?.crossed ?? []).map(digit => ({ cell, digit, value: false })));
}

function cellTile(s, cell, mode, digit) {
  if (mode === "place") return s.facts.some(f => f.cell === cell && f.digit === digit && f.value) ? "down" : "up";
  if (mode === "corner" && noted(s.notes, cell, "crossed", digit)) return "struck";
  return noted(s.notes, cell, mode, digit) ? "down" : "up";
}

// A group advances together: fill missing notes first, then cross, then lift.
export function tile(s, cells, mode, digit) {
  const states = cells.map(cell => cellTile(s, cell, mode, digit));
  if (!states.length || states.includes("up")) return "up";
  return states.includes("down") ? "down" : "struck";
}

export function pressTile(s, cells, mode, digit) {
  if (!cells.length || (mode === "place" && cells.length !== 1)) return s;
  if (mode !== "place" && cells.some(cell => s.facts.some(f => f.cell === cell && f.value))) return s;
  const status = tile(s, cells, mode, digit);
  if (mode === "place") {
    return status === "down" ? erase(s, cells) : sheet(place(s.facts, cells[0], digit), s.notes);
  }
  const targets = cells.filter(cell => cellTile(s, cell, mode, digit) === status);
  const edit = {
    up: entry => ({ ...entry, [mode]: adding(entry[mode], digit) }),
    down: entry => ({ ...entry, [mode]: dropping(entry[mode], digit), ...(mode === "corner" && { crossed: adding(entry.crossed, digit) }) }),
    struck: entry => ({ ...entry, crossed: dropping(entry.crossed, digit) }),
  }[status];
  return sheet(s.facts, editNotes(s.notes, targets, edit));
}

// Undo and redo over whole sheets.
export function history(s = sheet()) {
  return { sheet: s, past: [], future: [] };
}

export function commit(h, s) {
  if (s === h.sheet || (s.facts === h.sheet.facts && s.notes === h.sheet.notes)) return h;
  return { sheet: s, past: [...h.past, h.sheet], future: [] };
}

export function undo(h) {
  if (!h.past.length) return h;
  return { sheet: h.past.at(-1), past: h.past.slice(0, -1), future: [h.sheet, ...h.future] };
}

export function redo(h) {
  if (!h.future.length) return h;
  return { sheet: h.future[0], past: [...h.past, h.sheet], future: h.future.slice(1) };
}

// The cells whose digit a cell they see holds too: read off the grid (D93).
export function clashes(grid) {
  const out = new Set();
  grid.forEach((d, a) => { if (d && grid.some((e, b) => e === d && sees(a, b))) out.add(a); });
  return out;
}

const regions = HOUSES.map(house => houseCells(house));

// A visible duplicate disqualifies every region containing either copy.
export function progress(grid) {
  const duplicates = clashes(grid);
  const counts = Array(10).fill(0);
  for (const digit of grid) if (digit) counts[digit]++;
  for (const cell of duplicates) counts[grid[cell]] = 0;
  const digits = new Set(counts.flatMap((n, d) => n === 9 ? [d] : []));
  const houses = regions.filter(cells => cells.every(cell => grid[cell] && !duplicates.has(cell)));
  return { duplicates, digits, houses };
}
