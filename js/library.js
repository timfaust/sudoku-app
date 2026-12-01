// The library (APP_CONCEPT.md §4, D64, D77, D79): every puzzle the player made
// or opened, and the starter set the app adds on first start, with its rating
// (service.rating) and how far the player got with it, and their play on it
// (Solve's sheet), in the browser's store.
//
// Stored: { entries: { [puzzle]: entry }, spares: [rating] }. An entry is
// { puzzle, source, added, rating, played, left, solved }: source "made",
// "opened" or "starter"; rating null until the engine has rated it; played the
// last time it was solved at, left its cells to go then, solved when it was
// finished. Spares are puzzles a climb stood on below the level it was making
// (service.generate): rated puzzles of their own level, kept to be made at
// once. A rating of another version than the engine's (service.version) is
// stale: it stays on show until the puzzle is rated again (APP_CONCEPT.md §4).
// The pure functions are tested without a browser.

import * as store from "./store.js";

const KEY = "library";
export const SPARES = 3; // per level

export const emptyLibrary = () => ({ entries: {}, spares: [] });

export const entries = stored => Object.values(stored.entries);

export const status = entry => (entry.solved ? "solved" : entry.played ? "playing" : "new");

// A level's puzzles: the ones to play, easiest to find first (D60), then the
// solved ones.
export function atLevel(all, level) {
  const order = { playing: 0, new: 0, solved: 1 };
  return all.filter(e => e.rating?.level === level && e.rating.solved)
    .sort((a, b) => order[status(a)] - order[status(b)] || a.rating.search - b.rating.search);
}

// Puzzles started and not finished, the latest first.
export const playing = all => all.filter(e => status(e) === "playing").sort((a, b) => b.played - a.played);

// Each rated puzzle's name (D102), the one every mode shows: `name(id,
// ordinal)` (text.puzzleName) from its canonical id, numbered among the
// library's puzzles of that name in the order they were added (1 for the
// first), so a name never changes once given. A Map from puzzle to name.
export function names(all, name) {
  const seen = new Map();
  const out = new Map();
  for (const entry of [...all].sort((a, b) => a.added - b.added || (a.puzzle < b.puzzle ? -1 : 1))) {
    if (!entry.rating) continue;
    const plain = name(entry.rating.id);
    seen.set(plain, (seen.get(plain) ?? 0) + 1);
    out.set(entry.puzzle, name(entry.rating.id, seen.get(plain)));
  }
  return out;
}

// A puzzle's name from the stored library, else from `rating` alone (a puzzle
// the library does not hold yet); null without either.
export const nameIn = (stored, puzzle, name, rating = null) =>
  names(entries(stored), name).get(puzzle) ?? (rating?.id ? name(rating.id) : null);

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

// The starter set's ratings (data/starter.json, built by calibration.starter)
// as puzzles of the library, rated, beside any it holds already.
export function withStarter(stored, ratings, now = Date.now()) {
  return ratings.reduce((next, rating) => (next.entries[rating.puzzle] ? next
    : withEntry(next, rating.puzzle, { source: "starter", added: now, rating }, now)), stored);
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
    [puzzle, stale(entry.rating, version) && shipped.has(puzzle) ? { ...entry, rating: shipped.get(puzzle) } : entry]));
  return { ...stored, entries, spares: stored.spares.filter(r => !stale(r, version)) };
}

// ---------- the store ----------

let writing = Promise.resolve();

// The starter set's ratings (data/starter.json, built by calibration.starter),
// or null when they cannot be fetched; fetched once they could be.
let starter = null;
function starterSet() {
  starter ??= fetch(new URL("./data/starter.json", document.baseURI))
    .then(response => (response.ok ? response.json() : null))
    .then(data => data?.puzzles ?? null, () => null)
    .then(ratings => { if (!ratings) starter = null; return ratings; });
  return starter;
}

// The library. On first start the store holds none yet: then the starter set,
// stored once it could be fetched (else asked for again next time).
export async function load() {
  const stored = await store.read(KEY);
  if (stored) return stored;
  return (await starterSet()) ? update(library => library) : emptyLibrary();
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
  const old = entries(stored).some(e => stale(e.rating, at)) || stored.spares.some(r => stale(r, at));
  if (!old) return { stored, version: at };
  const ratings = (await starterSet()) ?? [];
  return { stored: await update(library => withVersion(library, at, ratings)), version: at };
}

// Change the stored library; changes run one after another, so none is lost,
// and a change is never written over a library the store could not read. The
// first change, whichever screen makes it, starts from the starter set.
export function update(change) {
  writing = writing.catch(() => {}).then(async () => {
    const next = change((await store.read(KEY)) ?? withStarter(emptyLibrary(), (await starterSet()) ?? []));
    await store.set(KEY, next);
    return next;
  });
  return writing;
}

// The player's play on a puzzle, kept by Solve: { facts, notes, verdicts, time }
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
