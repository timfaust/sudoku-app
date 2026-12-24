// The library (APP_CONCEPT.md §4, D64, D77, D79): every puzzle the player made
// or opened, and the current shipped starter set, with its rating
// (service.rating) and how far the player got with it, and their play on it
// (Solve's sheet), in the browser's store.
//
// Stored: { entries: { [puzzle]: entry }, spares: [rating] }. An entry is
// { puzzle, source, added, rating, played, left, solved }: source "made",
// "opened", "starter" or "daily", a leaf with its date and grade; rating null until the engine has rated it; played the
// time a started position was recorded, left its cells to go then, solved
// when first finished. Spares are puzzles a nonwinning climb stood on
// (service.generate): rated puzzles of their own level, kept to be made at
// once. A rating of another version than the engine's (service.version) is
// stale: it stays on show until the puzzle is rated again (APP_CONCEPT.md §6).
// The pure functions are tested without a browser.

import { nameBand } from "./reading.js";
import * as store from "./store.js";

const KEY = "library";
export const SPARES = 3; // per level

export const emptyLibrary = () => ({ entries: {}, spares: [] });

export const entries = stored => Object.values(stored.entries);

export const starters = stored => entries(stored).filter(e => e.source === "starter");

// The leaves of the Sudoku of the day the library holds (daily.js).
export const leaves = stored => entries(stored).filter(e => e.source === "daily");

export const status = entry => (entry.solved ? "solved" : entry.played ? "playing" : "new");

// A level's puzzles, easiest to find first (D60). Playing never moves one: a
// solved page keeps its place in the book (D207).
export const atLevel = (all, level) => all.filter(e => e.rating?.level === level && e.rating.solved)
  .sort((a, b) => a.rating.search - b.rating.search);

// The puzzle to offer once `puzzle` is solved: the next one on its level still
// to play, starting over at the front, or null.
export function nextAt(all, level, puzzle) {
  const found = atLevel(all, level);
  const at = found.findIndex(e => e.puzzle === puzzle);
  return [...found.slice(at + 1), ...found.slice(0, Math.max(0, at))].find(e => !e.solved) ?? null;
}

// Puzzles started and not finished, the latest first.
export const playing = all => all.filter(e => status(e) === "playing").sort((a, b) => b.played - a.played);

// The page the player left unfinished, the latest one, or null: where the app
// opens. A solved page begun again counts. A leaf of the day counts on its own
// `date` only, so an old one waits in the book and never hides today's.
export const unfinished = (all, date) => all
  .filter(e => e.played && (!e.solved || e.left > 0) && (e.source !== "daily" || e.date === date))
  .sort((a, b) => b.played - a.played)[0] ?? null;

// Finished pages without a place in the bound book, the latest first: leaves of
// the day and the player's own puzzles.
export const loose = all => all.filter(e => e.source !== "starter" && e.solved).sort((a, b) => b.solved - a.solved);

// Each rated puzzle's name (D102), the one every mode shows: `name(id,
// ordinal, band)` (text.puzzleName) from its canonical id and difficulty band,
// numbered among the library's puzzles of that name in the order they were
// added (1 for the first), so a name never changes once given. A leaf of the
// Sudoku of the day goes by its date (`name.leaf`). A Map from puzzle to name.
export function names(all, name) {
  const seen = new Map();
  const out = new Map();
  for (const entry of [...all].sort((a, b) => a.added - b.added || (a.puzzle < b.puzzle ? -1 : 1))) {
    if (entry.source === "daily") {
      out.set(entry.puzzle, name.leaf(entry.date));
      continue;
    }
    if (!entry.rating) continue;
    const band = nameBand(entry.rating);
    const plain = name(entry.rating.id, 1, band);
    seen.set(plain, (seen.get(plain) ?? 0) + 1);
    out.set(entry.puzzle, name(entry.rating.id, seen.get(plain), band));
  }
  return out;
}

// A puzzle's name from the stored library, else from `rating` against the
// library's existing names (a puzzle the library does not hold yet); null
// without either.
export function nameIn(stored, puzzle, name, rating = null) {
  const all = entries(stored);
  const map = names(all, name);
  if (map.has(puzzle)) return map.get(puzzle);
  if (!rating?.id) return null;
  const band = nameBand(rating);
  const plain = name(rating.id, 1, band);
  const count = all.filter(e => e.source !== "daily" && e.rating && name(e.rating.id, 1, nameBand(e.rating)) === plain).length;
  return name(rating.id, count + 1, band);
}

export const solvedLevels = all => new Set(all.filter(e => e.solved && e.rating).map(e => e.rating.level));

// ---------- changes, each a new stored library ----------

export function withEntry(stored, puzzle, change, now = Date.now()) {
  const before = stored.entries[puzzle] ?? { puzzle, source: "opened", added: now, rating: null, played: null, left: null, solved: null };
  return { ...stored, entries: { ...stored.entries, [puzzle]: { ...before, ...change } } };
}

// The player's play on a puzzle: its cells to go, and whether anything is
// entered (`started`); nothing entered makes it new again. Once solved, a
// puzzle stays solved.
export function withPlay(stored, puzzle, { left, solved, started }, now = Date.now()) {
  const before = stored.entries[puzzle];
  return withEntry(stored, puzzle, { played: started ? now : null, left, solved: before?.solved ?? (solved ? now : null) }, now);
}

// A rating for the spares, unless the library or the spares hold that puzzle
// already (by canonical id), or its level has enough.
export function withSpare(stored, rating) {
  const ids = new Set([...entries(stored).flatMap(e => (e.rating ? [e.rating.id] : [])), ...stored.spares.map(r => r.id)]);
  if (ids.has(rating.id) || stored.spares.filter(r => r.level === rating.level).length >= SPARES) return stored;
  return { ...stored, spares: [...stored.spares, rating] };
}

// The first spare of `level` matching `version` (if given), made a puzzle of
// the library: [stored, rating or null].
export function takeSpare(stored, level, now = Date.now(), version = null) {
  const rating = stored.spares.find(r => r.level === level && !stale(r, version));
  if (!rating) return [stored, null];
  const rest = { ...stored, spares: stored.spares.filter(r => r !== rating) };
  return [withEntry(rest, rating.puzzle, { source: "made", added: now, rating }, now), rating];
}

// The shipped collection owns starter membership. Personal puzzles, progress
// on the current grids, and retired starters the player started or finished
// come from the browser (retired played pages survive as loose opened pages).
export function withStarter(stored, ratings, version = null) {
  const shipped = new Set(ratings.map(r => r.puzzle));
  const all = {};
  for (const [puzzle, entry] of Object.entries(stored.entries)) {
    if (entry.source !== "starter") {
      all[puzzle] = entry;
    } else if (!shipped.has(puzzle) && (entry.played || entry.solved)) {
      const added = entry.added || (entry.played && entry.solved ? Math.min(entry.played, entry.solved) : (entry.played || entry.solved));
      all[puzzle] = { ...entry, source: "opened", added };
    }
  }
  for (const rating of ratings) {
    const { puzzle } = rating;
    const saved = stored.entries[puzzle];
    all[puzzle] = {
      puzzle, source: "starter", added: 0, rating: stale(rating, version) ? saved?.rating ?? rating : rating,
      played: saved?.played ?? null, left: saved?.left ?? null, solved: saved?.solved ?? null,
    };
  }
  return { ...stored, entries: all };
}

// A rating made by another version of the rating code than `version`; none
// is stale while the version is unknown.
export const stale = (rating, version) => Boolean(rating && version && rating.version !== version);

// The library at `version`: a stale rating the starter set has at that version
// is replaced by it, and stale spares are dropped. The other stale ratings stay
// until rated again.
export function withVersion(stored, version, ratings = []) {
  const shipped = new Map(ratings.filter(r => r.version === version).map(r => [r.puzzle, r]));
  const entries = Object.fromEntries(Object.entries(stored.entries).map(([puzzle, entry]) =>
    [puzzle, (!entry.rating || stale(entry.rating, version)) && shipped.has(puzzle) ? { ...entry, rating: shipped.get(puzzle) } : entry]));
  return { ...stored, entries, spares: stored.spares.filter(r => !stale(r, version)) };
}

// ---------- the store ----------

let writing = Promise.resolve();

// The starter set's ratings (data/starter.json, built by calibration.curate),
// or null when they cannot be fetched; fetched once they could be.
let starter = null;
export const shipped = async () => (await starterSet()) ?? [];
function starterSet() {
  starter ??= fetch(new URL("./data/starter.json", document.baseURI))
    .then(response => (response.ok ? response.json() : null))
    .then(data => data?.puzzles ?? null, () => null)
    .then(ratings => { if (!ratings) starter = null; return ratings; });
  return starter;
}

// A screen opened immediately after an edit needs the queued progress too.
export function load() {
  return writing.then(readLibrary, readLibrary);
}

async function readLibrary() {
  const [saved, ratings] = await Promise.all([store.read(KEY), starterSet()]);
  const stored = saved ?? emptyLibrary();
  return ratings?.length ? withStarter(stored, ratings, known) : stored;
}

// The rating code's version (service.version): asked once per visit, then the
// version of the latest rating the engine gave (fresh), since the local
// server's engine can change under an open page; null when the engine cannot
// say (asked again next time).
let current = null;
let known = null; // the version, once it is
export function version(engine) {
  current ??= engine("version", {}).then(events => (known ??= events.at(-1).version), () => { current = null; return null; });
  return current;
}

// A rating the engine has just given: its version is the engine's.
export function fresh(found) {
  if (known && found.version !== known) rating.clear();
  known = found.version;
  current = Promise.resolve(known);
  return found;
}

// Whether a puzzle is to be rated (again): no rating yet, or a stale one by
// the version last known.
export const due = rating => !rating || stale(rating, known);

// The library brought to the engine's version (withVersion), stored when that
// changes it: resolves with the library and the version.
export async function refresh(engine) {
  const [stored, at] = await Promise.all([load(), version(engine)]);
  const old = entries(stored).some(e => !e.rating || stale(e.rating, at)) || stored.spares.some(r => stale(r, at));
  if (!old) return { stored, version: at };
  const ratings = (await starterSet()) ?? [];
  return { stored: await update(library => withVersion(library, at, ratings)), version: at };
}

// Change the stored library; changes run one after another, so none is lost,
// and a change is never written over a library the store could not read.
export function update(change) {
  writing = writing.catch(() => {}).then(async () => {
    const next = change(await readLibrary());
    // Keep progress and engine overrides. Untouched starters live in the bundle.
    const shipped = new Set(await starter);
    const personal = Object.entries(next.entries).filter(([, e]) =>
      e.source !== "starter" || e.played || e.solved || !shipped.has(e.rating));
    await store.set(KEY, { ...next, entries: Object.fromEntries(personal) });
    return next;
  });
  return writing;
}

// The player's play on a puzzle, kept by Desk: { facts, notes, time }
// (play.js), or undefined before the first move. Loading rejects when the store
// cannot be read, so a sheet it could not see is never saved over.
const playKey = puzzle => `solve:${puzzle}`;
export const loadPlay = puzzle => store.read(playKey(puzzle));
export const savePlay = (puzzle, play) => store.set(playKey(puzzle), play);

// A puzzle's rating from the engine (service.rate), once per visit, stored in
// its entry: resolves with the rating.
const rating = new Map();
export function rate(engine, puzzle) {
  if (!rating.has(puzzle)) {
    rating.set(puzzle, engine("rate", { puzzle }).then(async events => {
      const found = fresh(events.at(-1).rating);
      unrated.delete(puzzle);
      await update(stored => withEntry(stored, puzzle, { rating: found }));
      return found;
    }).catch(error => { rating.delete(puzzle); throw error; }));
  }
  return rating.get(puzzle);
}

// Rating in the background (D101): once the library follows the engine's
// version, every puzzle whose rating is due is rated, one at a time, whichever
// screen is shown; a stale rating stays on show meanwhile. `onRated` hears the
// library after each. One the engine fails to rate keeps why in `unrated`, and
// the others go on. Each run tries a puzzle once.
export const unrated = new Map(); // puzzle -> why it could not be rated
const listeners = new Set();
let running = null;
export function rateDue(engine) {
  running ??= (async () => {
    unrated.clear();
    let { stored } = await refresh(engine);
    const tried = new Set();
    for (const tell of listeners) tell(stored);
    for (let next; (next = entries(stored).find(e => due(e.rating) && !tried.has(e.puzzle)));) {
      tried.add(next.puzzle);
      await rate(engine, next.puzzle).catch(error => { unrated.set(next.puzzle, error.message); });
      stored = await load();
      for (const tell of listeners) tell(stored);
    }
  })().catch(() => {}).finally(() => { running = null; });
  return running;
}

// Hear the library each time the background rating changes it; returns the
// function that stops it.
export function onRated(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
