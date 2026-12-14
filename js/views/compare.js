// Compare: many puzzles side by side, rated by the engine (APP_CONCEPT.md §4,
// D72). Puzzles are pasted, one per line, or come from Analyse; each is rated
// (service.rate, a few at once) and listed with the shape of its solve and the profile's
// numbers, in the order picked: as added, by level then search (the profile's
// own order, D60), by search or by givens. The board shows the puzzle in focus
// with a caption. A twin (service.twin) is the puzzle under a random symmetry,
// the same puzzle to the rating, so its level and search match (D32).

import { createBoard } from "../board.js";
import { columnHead, focusList, h, keepFocus, onResize, shortcuts } from "../dom.js";
import { PARALLEL, seed } from "../engine.js";
import { digitsOf } from "../geometry.js";
import * as library from "../library.js";
import { boardView } from "../step.js";
import * as store from "../store.js";
import { CEILING, solveDrawing } from "../strip.js";
import { COMPARE, REGIONS, SHAPE_PAGE, looks, outcome, ratingLine, ratingName, sentence } from "../text.js";
import { failure } from "./failure.js";

const STORE_KEY = "compare"; // { rows: [{ puzzle, rating, twinOf }], sort: { by, down } }
const PUZZLE = /[0-9.]{81}/;

// The columns a list sorts by; level sorts as the profile does, a puzzle above
// the ceiling after every level and one beyond the engine last.
const rank = r => ({ solved: r.level, above: CEILING + 1, beyond: CEILING + 2 })[outcome(r)];
const SORTS = {
  added: { key: (row, i) => [i] },
  level: { key: row => (row.rating ? [rank(row.rating), row.rating.solved ? row.rating.search : 0] : [Infinity]) },
  search: { key: row => [row.rating?.solved ? row.rating.search : Infinity] },
  givens: { key: row => [row.rating ? row.rating.givens : Infinity] },
};
const compareKeys = (a, b) => a.reduce((d, x, i) => d || (x < b[i] ? -1 : x > b[i] ? 1 : 0), 0);

export function mountCompare(root, { puzzle, engine }) {
  const state = {
    rows: [], sort: { by: "added", down: false }, focus: null, text: "", skipped: 0,
    rating: new Map(), // puzzle -> AbortController, the ratings under way
    known: [], // the library's rated puzzles, whose ratings are reused
    stopped: false, error: null, loaded: false,
  };
  let gone = false;
  let twinCall = null;

  const boardHost = h("div", { class: "board-host" });
  const legendHost = h("div", { class: "legend stage-note" });
  const headHost = h("section", { class: "compare-head", "aria-label": COMPARE.title });
  const listHost = h("section", { "aria-label": REGIONS.puzzles });
  root.replaceChildren(
    h("div", { class: "stage", role: "region", "aria-label": REGIONS.board }, boardHost, legendHost),
    h("div", { class: "side" }, headHost, listHost),
  );
  shortcuts([[["↑", "↓"], COMPARE.shortcuts.puzzles], [["↵"], COMPARE.shortcuts.analyse], [["⌫"], COMPARE.shortcuts.remove],
    [["Esc"], COMPARE.shortcuts.stop]]);
  const board = createBoard(boardHost);

  const indexOf = p => state.rows.findIndex(r => r.puzzle === p);
  const focused = () => state.rows[indexOf(state.focus)] ?? null;

  function sorted() {
    const { key } = SORTS[state.sort.by];
    const order = state.rows.map((row, i) => ({ row, i, k: key(row, i) }));
    order.sort((a, b) => compareKeys(a.k, b.k) * (state.sort.down ? -1 : 1) || a.i - b.i);
    return order;
  }

  function save() {
    store.set(STORE_KEY, { rows: state.rows.map(({ puzzle, rating, twinOf }) => ({ puzzle, rating, twinOf })), sort: state.sort });
  }

  // ---------- editing ----------

  // Rows for the puzzles not listed yet, rated from the library when it knows them.
  function add(puzzles, { twinOf = null } = {}) {
    const known = new Map(state.known.map(e => [e.puzzle, e.rating]));
    let first = null;
    for (const p of puzzles) {
      if (indexOf(p) >= 0) continue;
      state.rows.push({ puzzle: p, rating: known.get(p) ?? null, twinOf });
      first ??= p;
    }
    if (first) state.focus = first;
    state.stopped = false;
    state.error = null;
    save();
    rateNext();
    render();
  }

  function addPasted() {
    const lines = state.text.split(/\n/).map(l => l.replace(/\s+/g, "")).filter(Boolean);
    const found = lines.map(l => l.match(PUZZLE)?.[0].replace(/\./g, "0")).filter(Boolean);
    state.skipped = lines.length - found.length;
    state.text = "";
    add(found);
  }

  // A twin that could not be made says why until the list or its order changes.
  function addTwin() {
    const row = focused();
    if (!row) return;
    twinCall?.abort();
    const call = twinCall = new AbortController();
    engine("twin", { puzzle: row.puzzle, seed: seed() }, { signal: call.signal })
      .then(events => { if (!gone) add([events.at(-1).puzzle], { twinOf: row.puzzle }); })
      .catch(error => { if (!error.cancelled && !gone) { state.error = error.message; render(); } });
  }

  function remove() {
    const i = indexOf(state.focus);
    if (i < 0) return;
    state.rating.get(state.focus)?.abort();
    const order = sorted().map(o => o.row.puzzle);
    const next = order[order.indexOf(state.focus) + 1] ?? order[order.indexOf(state.focus) - 1] ?? null;
    state.rows.splice(i, 1);
    state.focus = next;
    state.error = null;
    save();
    rateNext();
    render();
  }

  function clear() {
    stop();
    Object.assign(state, { rows: [], focus: null, skipped: 0, stopped: false, error: null });
    save();
    render();
  }

  function sortBy(by) {
    state.sort = { by, down: state.sort.by === by ? !state.sort.down : false };
    state.error = null;
    save();
    render();
  }

  // ---------- rating ----------

  // Rows to rate: unrated or stale (library.due), a stale rating on show meanwhile.
  const unrated = () => state.rows.filter(r => library.due(r.rating) && !r.error && !state.rating.has(r.puzzle));

  function rateNext() {
    while (!state.stopped && state.rating.size < PARALLEL && unrated().length) {
      const row = unrated()[0];
      const controller = new AbortController();
      state.rating.set(row.puzzle, controller);
      engine("rate", { puzzle: row.puzzle }, { signal: controller.signal })
        .then(events => { row.rating = library.fresh(events.at(-1).rating); save(); })
        .catch(error => { if (!error.cancelled) row.error = error.message; })
        .finally(() => {
          if (state.rating.get(row.puzzle) !== controller) return;
          state.rating.delete(row.puzzle);
          rateNext();
          render();
        });
    }
  }

  function stop() {
    state.stopped = true;
    for (const controller of state.rating.values()) controller.abort();
    state.rating.clear();
  }

  // ---------- the board ----------

  function drawStage() {
    const row = focused();
    if (!row) {
      board.render(boardView({ grid: Array(81).fill(0), candidates: Array(81).fill(null) }, Array(81).fill(0), COMPARE.none));
      return legendHost.replaceChildren();
    }
    const givens = digitsOf(row.puzzle);
    board.render(boardView({ grid: givens, candidates: Array(81).fill(null) }, givens, COMPARE.focus));
    const r = row.rating;
    const twin = row.twinOf && indexOf(row.twinOf) >= 0 ? indexOf(row.twinOf) + 1 : null;
    legendHost.replaceChildren(
      h("p", { class: "stage-caption" }, h("b", {}, `#${indexOf(row.puzzle) + 1}`),
        COMPARE.caption(r ? ratingLine(r, CEILING) : row.error ?? COMPARE.beingRated, twin)));
  }

  // ---------- the column ----------

  // What the list holds and how its rating goes, the head's line of facts.
  function status() {
    const n = state.rows.length;
    const rated = state.rows.filter(r => !library.due(r.rating)).length;
    if (state.error) return h("span", { class: "bad" }, sentence(state.error));
    if (!n) return COMPARE.empty;
    const skipped = COMPARE.skipped(state.skipped);
    if (state.rating.size) {
      return [COMPARE.rating(rated, n, skipped),
        h("button", { class: "link quiet", type: "button", "data-focus": "stop add", onclick: () => { stop(); render(); } }, COMPARE.stop)];
    }
    const left = unrated().length;
    return [COMPARE.count(n, rated, skipped),
      left && state.stopped ? h("button", { class: "link quiet", type: "button", "data-focus": "rate add",
        onclick: () => { state.stopped = false; rateNext(); render(); } }, COMPARE.rateLeft(left)) : null];
  }

  // Keep the textarea mounted across rating updates so typing never loses its caret.
  const statusHost = h("div", { class: "slot" });
  const area = h("textarea", {
    class: "paste", rows: "3", placeholder: COMPARE.paste, "aria-label": COMPARE.pasteLabel,
    "data-focus": "paste", spellcheck: "false",
    oninput: event => { state.text = event.target.value; drawActions(); },
    onkeydown: event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); addPasted(); } },
  });
  // Adding puzzles on one line, acting on the list on the next, each whole.
  const actions = h("div", { class: "compare-actions" });
  headHost.replaceChildren(statusHost, area, actions);
  function drawActions() {
    actions.replaceChildren(h("div", { class: "row" },
      h("button", { class: "button primary", type: "button", disabled: !PUZZLE.test(state.text.replace(/\s+/g, "")), "data-focus": "add paste",
        title: COMPARE.addAbout, onclick: addPasted }, COMPARE.add),
      h("button", { class: "button", type: "button", disabled: !focused(), "data-focus": "twin add",
        title: COMPARE.twinAbout, onclick: addTwin }, COMPARE.twin)),
    h("div", { class: "row end" },
      h("button", { class: "button text", type: "button", disabled: !focused(), "data-focus": "analyse add", "aria-keyshortcuts": "Enter",
        onclick: () => open(state.focus) }, COMPARE.analyse),
      h("button", { class: "button text", type: "button", disabled: !focused(), "data-focus": "remove clear", onclick: remove }, COMPARE.remove),
      h("button", { class: "button text", type: "button", disabled: !state.rows.length, "data-focus": "clear add", onclick: clear }, COMPARE.clear)));
  }

  function list() {
    if (!state.rows.length) return [];
    const header = h("div", { class: "compare-grid compare-header", role: "row" }, ["added", "strip", "level", "search", "givens"].map(by => {
      if (by === "strip") return h("span", {});
      const on = state.sort.by === by;
      return h("button", { type: "button", class: "choice sort", "aria-pressed": String(on), "data-focus": `sort-${by}`,
        onclick: () => sortBy(by) }, COMPARE.sorts[by], on ? (state.sort.down ? " ↓" : " ↑") : "");
    }));
    const rows = sorted().map(({ row, i }) => {
      const r = row.rating;
      const level = r ? ratingName(r, CEILING, "figure") : "";
      return h("li", {}, h("button", {
        type: "button", class: "pick compare-grid compare-row", "data-focus": `row-${row.puzzle}`,
        "aria-label": COMPARE.row(i, r ? ratingLine(r, CEILING) : row.error, Boolean(row.twinOf)),
        ...rowFocus.row(row.puzzle),
      },
      h("span", { class: "pick-name figure-cell" }, `${i + 1}${row.twinOf ? "′" : ""}`),
      h("span", { class: `compare-shape${row.error ? " failed" : ""}`, title: row.error ?? null }, solveDrawing(r, { label: r ? ratingLine(r, CEILING) : null })),
      h("span", { class: "figure-cell" }, level),
      h("span", { class: "figure-cell" }, r?.solved ? looks(r.search) : ""),
      h("span", { class: "figure-cell" }, r ? String(r.givens) : "")));
    });
    return [header, h("ul", { class: "compare-list" }, rows),
      h("a", { class: "link quiet compare-read", href: "#shape", "data-focus": "read-shape" }, SHAPE_PAGE.link)];
  }

  const open = p => { location.hash = `#analyse/${p}`; };

  // In place: the board and the rows' marks (dom.focusList).
  function focus(p) {
    if (state.focus === p) return;
    state.focus = p;
    drawStage();
    drawActions();
    rowFocus.mark();
  }
  const rowFocus = focusList({ host: listHost, rows: ".compare-row", current: () => state.focus, select: focus, render: () => render(), open });

  function render() {
    if (!state.loaded || gone) return;
    keepFocus(() => {
      drawStage();
      drawActions();
      statusHost.replaceChildren(columnHead(COMPARE.title, { facts: status() }));
      if (area.value !== state.text) area.value = state.text;
      listHost.replaceChildren(...list());
      rowFocus.fit(listHost.querySelector(".compare-list"));
    });
  }

  function onKey(event) {
    if (event.target instanceof Element && event.target.closest("input, textarea, select, dialog")) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const k = event.key;
    const onRow = event.target instanceof Element && event.target.classList.contains("compare-row");
    if (rowFocus.step(k)) {
      // ↑ ↓ moved the focus (dom.focusList)
    } else if ((k === "Backspace" || k === "Delete") && (onRow || event.target === document.body)) remove();
    else if (k === "Escape" && state.rating.size) { stop(); render(); }
    else return;
    event.preventDefault();
  }
  document.addEventListener("keydown", onKey);
  const offResize = onResize(() => { if (state.loaded) render(); });

  // The list is read before it is ever written, so a failed read cannot wipe it.
  Promise.all([store.read(STORE_KEY), library.load()]).then(([saved, stored]) => {
    if (gone) return;
    state.known = library.entries(stored).filter(e => e.rating);
    if (Array.isArray(saved?.rows)) state.rows = saved.rows;
    if (saved?.sort?.by in SORTS) state.sort = saved.sort;
    state.loaded = true;
    if (puzzle) add([puzzle]);
    else {
      state.focus = sorted()[0]?.row.puzzle ?? null;
      rateNext();
      render();
    }
    if (puzzle) focus(puzzle);
    library.version(engine).then(() => { if (!gone) { rateNext(); render(); } });
  }, error => { if (!gone) root.replaceChildren(failure(error.message, { title: COMPARE.failed })); });

  return {
    show({ puzzle: p }) {
      if (p && state.loaded) { add([p]); focus(p); }
    },
    destroy() {
      gone = true;
      twinCall?.abort();
      stop();
      document.removeEventListener("keydown", onKey);
      offResize();
    },
  };
}
