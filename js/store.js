// The UI's own state (D48): the library, solves, Knackpunkte's Elo and history,
// Compare's list and settings, in IndexedDB, or in memory for this visit where the
// browser has none. A failure to store never breaks the app: a value that could
// not be written is kept in memory for this visit, and `get` returns it, so a
// later change never builds on an older copy.
//
// The database's version is the stored data's schema (D76): a change to the shape of
// a stored value bumps it, and `upgrade` converts the old values once, so the
// views never read an older shape.

import { ENGINE } from "./text.js";

const DB = "sudoku-reasoner";
const STORE = "kv";
const VERSION = 10;
const unsaved = new Map(); // values the database did not take (or every value, without one)
const tokens = new Map(); // per-key token of the latest set(), so an older write never clears a newer one
let opening = null;
let broken = false; // true when a real IndexedDB failed or blocked on open (never SecurityError)

// Version 2: a rating from before search per round (D67) and the ideas per
// round is dropped, to be rated again; a solve from before notes, verdicts and
// its time (D70, D71) gets them, empty. Version 3: so is a rating from before
// the shape of its solve (each round's cells placed and joins, D127; the keys
// it then carried left the rating in D132, a field no view reads). Version 4:
// a solve's notes in a cell gain their crossed corners (D158), none yet.
// Version 5: the settings lose simple mode (D176), the app's only mode now.
// Version 6 stores nothing new: the writing sound's default lives in
// settings.js. Version 7: Learn is gone (D209), and its progress with it.
// Version 8: Knackpunkte has no evening of five, only the open position.
// Version 9: every answer it keeps is rated, so unrated ones leave its history.
// Version 10: verdicts and legacy Solve preferences (candidates, strict, clock) are gone.
const whole = rating => rating?.strip?.every(round => "looks" in round && "ideas" in round && "placed" in round && "joins" in round) ?? false;
function upgrade(kv, from) {
  kv.delete("learn");
  kv.delete("candidates");
  kv.delete("strict");
  kv.delete("clock");
  if (from >= 7 && from < 9) {
    const game = kv.get("knackpunkte");
    game.onsuccess = () => {
      if (!game.result) return;
      const { evening, current = evening?.current ?? null, history, ...kept } = game.result;
      kv.put({ ...kept, current, history: history.filter(r => r.outcome !== "unrated") }, "knackpunkte");
    };
  }
  kv.openCursor().onsuccess = event => {
    const cursor = event.target.result;
    if (!cursor) return;
    const { key, value } = cursor;
    if (from < 5 && key === "library") {
      const entries = Object.fromEntries(Object.entries(value.entries ?? {}).map(([puzzle, entry]) =>
        [puzzle, whole(entry.rating) ? entry : { ...entry, rating: null }]));
      cursor.update({ ...value, entries, spares: (value.spares ?? []).filter(whole) });
    } else if (from < 5 && key === "compare") {
      cursor.update({ ...value, rows: (value.rows ?? []).map(row => (whole(row.rating) ? row : { ...row, rating: null })) });
    } else if (from < 5 && key === "settings") {
      const { simple, ...kept } = value;
      cursor.update(kept);
    } else if (String(key).startsWith("solve:")) {
      const notes = Object.fromEntries(Object.entries(value.notes ?? {}).map(([cell, { corner = [], centre = [], crossed = [] }]) =>
        [cell, { corner, centre, crossed }]));
      cursor.update({ facts: value.facts ?? [], notes, time: Number.isFinite(value.time) ? value.time : 0 });
    }
    cursor.continue();
  };
}

function open() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  opening ??= new Promise(resolve => {
    let settled = false;
    const finish = db => { if (!settled) { settled = true; resolve(db); } };
    try {
      const request = indexedDB.open(DB, VERSION);
      request.onupgradeneeded = event => {
        if (event.oldVersion < 1) request.result.createObjectStore(STORE);
        else upgrade(request.transaction.objectStore(STORE), event.oldVersion);
      };
      request.onsuccess = () => {
        const db = request.result;
        if (settled) { db.close?.(); return; }
        broken = false;
        db.onversionchange = () => { db.close?.(); opening = null; };
        finish(db);
      };
      request.onerror = () => {
        if (request.error?.name !== "SecurityError") broken = true;
        opening = null;
        finish(null);
      };
      request.onblocked = () => {
        broken = true;
        opening = null;
        finish(null);
      };
    } catch (error) {
      if (error?.name !== "SecurityError") broken = true;
      opening = null;
      finish(null);
    }
  });
  return opening;
}

// The request's result, or `failed` when there is no database or it failed.
const failed = Symbol("failed");
function run(mode, action) {
  return open().then(db => new Promise(resolve => {
    if (!db) return resolve(failed);
    try {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => resolve(failed);
    } catch {
      resolve(failed);
    }
  }));
}

// The stored value, or undefined, on any failure too.
export async function get(key) {
  if (unsaved.has(key)) return unsaved.get(key);
  const stored = await run("readonly", kv => kv.get(key));
  return stored === failed ? undefined : stored;
}

// The stored value, or undefined; rejects when the database cannot be read, for
// a change that must not be written over a value it could not see.
export async function read(key) {
  if (unsaved.has(key)) return unsaved.get(key);
  const stored = await run("readonly", kv => kv.get(key));
  if (stored === failed && (broken || await open())) throw new Error(ENGINE.store);
  return stored === failed ? undefined : stored;
}

export async function set(key, value) {
  const token = Symbol("write");
  unsaved.set(key, value);
  tokens.set(key, token);
  if (await run("readwrite", kv => kv.put(value, key)) !== failed && tokens.get(key) === token) {
    unsaved.delete(key);
    tokens.delete(key);
  }
}
