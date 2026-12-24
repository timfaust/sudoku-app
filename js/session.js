// One open puzzle on the writing desk: owns the engine position stream, play
// record, elapsed time, and wake lock. Selection and tools belong to desk.js.
import { keepAwake } from "./dom.js";
import * as library from "./library.js";
import { digitsOf } from "./geometry.js";
import * as play from "./play.js";
import { puzzleName } from "./text.js";

export function openSession({ puzzle, engine, onRefused }, { render, failed, resetHelp = () => {}, early = false }) {
  const state = {
    history: play.history(),
    board: null, mistakes: [], solved: false, unique: undefined, solvable: undefined, error: null, refused: false,
    next: null, // the engine's next round, { stop } or null while it thinks
    current: false, // whether board and mistakes are the engine's answer for the facts as they are
    rating: null, ratingError: null,
    name: null,
    solvedOn: null,
  };
  let positionCall = null;
  let spent = 0;
  let runFrom = null;
  const time = () => spent + (runFrom === null ? 0 : performance.now() - runFrom);
  const pause = () => { spent = time(); runFrom = null; };
  const run = () => { if (runFrom === null && state.board && !document.hidden && !state.solved) runFrom = performance.now(); };
  let open = true;
  let accepted = false;
  const release = keepAwake();
  const onVisibility = () => {
    if (document.hidden) {
      pause();
      if (state.board) save();
    } else {
      run();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  const facts = () => state.history.sheet.facts;
  const notes = () => state.history.sheet.notes;
  const crossedKey = s => play.crossed(s).map(play.factKey).join();

  function refresh() {
    positionCall?.abort();
    state.next = null;
    state.error = null;
    state.current = false;
    state.solved = false;
    ask(false);
  }

  function recross() {
    if (state.error) return refresh();
    state.next = null;
    if (!positionCall) ask(true);
  }

  function ask(again) {
    const call = positionCall = new AbortController();
    const asked = crossedKey(notes());
    const crossed = play.crossed(notes());
    engine("position", { puzzle, facts: facts(), ...(crossed.length ? { crossed } : {}) }, {
      signal: call.signal,
      onEvent(event) {
        if (event.type === "position") {
          if (again) return;
          accepted = true;
          Object.assign(state, { board: event.board, mistakes: event.mistakes, solved: event.solved, unique: event.unique,
            solvable: event.solvable, current: true });
          if (!state.solved) run();
          else if (runFrom !== null) { pause(); save(); }
          played();
        } else if (asked !== crossedKey(notes())) return;
        else if (event.type === "round") state.next = event;
        else if (event.type === "stop") state.next = { stop: true, limited: event.limited };
        render();
      },
    }).then(() => {
      if (positionCall !== call) return;
      positionCall = null;
      if (open && asked !== crossedKey(notes())) ask(true);
    }, error => {
      if (error.cancelled) return;
      if (positionCall === call) positionCall = null;
      state.error = error.message;
      if (error.refused && !accepted) { state.board = null; state.refused = true; onRefused(puzzle); }
      render();
    });
  }

  function progress() {
    const grid = state.current ? state.board.grid : play.writtenGrid(digitsOf(puzzle), facts());
    const entry = { left: grid.filter(d => !d).length, solved: state.solved, started: play.begun(state.history.sheet) };
    return library.update(stored => library.withPlay(stored, puzzle, entry)).then(stored => {
      const on = stored.entries[puzzle]?.solved ?? null;
      if (open && on !== state.solvedOn) { state.solvedOn = on; render(); }
      return stored;
    });
  }

  let joined = false;
  function played() {
    const saved = progress();
    if (joined) { saved.catch(() => {}); return; }
    joined = true;
    saved.then(async stored => {
      const kept = stored.entries[puzzle]?.rating ?? null;
      if (kept) show(stored, kept);
      const { stored: refreshed } = await library.refresh(engine);
      const current = refreshed.entries[puzzle]?.rating ?? null;
      if (current && current !== kept) show(refreshed, current);
      if (!library.due(current)) return;
      const rating = await library.rate(engine, puzzle);
      show(await library.load(), rating);
    }).catch(error => { if (open && !state.rating) { state.ratingError = error.message; render(); } });
  }

  function show(stored, rating) {
    if (!open) return;
    if (state.rating?.version !== rating.version) state.rating = rating;
    state.name = library.nameIn(stored, puzzle, puzzleName, rating);
    render();
  }

  function openEarly(stored) {
    const entry = stored?.entries[puzzle];
    if (!entry?.rating) return;
    const grid = play.writtenGrid(digitsOf(puzzle), facts());
    state.board = { grid, candidates: Array(81).fill(null) };
    state.solved = Boolean(entry.solved) && grid.every(Boolean);
    if (state.solved) state.solvedOn = entry.solved;
    show(stored, entry.rating);
  }

  function change(next) {
    const before = state.history.sheet;
    state.history = play.commit(state.history, next);
    const added = play.added(before.facts, state.history.sheet.facts);
    settle(before);
    return added;
  }

  function save() {
    library.savePlay(puzzle, { ...state.history.sheet, time: Math.round(time()) });
  }

  const restarts = new WeakMap();
  const snapshot = () => ({ spent: time() });
  function restore(saved) {
    spent = saved.spent;
    runFrom = null;
  }

  function travel(step) {
    const before = state.history.sheet;
    state.history = step(state.history);
    if (before === state.history.sheet) return;
    const fresh = step === play.undo ? before : state.history.sheet;
    if (restarts.has(fresh)) {
      const other = restarts.get(fresh);
      restarts.set(fresh, snapshot());
      restore(other);
    }
    settle(before);
  }

  function settle(before) {
    const now = state.history.sheet;
    if (now === before) return;
    save();
    if (now.facts !== before.facts) {
      resetHelp();
      refresh();
    } else {
      if (crossedKey(now.notes) !== crossedKey(before.notes)) {
        resetHelp();
        recross();
      }
      if (state.board && play.begun(now) !== play.begun(before)) progress().catch(() => {});
    }
    render();
  }

  function restart() {
    const fresh = play.sheet();
    restarts.set(fresh, snapshot());
    restore({ spent: 0 });
    change(fresh);
  }

  const known = early ? library.load().catch(() => null) : null;
  Promise.all([library.loadPlay(puzzle), known]).then(([saved, stored]) => {
    if (!open) return;
    if (saved) {
      state.history = play.history(play.sheet(saved.facts, saved.notes));
      spent = saved.time ?? 0;
    }
    refresh();
    openEarly(stored);
  }, error => { if (open) failed(error); });

  return {
    state, facts, notes, change, travel, restart, time,
    destroy() {
      open = false;
      if (state.board && !state.current) progress().catch(() => {});
      release();
      positionCall?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
      if (runFrom !== null) { pause(); save(); }
    },
  };
}
