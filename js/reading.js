// How the app reads the engine's events before putting them into words: what
// every language's wording (text/*.js, D81) shares. Pure functions, tested
// without a browser.

import { cellName, sees } from "./geometry.js";

// The four ideas every step belongs to (APP_CONCEPT.md), in the order a round
// lists its steps in and leads with (leadIdea).
export const IDEA_ORDER = ["single", "count", "cases", "fail"];

// The idea a round leads with: the first of IDEA_ORDER among its steps' ideas.
export const leadIdea = ideas => IDEA_ORDER.find(idea => ideas.includes(idea)) ?? "single";

// A line of facts about a puzzle ("Level 7, 47 cells to go"), the ones
// there are, as words with commas (no dot between, D138), begun with a capital
// whichever comes first.
export function factLine(parts) {
  const line = parts.filter(Boolean).join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

// The library's shelves beside the levels, puzzles started and not finished and
// finished pages from outside the bound book: route words, never shown.
export const STARTED = "started";
export const LOOSE = "loose";

// Which of the 5 naming bands a rated puzzle belongs to (0 = easiest,
// 4 = hardest, above the ceiling, or beyond the engine).
export function nameBand(rating) {
  if (!rating) return 0;
  if (!rating.solved || rating.level >= 9) return 4;
  if (rating.level >= 7) return 3;
  if (rating.level >= 5) return 2;
  if (rating.level >= 3) return 1;
  return 0;
}

// A puzzle's name indices (D102, D150): one index per word list in `sizes`,
// from its canonical id, so a puzzle has one name on every device and in every
// language's words. FNV-1a, 32 bits.
export function nameParts(id, ...sizes) {
  let hash = 0x811c9dc5;
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return sizes.map(size => {
    const i = hash % size;
    hash = Math.floor(hash / size);
    return i;
  });
}

// Whether a round of effort `burden` is at the puzzle's level, above level 1,
// where every round is one option left: a round the puzzle is rated by.
export const levelRound = (burden, level) => level > 1 && burden === level;

// How easy a puzzle's steps are to find beside the other puzzles of its level
// (`searches`, theirs, D60): "easier" in the bottom quartile (at least 75% of
// peers have more search), "harder" in the top quartile (at least 75% have
// less), else null (neutral middle half); null with fewer than four peers.
export function spotting(rating, searches) {
  if (searches.length < 4) return null;
  const more = searches.filter(s => s > rating.search).length;
  const less = searches.filter(s => s < rating.search).length;
  return more * 4 >= searches.length * 3 ? "easier" : less * 4 >= searches.length * 3 ? "harder" : null;
}

// Spoiler-free shape readings from a rating's strip (never reads ideas):
// number of stops (runs of hard rounds), first stop's break-in share (0..1, or
// 1 with no hard rounds), and longest joined chain within a stop.
export function shapeSummary(rating) {
  const strip = rating?.strip ?? [];
  const empty = rating?.givens != null ? 81 - rating.givens : 81;
  let stops = 0, firstStop = 1, placed = 0, inStop = false, chain = 0, run = 0;
  for (const round of strip) {
    if (round.burden > 1) {
      if (!inStop) {
        if (stops === 0) firstStop = empty > 0 ? placed / empty : 0;
        stops += 1;
        inStop = true;
        run = 1;
      } else {
        run = round.joins ? run + 1 : 1;
      }
      if (run > chain) chain = run;
    } else {
      inStop = false;
      run = 0;
    }
    placed += round.placed ?? 0;
  }
  return { stops, firstStop, chain, givens: rating?.givens ?? 81, search: rating?.search ?? Infinity };
}

// A name's ordinal when a library holds more than one puzzle of that name: II,
// III, … in the order they were added, so a name never changes once given.
const ROMAN = [["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];
export function roman(n) {
  let out = "";
  for (const [letters, value] of ROMAN) while (n >= value) { out += letters; n -= value; }
  return out;
}

// A step's conclusions without the removals its own placements make anyway, so
// a headline names what a reader has to do. Drawing knowledge only (who sees
// whom); the conclusions themselves are the engine's.
export function essential(conclusions) {
  const placed = conclusions.filter(f => f.value);
  return conclusions.filter(f => f.value || !placed.some(p =>
    p.cell === f.cell || (p.digit === f.digit && sees(p.cell, f.cell))));
}

// Where a step lives, the desk hint's one place from rung 2 on: a single's or
// split's source, a cover's base houses (a naked set's shared houses), each
// once. Null for a refutation, which keeps the engine's focus.
export function stepPlace(move) {
  if (move.source) return [move.source];
  if (move.kind !== "cover") return null;
  const houses = move.bases[0].kind === "cell" ? move.covers : move.bases;
  return houses.filter((h, i) => houses.findIndex(o => o.kind === h.kind && o.index === h.index) === i);
}

// For pointing and claiming, keep the hint on the base until the answer.
export const lockedBase = move => move.kind === "cover" && move.bases.length === 1 &&
  move.bases[0].kind !== "cell" && move.covers[0].kind !== "cell" ? move.bases[0] : null;

// What to count on the desk's first rung, without naming a digit or place.
export function countingPattern(move) {
  const base = move.bases[0].kind;
  const cover = move.covers[0].kind;
  if (base === "cell") return "naked";
  if (cover === "cell") return "hidden";
  if (move.bases.length === 1) return base === "box" ? "pointing" : "claiming";
  return base === "row" ? "rows" : "columns";
}

// A step's essential conclusions grouped for its headline: by digit ("Remove
// 5 from E3 and F3"), or by cell when that takes fewer groups ("Remove 5 and 8
// from H4"). Each group: { value, digits, cells }, sorted.
export function headlineGroups(move) {
  const group = (by, list) => {
    const groups = new Map();
    for (const fact of essential(move.conclusions)) {
      const id = `${fact.value}:${fact[by]}`;
      if (!groups.has(id)) groups.set(id, { value: fact.value, by: fact[by], list: [] });
      groups.get(id).list.push(fact[list]);
    }
    return [...groups.values()];
  };
  const byDigit = group("digit", "cell");
  const byCell = group("cell", "digit");
  return byCell.length < byDigit.length
    ? byCell.map(g => ({ value: g.value, digits: g.list.sort((a, b) => a - b), cells: [g.by] }))
    : byDigit.map(g => ({ value: g.value, digits: [g.by], cells: g.list }));
}

// A case split whose every option but one fails, the one left being the result
// itself ("B1 is 4 or 8; 8 fails"): its argument is the failing cases. The
// surviving branch, or null.
export function survivor(move) {
  if (move.kind !== "case" || move.source === null) return null;
  const open = move.branches.filter(b => !b.contradiction);
  return open.length === 1 && !open[0].steps.length ? open[0] : null;
}

// The chain a refutation, or a split with one option left, rests on: its
// failing cases' forced steps and contradictions, whatever each assumed. Two
// steps with one key are one argument read from two ends ("B1 = 8 fails" and
// "C1 = 4 fails" both by B4 = 4, C4 = 8). Null for any other step.
export function argumentKey(move) {
  if (move.kind !== "case" || (move.source !== null && !survivor(move))) return null;
  const fact = f => `${f.cell}${f.value ? "=" : "!"}${f.digit}`;
  const chain = b => JSON.stringify([b.steps.map(s => fact(s.fact)).sort(), b.witness]);
  return move.branches.filter(b => b.contradiction).map(chain).sort().join("|");
}

// What a rating (or a profile) says of its puzzle: "solved" at its level,
// "above" the ceiling (limited), or "beyond" the engine, stalled with no step
// of any size (D40), or with no single solution.
export const outcome = rating => (rating.solved ? "solved" : rating.limited ? "above" : "beyond");

// The ideas of the rounds at a rating's level: the steps that crack it (D73).
export const keyIdeas = rating => [...new Set(rating.strip.filter(r => r.burden === rating.level).flatMap(r => r.ideas))];

// Search as shown: whole looks.
export const looks = value => String(Math.round(value));

// The time on a clock: 4:07, or 1:02:07 past an hour.
export function clock(ms) {
  const seconds = Math.floor(ms / 1000);
  const two = n => String(n).padStart(2, "0");
  const [h, m, sec] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

// A change of points with its sign, as printed.
export const signed = n => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;

// A fact and an effort sum in symbols (shared across languages).
export const factPhrase = fact => `${cellName(fact.cell)} ${fact.value ? "=" : "≠"} ${fact.digit}`;
export const effortSum = effort => `${effort.work} + ${effort.span} + ${effort.focus} − 2 = ${effort.burden}`;

// An engine message as a sentence.
export const sentence = text => {
  const s = String(text).trim();
  return s && `${s[0].toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? "" : "."}`;
};

// A refutation read as threads, the mirror of a map's rows: one per option of
// the constraint its case empties, through the layers of facts the case's
// links (from the service) lead along from the assumption to that option's
// removal. `last` is the index of the last step a thread needs (-1 for none):
// threads come in the order a walk completes them. Null for any other case,
// or one whose links the service left out.
export function threads(move) {
  const branch = move.branches?.length === 1 && !move.source && move.branches[0];
  if (!branch?.contradiction || !branch.links?.length) return null;
  const id = f => `${f.cell}:${f.digit}:${f.value}`;
  const preds = new Map();
  for (const l of branch.links) preds.set(id(l.to), [...(preds.get(id(l.to)) ?? []), l.from]);
  const order = new Map(branch.steps.map((s, i) => [id(s.fact), i]));
  const depth = new Map([[id(branch.assumption), 0]]);
  const deep = f => {
    if (!depth.has(id(f))) depth.set(id(f), 1 + Math.max(...preds.get(id(f)).map(deep)));
    return depth.get(id(f));
  };
  const ends = [...new Map(branch.links.filter(l => !l.to.value).map(l => [id(l.to), l.to])).values()];
  return ends.map(end => {
    const seen = new Map();
    const climb = f => { for (const p of preds.get(id(f)) ?? []) if (!seen.has(id(p))) { seen.set(id(p), p); climb(p); } };
    climb(end);
    const layers = [];
    for (const f of seen.values()) (layers[deep(f)] ??= []).push(f);
    return { end, layers: layers.filter(Boolean), last: Math.max(-1, ...[...seen.keys()].map(k => order.get(k) ?? -1)) };
  }).sort((a, b) => a.last - b.last || a.layers.length - b.layers.length);
}

// How many leading layers every thread shares (the assumption at least), said
// once before the threads part; 0 for a single thread, which reads whole.
export function trunk(strands) {
  if (strands.length < 2) return 0;
  const same = (a, b) => a.length === b.length && a.every(f => b.some(g => g.cell === f.cell && g.digit === f.digit && g.value === f.value));
  let n = 0;
  while (strands.every(t => n < t.layers.length && same(t.layers[n], strands[0].layers[n]))) n++;
  return n;
}

// The failing cases of a split with one option left, which carry its argument
// (`survivor`): its rows, its walk and its arrows. Null for any other step.
export const failing = move => (survivor(move) ? move.branches.flatMap((b, i) => (b.contradiction ? [i] : [])) : null);
