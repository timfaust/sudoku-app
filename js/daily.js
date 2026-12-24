// The Sudoku of the day (docs/APP_CONCEPT.md#sudoku-of-the-day): three leaves
// per date, easy, medium and hard, the same on every device and offline. Drawn
// from the disjoint daily pack (data/daily.json) and transformed by date so
// every puzzle is fresh and never collides with the Book.

import * as library from "./library.js";

const NIGHT = 4 * 60 * 60 * 1000; // a day runs until four in the morning
export const GRADES = [[1, 2], [3, 4], [5, 6]]; // the levels of each leaf

// The calendar's date as "2026-12-22".
export function dateOf(now = Date.now()) {
  const d = new Date(now - NIGHT);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
}

export const timeOf = date => new Date(`${date}T12:00:00`).getTime();

function source(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// A symmetry of the grid and new digits: the same puzzle to the rating.
export function twin(puzzle, random) {
  const lines = () => shuffled([0, 1, 2], random).flatMap(band => shuffled([0, 1, 2], random).map(i => 3 * band + i));
  const turned = random() < .5;
  const [rows, columns] = [lines(), lines()];
  const digits = ["0", ...shuffled([..."123456789"], random)];
  return rows.flatMap(r => columns.map(c => digits[puzzle[turned ? 9 * c + r : 9 * r + c]])).join("");
}

// The leaf of a date as a rating: accepts either a flat ratings array or
// daily.json's `{ grades: [[...], [...], [...]] }`.
export function leaf(pack, date, grade) {
  const raw = Array.isArray(pack)
    ? pack.filter(r => r.solved && GRADES[grade].includes(r.level))
    : (pack?.grades?.[grade] ?? []);
  const pool = [...raw].sort((a, b) => (a.puzzle < b.puzzle ? -1 : 1));
  const day = Math.round(Date.parse(date) / 86400000);
  const rating = shuffled(pool, source(grade + 1))[day % pool.length];
  return { ...rating, puzzle: twin(rating.puzzle, source(3 * day + grade)) };
}

let dailyPack = null;
export async function pack() {
  dailyPack ??= fetch(new URL("./data/daily.json", document.baseURI))
    .then(response => (response.ok ? response.json() : null))
    .then(data => data?.grades?.length === GRADES.length ? data : null, () => null)
    .then(found => { if (!found) dailyPack = null; return found; });
  return (await dailyPack) ?? (await library.shipped());
}

// The library with a date's leaf in it. Leaves of other days that were never
// written on leave no trace.
export function withLeaf(stored, rating, date, grade, now = Date.now()) {
  const kept = Object.fromEntries(Object.entries(stored.entries)
    .filter(([, e]) => e.source !== "daily" || e.played || e.solved || e.date === date));
  const before = kept[rating.puzzle];
  return library.withEntry({ ...stored, entries: kept }, rating.puzzle,
    { source: "daily", date, grade, rating: before?.rating ?? rating }, now);
}

// The next harder leaf of a date still to finish after `grade`, or null.
export function harder(stored, ratings, { date, grade }) {
  for (let next = grade + 1; next < GRADES.length; next++) {
    const { puzzle } = leaf(ratings, date, next);
    if (!stored.entries[puzzle]?.solved) return { puzzle, grade: next };
  }
  return null;
}

export async function leaves() {
  const date = dateOf();
  const [stored, ratings] = await Promise.all([library.load(), pack()]);
  return GRADES.map((_, grade) => {
    const { puzzle, level, givens } = leaf(ratings, date, grade);
    const entry = stored.entries[puzzle];
    return { grade, level, solved: Boolean(entry?.solved), filled: entry?.played ? 1 - entry.left / (81 - givens) : 0 };
  });
}

export async function layOut(grade) {
  const date = dateOf();
  const rating = leaf(await pack(), date, grade);
  await library.update(stored => withLeaf(stored, rating, date, grade));
  return rating.puzzle;
}
