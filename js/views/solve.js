// Solve: a plain Sudoku that knows why (APP_CONCEPT.md §4). The player's moves
// are facts; the engine answers for the position (service.position): the board,
// the mistakes (a check), and the next round, which the hint ladder climbs.
// The board shows the engine's candidates, which the player removes, or the
// player's own corner and centre notes, which the engine never reads (D70).
// Ask why asks why a digit does or doesn't go in the selected cell
// (service.ask); so does a click on a candidate in that mode. Each move is
// judged against the easiest steps at the position it was made in (D71):
// Strict says so after every move, and the solved puzzle shows the path.
//
// The time the solve takes runs while the page shows and the puzzle is not
// solved, kept with the sheet; the head shows it on request.
//
// The column reads top to bottom and its controls stay put: what is left, the
// pad with its edits and the check, then help. Help is headed by one button as
// wide as the pad: the ladder itself, its label naming the next rung and, on
// the last, the step it applies. What help says, or the answer to a question,
// follows below it.

import { createBoard } from "../board.js";
import {
  ariaKey, columnFoot, columnHead, h, icon, keepFocus, keyDigit, menuButton, onBackground, onResize, phone, sheetHead, sheetRow, shortcuts, tabBar,
} from "../dom.js";
import { cellName, digitsOf, stepCell } from "../geometry.js";
import * as library from "../library.js";
import { padKeys, padMode } from "../pad.js";
import * as play from "../play.js";
import { simple } from "../settings.js";
import { boardView, fitCard, legend, markStep, markText, stepCard, walkKey, withSelection } from "../step.js";
import * as store from "../store.js";
import { CEILING, pathStrip, renderStrip } from "../strip.js";
import {
  BOARD, IDEAS, NEXT_RUNG, PAD, REGIONS, SOLVE, STEP, applyLabel, askLine, clock, essential, factLine, hintLine, playLine, puzzleName, ratingName,
  sentence, shapeName, stopLine,
} from "../text.js";
import { failure } from "./failure.js";

const SHORTCUTS = () => {
  const { keys: k, shortcuts: s } = SOLVE;
  const { Shift: shift, Control: ctrl } = PAD.keys;
  return [
    [[k.arrows], s.move], [[shift, k.arrows], s.more], [[ctrl, k.click], s.more],
    [["1–9"], s.place], [[shift, "1–9"], s.corner], [[ctrl, "1–9"], s.centre],
    [["?"], s.ask], [["⌫"], s.erase], [["H"], s.hint], [["C"], s.candidates], [["Esc"], s.close],
    [[ctrl, "Z"], s.undo],
  ];
};
const CANDIDATES_KEY = "candidates"; // the engine's candidates (true) or the player's notes, for every puzzle
const STRICT_KEY = "strict"; // whether each move's verdict shows, for every puzzle
const CLOCK_KEY = "clock"; // whether the time shows, for every puzzle
const MODES = ["place", "corner", "centre", "remove", "ask"];
const NOTES = ["corner", "centre"];

export function mountSolve(root, { puzzle, engine, openPuzzle, onRefused, sample }) {
  const givens = digitsOf(puzzle);
  const state = {
    history: play.history(), mode: "place", // what a digit does: place, corner, centre, remove, ask
    selected: givens.indexOf(0), also: [], // the cell in focus, and more selected cells
    board: null, mistakes: [], solved: false, unique: undefined, error: null, refused: false,
    next: null, // the engine's next round, { stop } or null while it thinks
    hint: 0, showMistakes: false, ask: null, ui: { raw: false, walk: null },
    current: false, // whether board and mistakes are the engine's answer for the facts as they are
    candidates: false, // the engine's candidates, or the player's notes (a shown step brings back only its own)
    rating: null, ratingError: null, // the puzzle's rating from the library (library.js), once known, or why not
    name: null, // the puzzle's name (library.names), once rated
    strict: false, verdicts: {}, last: [], // the verdicts on the moves (play.judge), and the last move's facts
    clock: false, // whether the time shows
  };
  let positionCall = null;
  const waiting = []; // moves made before their position's round arrived, judged in turn
  let judging = null;
  // The time since the last move (or since the puzzle opened here), paused
  // while the page is hidden: what each move took.
  let since = performance.now();
  let hiddenAt = null;
  // The solve's time: what was kept, and since when it runs (null: paused,
  // as it is until the first position arrives).
  let spent = 0;
  let runFrom = null;
  const time = () => spent + (runFrom === null ? 0 : performance.now() - runFrom);
  const pause = () => { spent = time(); runFrom = null; };
  const run = () => { if (runFrom === null && !document.hidden && !state.solved) runFrom = performance.now(); };
  // The screen stays on while Solve is open (U5). The browser lets go of the
  // lock whenever the page is hidden, so it is asked for again on return.
  let awake = null;
  let open = true;
  const stayAwake = () => navigator.wakeLock?.request("screen").then(lock => {
    if (open) awake = lock;
    else lock.release();
  }, () => {});
  stayAwake();
  const onVisibility = () => {
    if (document.hidden) {
      hiddenAt = performance.now();
      pause();
      if (state.board) save();
    } else {
      if (hiddenAt !== null) { since += performance.now() - hiddenAt; hiddenAt = null; }
      run();
      stayAwake();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  const ticking = setInterval(() => {
    const shown = statusHost.querySelector(".clock[aria-pressed='true']");
    if (shown) shown.textContent = clock(time());
  }, 1000);

  const boardHost = h("div", { class: "board-host" });
  const legendHost = h("div", { class: "legend", "aria-live": "polite" });
  const statusHost = h("section", { class: "status", "aria-live": "polite" });
  const padHost = h("section", { class: "pad", "aria-label": REGIONS.digits });
  const helpHost = h("section", { class: "help", "aria-live": "polite" });
  const footHost = h("div", { class: "slot" });
  // The phone's bottom bar and its More sheet (D133): the edit row's and the
  // help's buttons, for one hand.
  const tabHost = h("div", { class: "tab-slot" });
  const more = h("div", { class: "menu more-sheet", id: "solve-more", popover: "", "aria-label": SOLVE.more });
  // The board's legend on the phone, opened from More (D134).
  const legendSheet = h("div", { class: "menu more-sheet legend-sheet", id: "solve-legend", popover: "", "aria-label": SOLVE.legend });
  root.replaceChildren(
    h("div", { class: "stage", role: "region", "aria-label": REGIONS.board }, boardHost, legendHost),
    h("div", { class: "side" }, statusHost, padHost, helpHost, footHost, tabHost),
    more, legendSheet,
  );
  phone.addEventListener("change", render);
  shortcuts(SHORTCUTS());
  // A press selects (with Ctrl, Cmd or Shift, one more cell, or one fewer) and a
  // drag selects on; a click in Ask why asks about the candidate under it. A
  // tap on the one cell selected lets it go, as Esc does.
  let placedIn = null; // the cell a digit was last placed in, where the arrows start again
  let letGo = false; // a press on the one cell selected, let go on release unless it drags
  const board = createBoard(boardHost, {
    onPress: (cell, { add }) => {
      letGo = !add && state.selected === cell && !state.also.length;
      if (!letGo) select(cell, add);
    },
    onDrag: cell => { letGo = false; extend(cell); },
    onRelease: (cell, d) => {
      if (state.mode === "ask" && state.candidates && !state.board?.grid[cell]) digit(d);
      else if (letGo && cell === state.selected) deselect();
      letGo = false;
    },
    onCandidate: (cell, d) => { if (state.mode === "ask") digit(d); },
    interactive: true,
  });

  const facts = () => state.history.sheet.facts;
  const notes = () => state.history.sheet.notes;
  const chosen = () => (state.selected === null ? [] : [state.selected, ...state.also]);
  const round = () => (state.next && !state.next.stop ? state.next : null);
  const shownMove = () => (state.hint >= 1 && round() && !state.mistakes.length ? round().moves[0] : null);

  // ---------- engine ----------

  function refresh() {
    positionCall?.abort();
    positionCall = new AbortController();
    state.next = null;
    state.error = null;
    state.current = false;
    engine("position", { puzzle, facts: facts() }, {
      signal: positionCall.signal,
      onEvent(event) {
        if (event.type === "position") {
          Object.assign(state, { board: event.board, mistakes: event.mistakes, solved: event.solved, unique: event.unique, current: true });
          if (!state.solved) run();
          else if (runFrom !== null) { pause(); save(); }
          const verdicts = play.withMistakes(state.verdicts, state.mistakes);
          if (verdicts !== state.verdicts) { state.verdicts = verdicts; save(); }
          played();
        } else if (event.type === "round") state.next = event;
        else if (event.type === "stop") state.next = { stop: true, limited: event.limited };
        render();
      },
    }).catch(error => {
      if (error.cancelled) return;
      state.error = error.message;
      // A refusal before any board is the puzzle's, not a lost engine.
      if (error.refused && !state.board) { state.refused = true; onRefused(puzzle); }
      render();
    });
  }

  // The library keeps how far the player got (library.withPlay). The first
  // time, the puzzle, now accepted by the engine, joins the library, and its
  // rating comes from there, or from the engine when there is none or it is
  // stale (library.due); a stale one stays on show meanwhile.
  function played() {
    const left = state.board.grid.filter(d => !d).length;
    const saved = library.update(stored => library.withPlay(stored, puzzle, { left, solved: state.solved, started: facts().length > 0 }));
    if (joined) { saved.catch(() => {}); return; }
    joined = true;
    const show = (stored, rating) => {
      if (!open) return;
      state.rating = rating;
      state.name = library.nameIn(stored, puzzle, puzzleName, rating);
      render();
    };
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
  let joined = false;

  // A new sheet, or the facts alone. Only a change of facts moves the position,
  // so only it asks the engine again and closes what help says. The facts a
  // move adds are judged at the position before it: with its round, if it has
  // arrived; `helped` when help showed or asked about them.
  function change(next, { helped = false } = {}) {
    const before = state.history.sheet;
    const round = state.next;
    state.history = play.commit(state.history, next);
    const facts = play.added(before.facts, state.history.sheet.facts);
    if (facts.length) judgeMove(facts, before.facts, round, helped || state.hint > 0 || Boolean(state.ask));
    settle(before);
  }

  const changeFacts = (next, how) => change(play.sheet(next, notes()), how);

  function judgeMove(facts, before, round, helped) {
    const now = performance.now();
    const how = { helped, took: Math.round(now - since) };
    since = now;
    state.last = facts.map(play.factKey);
    record(play.judge(facts, round, how));
    if (round) return;
    waiting.push({ facts, before, how });
    if (waiting.length === 1) judgeNext();
  }

  // The round of a waiting move's position, asked for again.
  function judgeNext() {
    const job = waiting[0];
    if (!job || !open) return;
    const call = judging = new AbortController();
    const done = round => {
      if (!open) return;
      waiting.shift();
      if (round) record(play.judge(job.facts, round, job.how));
      judgeNext();
    };
    engine("position", { puzzle, facts: job.before }, { signal: call.signal }).then(events => {
      const last = events.at(-1);
      done(last?.type === "round" ? last : last?.type === "stop" ? { stop: true } : null);
    }, error => { if (!error.cancelled) done(null); });
  }

  function record(verdicts) {
    state.verdicts = play.withMistakes({ ...state.verdicts, ...verdicts }, state.mistakes);
    save();
    render();
  }

  function save() {
    library.savePlay(puzzle, { ...state.history.sheet, verdicts: play.kept(facts(), state.verdicts), time: Math.round(time()) });
  }

  function travel(step) {
    const before = state.history.sheet;
    state.history = step(state.history);
    settle(before);
  }

  function settle(before) {
    const now = state.history.sheet;
    if (now === before) return;
    save();
    if (now.facts !== before.facts) {
      state.hint = 0;
      state.showMistakes = false; // a check is of the facts it saw: stale once they change
      closeAsk();
      state.ui = { raw: false, walk: null };
      refresh();
    }
    render();
  }

  // ---------- input ----------

  // One cell, or with `add` one more (a selected one is let go, unless it is
  // the last).
  function select(cell, add = false) {
    if (state.solved) return;
    const cells = chosen();
    if (!add) state.also = [];
    else if (cells.includes(cell) && cells.length > 1) {
      const rest = cells.filter(c => c !== cell);
      [state.selected, state.also] = [rest[0], rest.slice(1)];
      return focusChanged();
    } else if (!cells.includes(cell) && state.selected !== null) state.also = [state.selected, ...state.also];
    state.selected = cell;
    focusChanged();
  }

  // A cell dragged over, or reached by Shift and an arrow, joins the selection
  // and takes the focus.
  function extend(cell) {
    if (state.solved) return;
    state.also = chosen().filter(c => c !== cell);
    state.selected = cell;
    focusChanged();
  }

  function deselect() {
    state.selected = null;
    state.also = [];
    focusChanged();
  }

  function focusChanged() {
    if (state.ask && (state.ask.cell !== state.selected || state.also.length)) closeAsk();
    render();
  }

  // The selected cells a note can go in: those without a digit.
  const empties = () => chosen().filter(cell => !state.board.grid[cell]);

  function digit(d, mode = state.mode) {
    const cell = state.selected;
    if (cell === null || !state.board || state.solved) return;
    if (NOTES.includes(mode)) {
      if (!empties().length) return;
      showNotes();
      return change(play.sheet(facts(), play.toggleNote(notes(), empties(), mode, d)));
    }
    if (givens[cell] || state.also.length) return; // a digit, a removal or a question is about one cell
    if (mode === "ask") return askAbout(cell, d);
    if (mode === "remove") return state.board.grid[cell] ? undefined : changeFacts(play.toggleMark(facts(), cell, d));
    // The same digit again leaves it: a double tap never erases (Erase does, D93).
    if (state.board.grid[cell] === d) return;
    changeFacts(play.place(facts(), cell, d));
    // Placed, the cell is done and lets go; the arrows start from it again (D99).
    placedIn = cell;
    deselect();
  }

  function hint() {
    if (state.solved) return;
    closeAsk();
    state.hint = Math.min(state.hint + 1, 4);
    render();
  }

  function closeHint() {
    state.hint = 0;
    state.ui = { raw: false, walk: null };
  }

  function closeAsk() {
    state.ask?.controller.abort();
    state.ask = null;
  }

  function closeHelp() {
    closeAsk();
    closeHint();
    state.error = null;
    render();
  }

  // One question about a digit in a cell: in an empty cell, first why it
  // can't go there; if the engine's check says it does go there, why it must.
  // A player's digit is asked about as placed. With the player's notes shown,
  // any digit can be asked about, so the question never tells the candidates.
  function askAbout(cell, d) {
    const placed = state.board.grid[cell];
    if (placed && (placed !== d || !facts().some(f => f.cell === cell && f.value))) return;
    if (!placed && state.candidates && !(state.board.candidates[cell] ?? []).includes(d)) return;
    ask(cell, d, Boolean(placed), !placed);
  }

  function ask(cell, d, value, probing = false) {
    closeAsk();
    closeHint();
    const current = { cell, digit: d, value, probing, events: [], controller: new AbortController() };
    state.ask = current;
    let probeTrue = false;
    engine("ask", { puzzle, facts: facts(), fact: { cell, digit: d, value } }, {
      signal: current.controller.signal,
      onEvent(event) {
        if (state.ask !== current) return;
        if (probing && event.type === "answer" && event.status === "false") { probeTrue = true; return; }
        current.probing = false;
        current.events.push(event);
        render();
      },
    }).then(() => {
      if (probeTrue && state.ask === current && open) ask(cell, d, true);
    }, error => {
      if (!error.cancelled && state.ask === current && open) { current.error = error.message; render(); }
    });
    render();
  }

  function applyStep(move) {
    let next = facts();
    for (const fact of essential(move.conclusions)) {
      next = fact.value ? play.place(next, fact.cell, fact.digit) : [...next, fact];
    }
    changeFacts(next, { helped: true });
  }

  function toggleClock() {
    state.clock = !state.clock;
    store.set(CLOCK_KEY, state.clock);
    render();
  }

  function toggleStrict() {
    state.strict = !state.strict;
    store.set(STRICT_KEY, state.strict);
    render();
  }

  // The engine's candidates or the player's notes; a mode that edits the other
  // gives way to Place.
  function setCandidates(on) {
    if (state.candidates === on) return;
    state.candidates = on;
    if (on && NOTES.includes(state.mode)) state.mode = "place";
    store.set(CANDIDATES_KEY, on);
  }

  function toggleCandidates() {
    setCandidates(!state.candidates);
    render();
  }

  const showNotes = () => setCandidates(false);

  function chooseMode(mode) {
    if (NOTES.includes(mode)) setCandidates(false); // the candidates come on only by their own button (D98)
    state.mode = mode;
    render();
  }

  function restart() {
    state.selected = givens.indexOf(0);
    state.also = [];
    state.showMistakes = false;
    judging?.abort();
    waiting.length = 0;
    Object.assign(state, { verdicts: {}, last: [] });
    spent = 0;
    runFrom = null;
    change(play.sheet());
  }

  // ---------- board ----------

  // With the player's notes, a step shown on the board brings back only the
  // candidates it marks, the rest of the board keeping the notes: a hint never
  // shows more than it says. Several selected cells have no reading aids.
  function view() {
    const out = withSelection(boardView(state.board, givens, BOARD.label), state.solved ? null : state.selected);
    out.bare = phone.matches;
    if (state.also.length && !state.solved) Object.assign(out, { also: new Set(state.also), peers: null, sameDigit: null });
    for (const cell of play.clashes(state.board.grid)) out.shade.set(cell, ["clash"]);
    if (state.showMistakes) for (const m of state.mistakes) out.shade.set(m.cell, ["mistake"]);
    else if (state.strict) for (const m of state.mistakes) if (state.last.includes(play.factKey(m))) out.shade.set(m.cell, ["mistake"]);
    // A candidate already ruled out: the placements that rule it out.
    const asked = state.ask?.events.at(-1);
    if (asked?.status === "decided" && asked.by?.length) {
      out.peers = null;
      for (const b of asked.by) out.shade.set(b.cell, ["by"]);
    }
    const shown = shownStep();
    if (shown) {
      out.peers = null;
      markStep(out, shown.move, { show: shown.show, ui: state.ui });
    }
    if (!state.candidates) {
      const marked = out.candidates.map((digits, cell) => digits?.filter(d => out.marks.has(`${cell}:${d}`)) ?? []);
      // The player's own removals show struck through, among the notes.
      for (const f of facts()) {
        const key = `${f.cell}:${f.digit}`;
        if (f.value || state.board.grid[f.cell] || out.marks.has(key)) continue;
        marked[f.cell] = [...marked[f.cell], f.digit].sort();
        out.marks.set(key, { mark: "struck", idea: null });
      }
      Object.assign(out, { candidates: marked.map(digits => (digits.length ? digits : null)), notes: notes() });
    }
    return out;
  }

  // The step on the board: an answer to "why", or the hint from its second rung.
  function shownStep() {
    const last = state.ask?.events.at(-1);
    if (last?.type === "answer" && last.move) return { move: last.move, show: 4 };
    if (last?.type === "searching" && last.best && state.ask.showBest) return { move: last.best, show: 4 };
    if (state.hint >= 2 && shownMove()) return { move: shownMove(), show: state.hint };
    return null;
  }

  // ---------- side ----------

  // The puzzle's name (as Puzzles names it, D102) over a line of facts, its
  // level and the cells to go; the time on request beside the name.
  function status() {
    const r = state.rating;
    const left = state.board.grid.filter(d => !d).length;
    const said = phone.matches ? headStatus() : null;
    const level = r ? ratingName(r, CEILING, "name") : null;
    const facts = said ? [level ? `${factLine([level])}, ` : null, said] : factLine([level, playLine({ solved: state.solved, played: true, left })]);
    const shown = h("button", { class: "button text clock", type: "button", "aria-pressed": state.clock ? "true" : "false", "data-focus": "clock",
      title: state.clock ? SOLVE.hideTime : SOLVE.showTime, onclick: toggleClock }, state.clock ? clock(time()) : SOLVE.time);
    // The phone's head is its top bar: the menu, the head, the time only
    // while it shows (More switches it), and More once the bottom bar is gone.
    const head = columnHead(state.name ?? SOLVE.title, { aside: phone.matches && !state.clock ? null : shown, facts });
    const out = [phone.matches ? h("div", { class: "phone-head" }, menuButton(), head, state.solved ? moreButton() : null) : head];
    if (state.ratingError) out.push(h("p", { class: "meta" }, SOLVE.unknown(sentence(state.ratingError))));
    if (state.unique === false) out.push(h("p", { class: "meta" }, SOLVE.several));
    if (state.unique === null) out.push(h("p", { class: "meta bad" }, SOLVE.none));
    return out;
  }

  function pad() {
    const counts = Array(10).fill(0);
    state.board.grid.forEach(d => counts[d]++);
    const cell = state.selected;
    const one = !state.also.length;
    const empty = one && cell !== null && !state.board.grid[cell];
    const candidates = empty ? state.board.candidates[cell] ?? [] : [];
    const mine = d => facts().some(f => f.cell === cell && f.digit === d && !f.value);
    const own = one && cell !== null && !empty && facts().some(f => f.cell === cell && f.value);
    const noting = empties();
    // Noting: a key is the note for d, pressed when every selected cell has it.
    // Removing: a key is the selected cell's pencil mark for d. Asking: a key
    // is a question about one of its candidates, or about the player's digit.
    // What is left of each digit shows in every mode, so no key changes.
    const key = d => {
      const left = 9 - counts[d] || null;
      if (NOTES.includes(state.mode)) {
        const pressed = noting.length > 0 && noting.every(c => play.noted(notes(), c, state.mode, d));
        return { label: SOLVE.note(state.mode, d), disabled: !noting.length, pressed, left };
      }
      if (state.mode === "ask") {
        const can = empty ? !state.candidates || candidates.includes(d) : own && state.board.grid[cell] === d;
        return { label: SOLVE.askKey(d, cellName(cell ?? 0)), disabled: !can, left };
      }
      if (state.mode === "place") return { label: SOLVE.place(d), disabled: counts[d] === 9 || !one, left };
      // Shown, a candidate already gone has nothing to remove; hidden, every
      // digit may go, so the keys never tell the candidates (D98).
      const gone = empty && mine(d);
      const live = state.candidates ? candidates.includes(d) : empty;
      return { label: gone ? SOLVE.giveBack(d) : SOLVE.remove(d), disabled: !live && !gone, gone, left };
    };
    const can = { undo: state.history.past.length > 0, redo: state.history.future.length > 0 };
    const modes = padMode(state.mode, chooseMode, MODES, { keyless: [state.candidates ? "corner" : "remove"], chips: false });
    const keys = padKeys({ mode: state.mode, key, onDigit: d => digit(d) });
    // On the phone the edits are the bottom bar's and More's (D133), and
    // Strict's verdict is the head's (D134), so the keys never move.
    if (phone.matches) return [modes, keys];
    return [
      modes,
      keys,
      h("div", { class: "edit" },
        h("button", { class: "button text", type: "button", disabled: !can.undo, "data-focus": "undo redo",
          onclick: () => travel(play.undo) }, SOLVE.undo),
        h("button", { class: "button text", type: "button", disabled: !can.redo, "data-focus": "redo undo",
          onclick: () => travel(play.redo) }, SOLVE.redo),
        h("button", { class: "button text", type: "button", disabled: !play.owns(state.history.sheet, chosen()), "data-focus": "erase undo",
          onclick: () => change(play.erase(state.history.sheet, chosen())) }, SOLVE.erase),
        h("span", { class: "push" }),
        h("button", { class: "button text", type: "button", "aria-pressed": state.candidates ? "true" : "false", "data-focus": "candidates",
          "aria-keyshortcuts": "C", onclick: toggleCandidates }, SOLVE.candidates),
        h("button", { class: "button text", type: "button", "aria-pressed": state.strict ? "true" : "false", "data-focus": "strict",
          title: SOLVE.strictAbout, onclick: toggleStrict }, SOLVE.strict),
        h("button", { type: "button", "data-focus": "check", ...check("button text check") }, SOLVE.check)),
    ];
  }

  // The check, a toggle: its answer colours it once the engine has the facts
  // as they are; a move makes it stale, and it is plain again. `look` is the
  // control's class, a button of the edit row or a row of More.
  function check(look) {
    const n = state.mistakes.length;
    const checked = state.showMistakes && state.current;
    return {
      class: `${look}${checked ? (n ? " bad" : " good") : ""}`, "aria-pressed": String(state.showMistakes),
      title: checked ? SOLVE.mistakes(n) : SOLVE.checkAbout, "aria-label": checked ? SOLVE.checked(n) : SOLVE.check,
      onclick: () => { state.showMistakes = !state.showMistakes; render(); },
    };
  }

  // The ladder button: the next rung, or the step it applies.
  function hintAction() {
    const proven = state.ask?.events.at(-1);
    if (proven?.type === "answer" && proven.status === "proven") {
      return { label: applyLabel(proven.move), key: "↵", run: () => applyStep(proven.move), primary: true };
    }
    if (state.hint === 0) return { label: NEXT_RUNG[0], key: "H", run: hint };
    if (state.mistakes.length) {
      return state.showMistakes ? { label: NEXT_RUNG[0] } : { label: SOLVE.showMistake, run: () => { state.showMistakes = true; render(); } };
    }
    const move = shownMove();
    if (!move) return { label: NEXT_RUNG[Math.min(state.hint, 3)] };
    if (state.hint < 4) return { label: NEXT_RUNG[state.hint], key: "H", run: hint };
    return { label: applyLabel(move), key: "↵", run: () => applyStep(move), primary: true };
  }

  // Help: the ladder button heads it, in the same place in every state; a line
  // below it names what is open (the question, or the hint's idea) and closes
  // it; what help says follows.
  function help() {
    const action = hintAction();
    const button = h("button", { class: `button wide${action.primary ? " primary" : ""}`, type: "button",
      disabled: !action.run, onclick: action.run, "data-focus": "hint close", "aria-keyshortcuts": ariaKey(action.key) },
    h("span", {}, action.label), action.key ? h("kbd", { "aria-hidden": "true" }, action.key) : null);
    // On the phone help is a face of its own, in the pad's place, and its
    // button stands at the foot (D133); the bottom bar's Hint opens it.
    // Its page arrows join the button's row there (fitCard), so a paged card
    // keeps the room of a line.
    const face = (...lines) => (phone.matches ? [...lines, h("div", { class: "help-foot" }, button)] : [button, ...lines]);
    if (state.error) {
      const err = h("p", { class: "bad" }, sentence(state.error));
      return face(phone.matches ? context(err, () => { state.error = null; }) : err);
    }
    if (state.ask) {
      const { cell, digit: d, value, probing } = state.ask;
      const name = cellName(cell);
      const question = probing ? SOLVE.probe(d, name) : value ? SOLVE.whyIs(d, name) : SOLVE.whyNot(d, name);
      return face(context(h("p", { class: "lead" }, question), () => closeAsk()), ...answer());
    }
    if (state.hint) return face(context(hintHead(), closeHint), ...coach());
    if (phone.matches) return [];
    return [button, strictLine() ?? padLine()];
  }

  // Whether help is open, a hint, a question, or an error: on the phone, in the pad's place.
  const helping = () => Boolean(state.hint || state.ask || state.error);

  // Android's Back closes help on the phone before it leaves the page (D133),
  // as it closes the menu and More (popovers) by itself.
  let back = null;
  function watchBack() {
    const want = phone.matches && helping() && !(state.solved && !state.ask) && "CloseWatcher" in globalThis;
    if (want && !back) {
      back = new CloseWatcher();
      back.onclose = () => { back = null; closeHelp(); };
    } else if (!want && back) {
      const watcher = back;
      back = null;
      watcher.destroy();
    }
  }

  // The phone's bottom bar (D133): the edits used while solving, Hint, and More.
  function tabs() {
    const can = { undo: state.history.past.length > 0 };
    return tabBar(REGIONS.tools, [
      { icon: "undo", word: SOLVE.undo, disabled: !can.undo, "data-focus": "undo", onclick: () => travel(play.undo) },
      { icon: "erase", word: SOLVE.erase, disabled: !play.owns(state.history.sheet, chosen()), "data-focus": "erase", onclick: () => change(play.erase(state.history.sheet, chosen())) },
      { icon: "candidates", word: SOLVE.candidates, "aria-pressed": String(state.candidates), "data-focus": "candidates", onclick: toggleCandidates },
      { icon: "hint", word: NEXT_RUNG[0], "aria-pressed": String(helping()), "data-focus": "hint",
        onclick: () => (helping() ? closeHelp() : hint()) },
      { icon: "more", word: SOLVE.more, popovertarget: "solve-more", "data-focus": "more" },
    ]);
  }

  // More: what the phone reaches less often (D133), the edit row's other
  // toggles and actions; its button is the bottom bar's, or the head's once
  // the bar is gone.
  const moreButton = () => h("button", { class: "button text icon", type: "button", popovertarget: "solve-more", "aria-label": SOLVE.more, title: SOLVE.more }, icon("more"));

  // Its rows in groups: reading the board (Check, the legend), the two
  // switches, then going back and forth. Solved, only the time and Restart.
  function moreSheet(marked) {
    const done = run => () => { more.hidePopover(); run(); };
    const solved = state.solved;
    return [
      ...sheetHead(SOLVE.more),
      solved ? null : sheetRow("check", SOLVE.check, check("menu-item check")),
      solved ? null : sheetRow("legend", SOLVE.legend, { disabled: !marked, onclick: done(() => legendSheet.showPopover()) }),
      solved ? null : sheetRow("strict", SOLVE.strict, { "aria-pressed": String(state.strict), title: SOLVE.strictAbout, onclick: toggleStrict, toggle: true, group: true }),
      sheetRow("time", SOLVE.time, { "aria-pressed": String(state.clock), onclick: toggleClock, toggle: true, group: solved }),
      solved ? null : sheetRow("redo", SOLVE.redo, { disabled: !state.history.future.length, onclick: done(() => travel(play.redo)), group: true }),
      sheetRow("restart", SOLVE.restart, { onclick: done(restart), group: solved }),
    ].filter(Boolean);
  }

  // Why the pad has nothing to do, when it has not: no cell, or several where
  // the mode takes one.
  function padLine() {
    if (state.selected === null) return h("p", { class: "meta" }, PAD.pickCell);
    if (state.also.length && !NOTES.includes(state.mode)) return h("p", { class: "meta" }, SOLVE.oneCell);
    return null;
  }

  // Strict: the last move's verdict, in the player's words (D68, D71). A move
  // that was not one of the easiest steps may be a harder step or a guess;
  // Ask why takes it back and asks, at the position it was made in.
  // The last move's verdict while Strict is on, or null.
  function lastVerdict() {
    const key = state.last[0];
    const v = key && state.verdicts[key];
    return state.strict && v && facts().some(f => play.factKey(f) === key) ? v : null;
  }

  // "Why?" after a verdict that found an easier step: while the move is the
  // last one, so undoing it asks about it.
  function askWhyButton() {
    const top = state.history.past.at(-1);
    const undoable = top && play.added(top.facts, facts()).some(f => play.factKey(f) === state.last[0]);
    return undoable ? h("button", { class: "link quiet", type: "button", "data-focus": "ask-last hint", onclick: askLast }, SOLVE.askWhy) : null;
  }

  function strictLine() {
    const v = lastVerdict();
    if (!v) return null;
    if (v.status === "pending") return h("p", { class: "searching" }, SOLVE.checking);
    if (v.status === "wrong") return h("p", { class: "help-line" }, SOLVE.wrong);
    if (v.status === "easiest") {
      return h("p", {}, h("span", { class: `idea tone-${v.idea}` }, SOLVE.easiest(IDEAS[v.idea].name)));
    }
    return h("p", { class: "help-line" }, v.easiest === null ? SOLVE.notFound : SOLVE.notEasiest, askWhyButton());
  }

  // On the phone what the board just said stands in the head's line of facts,
  // in place of the cells to go, so nothing under the board moves for it
  // (D134): the last move's verdict, a digit twice in a house, the check's
  // answer; short, in their colours.
  function headStatus() {
    if (state.solved) return null;
    const v = lastVerdict();
    if (v?.status === "pending") return h("span", { class: "said searching" }, SOLVE.said.checking);
    if (v?.status === "wrong") return h("span", { class: "said bad" }, SOLVE.said.wrong);
    if (v?.status === "easiest") return h("span", { class: "said good" }, SOLVE.said.easiest);
    if (v) return h("span", { class: "said" }, v.easiest === null ? SOLVE.said.notFound : SOLVE.said.notEasiest, " ", askWhyButton());
    if (play.clashes(state.board.grid).size) return h("span", { class: "said bad" }, SOLVE.said.twice);
    if (state.showMistakes && state.current) {
      const n = state.mistakes.length;
      return h("span", { class: `said ${n ? "bad" : "good"}` }, SOLVE.mistakes(n));
    }
    return null;
  }

  function askLast() {
    const [cell, digit, value] = state.last[0].split(":").map(Number);
    travel(play.undo);
    ask(cell, digit, Boolean(value));
  }

  // What help shows and its Close; on the phone Close is a cross, so the
  // line keeps its room for what it names (D134).
  function context(what, close) {
    const onclick = () => { close(); render(); };
    if (phone.matches) {
      return h("div", { class: "context" }, what, h("button", { class: "button text icon closer", type: "button", "data-focus": "close hint",
        "aria-keyshortcuts": "Escape", "aria-label": SOLVE.close, title: SOLVE.close, onclick }, icon("close")));
    }
    return h("div", { class: "context" }, what, h("span", { class: "closer" },
      h("button", { class: "link quiet", type: "button", "data-focus": "close hint", "aria-keyshortcuts": "Escape", onclick }, SOLVE.close),
      h("kbd", { "aria-hidden": "true" }, "Esc")));
  }

  // The hint's head, beside Close: its idea (with its shape once the step
  // shows), or why there is no hint.
  function hintHead() {
    if (state.mistakes.length) return h("p", { class: "help-line" }, SOLVE.wrongDigit);
    if (!state.next) return h("p", { class: "searching" }, SOLVE.looking);
    if (state.next.stop) {
      return h("p", { class: "help-line" }, stopLine(state.next.limited));
    }
    const move = shownMove();
    const shape = state.hint >= 4 ? shapeName(move) : null;
    // On the phone one name: the step's own once it shows, its idea's dot
    // still saying which idea (D134).
    if (phone.matches) return h("span", { class: `idea tone-${move.idea}` }, shape ?? IDEAS[move.idea].name);
    return h("span", { class: `idea tone-${move.idea}` }, STEP.idea(IDEAS[move.idea].name, shape));
  }

  function coach() {
    const move = state.mistakes.length || !round() ? null : shownMove();
    if (!move) return [];
    // The ladder button already names the step and the head its idea, so the
    // card leaves them out; Solve speaks in the player's words, without the
    // numbers (D68).
    if (state.hint >= 4) return [stepCard(move, state.ui, render, { title: false, figures: false, meta: false, details: !simple() })];
    return [h("p", { class: "help-line" }, hintLine(move, state.hint))];
  }

  function answer() {
    const ask = state.ask;
    const out = [];
    const last = ask.events.at(-1);
    if (ask.error) out.push(h("p", { class: "bad" }, sentence(ask.error)));
    else if (!last) out.push(h("p", { class: "searching" }, SOLVE.lookingAsk));
    else if (last.type === "searching") {
      out.push(h("p", { class: `searching${ask.stopped ? " done" : ""}` }, last.best ? SOLVE.proves(ask.stopped) : SOLVE.notYet(ask.stopped)));
      if (last.best && ask.showBest) out.push(stepCard(last.best, state.ui, render, { figures: false, details: !simple() }));
      out.push(h("div", { class: "row" },
        last.best ? h("button", { class: "button", type: "button", "data-focus": "show-best close",
          onclick: () => { ask.showBest = !ask.showBest; render(); } },
          ask.showBest ? SOLVE.hideStep : SOLVE.showStep) : null,
        ask.stopped ? null : h("button", { class: "button", type: "button", "data-focus": "stop show-best close",
          onclick: () => { ask.stopped = true; ask.controller.abort(); render(); } }, SOLVE.stopSearching)));
    } else if (last.status === "proven") {
      // The ladder button applies it, so the card leaves out its headline.
      out.push(stepCard(last.move, state.ui, render, { title: false, figures: false, details: !simple() }));
    } else {
      out.push(h("p", { class: "help-line" }, askLine(last.status, ask, last.by)));
    }
    if (state.mistakes.length) out.push(h("p", { class: "faint" }, SOLVE.leavesOut));
    return out;
  }

  // Solved, under the puzzle's head (its facts say so): the puzzle's strip,
  // its level on the line, each bar a way into that round in Analyse, and the
  // player's path; at the foot, where to go next.
  function finished() {
    const rating = state.rating;
    const r = rating?.solved ? rating : null;
    const anotherTo = { href: r ? `#puzzles/${r.level}` : "#puzzles", "data-focus": "another" };
    const strip = h("div", { class: "strip-host" });
    if (rating) {
      renderStrip(strip, { rounds: rating.strip, ceiling: CEILING, level: rating.level, final: true, limited: rating.limited, current: null,
        onSelect: simple() ? null : index => { location.hash = `#analyse/${puzzle}/${index}`; } });
    }
    // The player's path beneath the puzzle's strip, once any move was judged.
    const moves = play.path(facts(), state.verdicts);
    const easiest = moves.filter(m => m.status === "easiest");
    const helped = easiest.filter(m => m.helped).length;
    const total = time();
    const said = SOLVE.path(easiest.length - helped, helped, moves.length, total);
    const yours = moves.some(m => m.status !== "pending") ? [pathStrip(moves, said, r?.level), h("p", { class: "meta" }, said)] : [];
    return {
      panel: h("div", { class: "done-panel" }, rating ? strip : null, ...yours),
      foot: columnFoot([],
        simple() ? h("a", { class: "button wide primary", ...anotherTo }, SOLVE.another(r?.level))
          : h("a", { class: "button wide primary", href: `#analyse/${puzzle}`, "data-focus": "how-hard" }, SOLVE.howHard),
        // On the phone Restart is under More once solved (D133), so the foot keeps one row.
        [simple() ? null : { icon: "puzzles", word: SOLVE.another(r?.level), ...anotherTo },
          phone.matches ? null : { icon: "restart", word: SOLVE.again, "data-focus": "again", onclick: restart }]),
    };
  }

  // ---------- render ----------

  function render() {
    keepFocus(draw);
  }

  function draw() {
    if (!state.board) {
      if (state.error) root.replaceChildren(failure(state.error, { openPuzzle, back: state.refused ? sample : null }));
      return;
    }
    const shown = view();
    const small = phone.matches;
    board.render(shown);
    const rule = [...shown.shade.values()].some(roles => roles.includes("by") || roles.includes("clash"));
    const keys = shown.idea || state.showMistakes || rule ? legend(shown) : [];
    // On the phone the words carry the marks and the legend waits under More (D134).
    legendHost.replaceChildren(...(small ? [] : keys));
    if (!small) {
      if (more.matches(":popover-open")) more.hidePopover();
      if (legendSheet.matches(":popover-open")) legendSheet.hidePopover();
    }
    legendSheet.replaceChildren(...sheetHead(SOLVE.legend), ...keys);
    const done = state.solved && !state.ask;
    more.replaceChildren(...moreSheet(keys.length > 0));
    if (done) {
      // Solved, the phone's bottom bar goes (nothing in it applies) and the
      // panel stands under the board (D133).
      const { panel, foot } = finished();
      statusHost.replaceChildren(...status(), small ? "" : panel);
      padHost.replaceChildren();
      helpHost.replaceChildren();
      footHost.replaceChildren(small ? panel : "", foot);
      tabHost.replaceChildren();
      watchBack();
      return;
    }
    footHost.replaceChildren();
    statusHost.replaceChildren(...status());
    padHost.replaceChildren(...(small && helping() ? [] : pad().filter(Boolean)));
    helpHost.replaceChildren(...help().filter(Boolean));
    tabHost.replaceChildren(small ? tabs() : "");
    if (small) {
      markText(helpHost, shown);
      fitCard(helpHost, state.ui, render, helpHost, helpHost.querySelector(".help-foot"));
    }
    else fitCard(helpHost, state.ui, render);
    watchBack();
  }

  function onKey(event) {
    if (event.target instanceof Element && event.target.closest("input, textarea, select, dialog")) return;
    const k = event.key;
    const mod = event.ctrlKey || event.metaKey;
    const shown = shownStep();
    const editing = Boolean(state.board) && !state.solved;
    const onInteractive = event.target instanceof Element && Boolean(event.target.closest("button, a, summary"));
    if (shown && walkKey(event, shown.move, state.ui)) render();
    else if (editing && mod && k.toLowerCase() === "z") travel(event.shiftKey ? play.redo : play.undo);
    else if (editing && mod && k.toLowerCase() === "y") travel(play.redo);
    else if (editing && !event.altKey && keyDigit(event) !== null) {
      // Ctrl a centre note; Shift a corner note, or a removal while the board
      // shows the engine's candidates.
      digit(keyDigit(event), mod ? "centre" : event.shiftKey ? (state.candidates ? "remove" : "corner") : state.mode);
    } else if (mod || event.altKey) return;
    else if (editing && k === "?") chooseMode(state.mode === "ask" ? "place" : "ask");
    else if (editing && k.startsWith("Arrow")) {
      const to = stepCell(state.selected ?? placedIn ?? 40, k);
      if (to === null) return;
      if (event.shiftKey) extend(to);
      else select(to);
    } else if (editing && (k === "Backspace" || k === "Delete")) change(play.erase(state.history.sheet, chosen()));
    else if (editing && (k === "h" || k === "H")) hint();
    else if (editing && (k === "c" || k === "C")) toggleCandidates();
    else if (k === "Enter" && hintAction().primary && !onInteractive) hintAction().run?.();
    else if (k === "Escape") {
      // What is open closes first; then the selection is let go.
      if (helping()) closeHelp(); else deselect();
    }
    else return;
    event.preventDefault();
  }
  document.addEventListener("keydown", onKey);
  // A press on the bare background lets the selection go (D99).
  const offBackground = onBackground(() => { if (state.selected !== null) deselect(); });
  const offResize = onResize(() => { if (state.board) render(); });

  Promise.all([library.loadPlay(puzzle), store.get(CANDIDATES_KEY), store.get(STRICT_KEY), store.get(CLOCK_KEY)]).then(([saved, candidates, strict, shown]) => {
    if (!open) return;
    if (saved) {
      state.history = play.history(play.sheet(saved.facts, saved.notes));
      state.verdicts = saved.verdicts;
      spent = saved.time;
    }
    if (shown === true) state.clock = true;
    if (candidates === true) state.candidates = true;
    if (strict === true) state.strict = true;
    refresh();
  }, error => { if (open) root.replaceChildren(failure(error.message, { openPuzzle, title: SOLVE.failed })); });

  return {
    show() {},
    destroy() {
      open = false;
      awake?.release();
      positionCall?.abort();
      judging?.abort();
      waiting.length = 0;
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(ticking);
      if (runFrom !== null) { pause(); save(); }
      closeAsk();
      document.removeEventListener("keydown", onKey);
      phone.removeEventListener("change", render);
      back?.destroy();
      offBackground();
      offResize();
    },
  };
}
