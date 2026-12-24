// The puzzle book: library, suggestions, and generator in one open spread.
// Beside the levels it has tabs for started puzzles and finished loose leaves.
// Keep a place by puzzle, since the started shelf changes order as you play.
import { leafMotion } from "./leaf.js";
import { h, keepFocus, shortcuts, svg } from "../dom.js";
import { PARALLEL, seed } from "../engine.js";
import { face } from "../face.js";
import { digitsOf } from "../geometry.js";
import * as library from "../library.js";
import { levelSeal, completionSeal } from "../seals.js";
import * as store from "../store.js";
import { CEILING, solveDrawing } from "../strip.js";
import {
  APP, IDEAS, IDEA_ORDER, LOOSE, PUZZLES as P, REGIONS, SEARCHES, STARTED,
  climbLine, difficulty, elapsed, factLine, madeLine, playLine, puzzleName,
  ratingName, sentence, shapeSummary, sourceLine, spotting, waitLine,
} from "../text.js";
import { failure } from "./failure.js";

const ROWS = 5;
const LEVELS = Array.from({ length: CEILING }, (_, i) => i + 1);
const NEW = "new";
const STORE_KEY = "puzzles"; // { level, search, idea }
const SEARCH_SIGN = { any: 0, less: -1, more: 1 };

// The tabs without a number: a pencil for started pages, two leaves for finished loose leaves.
const MARKS = {
  [STARTED]: "M3 21l1.5-6L17 2.5 21.5 7 9 19.5Z M4.5 15L9 19.5 M14.5 5L19 9.5 M13 21H22",
  [LOOSE]: "M8 3H20V17H8Z M5 7L3.5 7.4 6.6 21 17.5 19.4 M11 7.5H17 M11 11H17",
};

// Fractional pages preserve a freely scrolled position across desk visits.
const places = new Map();
let lastShelf;
let beforeMarked; // the level a marked tab was opened from

// The desk can finish a suggestion or a next puzzle never selected in the list.
export function bookmark(level, puzzle) {
  lastShelf = level;
  places.set(level, { puzzle });
}

const button = (key, label, onclick, attrs = {}) =>
  h("button", { type: "button", "data-focus": key, onclick, ...attrs }, label);
const pressed = value => String(Boolean(value));
const pageLabel = (page, count) => (page + 1) + " / " + count;
const heading = name => h("h2", {}, name);

export function mountBook(root, { engine, position, onPosition, openPuzzle }) {
  const state = {
    loaded: false, stored: library.emptyLibrary(), error: null,
    shelf: position.level, search: "any", idea: "any", focus: null,
    ideaLevels: {},
    // A puzzle being made: { level, search, idea, started, timer, climbers }
    making: null, made: null, failed: null,
  };
  let offRated = () => {};
  let gone = false;
  const plays = new Map();

  let panel = null; // null | "index" | "details" | "custom"
  let indexPage = 0;
  let jumping = false;
  let suggestion = null;
  let bag = [];
  let entries = [];
  let lines;
  let destination;
  let previous;
  let arriving = false;
  let waiting = null;

  let named = new Map();
  let namedEntries;

  const spread = h("div", { class: "spread" });
  const left = h("section", { class: "contents-page", "aria-label": REGIONS.shelf });
  const right = h("aside", { class: "facing-page", "aria-label": REGIONS.focus });

  const sk = P.shortcuts;
  shortcuts([[["←", "→", "↑", "↓"], sk.move], [["⇞", "⇟"], sk.shelves], [["↵"], sk.solve], [["N"], sk.make], [["Esc"], sk.stop]]);

  const all = () => library.starters(state.stored);
  const started = () => library.playing(library.entries(state.stored));
  const loose = () => library.loose(library.entries(state.stored));
  const shelves = () => [...(started().length ? [STARTED] : []), ...LEVELS, ...(loose().length ? [LOOSE] : [])];
  const isLevel = shelf => LEVELS.includes(shelf);
  const level = () => isLevel(state.shelf);
  const lookup = id => state.stored.entries[id];
  const nameOf = entry => named.get(entry.puzzle) ?? null;
  const title = entry => nameOf(entry) ?? (library.unrated.has(entry.puzzle) ? P.notRated : P.beingRated);
  const customPreview = () => state.made && state.focus === state.made.puzzle;
  const row = () => (state.focus === NEW || customPreview() ? places.get(state.shelf)?.puzzle : state.focus);

  function shelved(shelf = state.shelf) {
    if (shelf === STARTED) return started();
    if (shelf === LOOSE) return loose();
    return library.atLevel(all(), shelf);
  }
  const untouched = () => shelved().filter(e => library.status(e) === "new");
  const firstOf = shelf => (shelved(shelf).find(e => !e.solved) ?? shelved(shelf)[0])?.puzzle ?? (isLevel(shelf) ? NEW : null);

  function done(entry) {
    if (entry.solved) return 1;
    const empty = [...entry.puzzle].filter(d => d === "0").length;
    return entry.played && empty ? Math.max(0, 1 - entry.left / empty) : 0;
  }

  function playOf(puzzle) {
    if (!plays.has(puzzle)) {
      plays.set(puzzle, null);
      library.loadPlay(puzzle).then(saved => {
        const givens = digitsOf(puzzle);
        const mine = Array(81).fill(0);
        for (const fact of saved?.facts ?? []) if (fact.value && !givens[fact.cell]) mine[fact.cell] = fact.digit;
        plays.set(puzzle, mine);
        if (gone || !mine.some(Boolean)) return;
        ink(puzzle, mine);
      }, () => {});
    }
    return plays.get(puzzle);
  }

  function shelfInfo(shelf) {
    const found = isLevel(shelf) ? library.atLevel(all(), shelf) : shelved(shelf);
    if (!isLevel(shelf)) {
      const name = P[shelf];
      return { name, label: name, aria: `${name}: ${found.length}` };
    }
    const solved = found.filter(e => e.solved).length;
    const begun = found.filter(e => library.status(e) === "playing").length;
    const name = P.level(shelf);
    return { name, label: String(shelf), solved, aria: P.shelf(name, solved, begun, found.length) };
  }

  const offered = () => IDEA_ORDER.filter(id => state.ideaLevels[id]?.includes(state.shelf));
  const idea = () => (offered().includes(state.idea) ? state.idea : "any");
  const search = () => state.search;
  const save = () => store.set(STORE_KEY, {
    level: isLevel(state.shelf) ? state.shelf : null, search: state.search, idea: state.idea,
  });
  const ask = change => { Object.assign(state, change); save(); render(); };

  function restore(shelf) {
    panel = suggestion = null;
    bag = [];
    return places.get(shelf)?.puzzle ?? shelved(STARTED).find(e => e.source === "starter" && e.rating?.level === shelf)?.puzzle;
  }

  function pick(shelf) {
    if (!shelves().includes(shelf)) return;
    state.shelf = shelf;
    state.failed = null;
    state.focus = restore(shelf) || firstOf(shelf);
    onPosition({ level: shelf });
    save();
    render();
  }

  const open = view => {
    if (view === "index") indexPage = previous.offset;
    panel = panel === view ? null : view;
    render();
  };

  function choose(id) {
    if (panel === "index") destination = indexPage;
    panel = null;
    state.focus = id;
    render();
  }

  // ---------- generating ----------

  function make() {
    if (state.making || !level()) return;
    const job = {
      level: state.shelf, search: search(), idea: idea(), started: Date.now(), timer: null, climbers: [],
    };
    state.making = job;
    state.made = state.failed = null;
    state.focus = NEW;
    if (job.search !== "any" || job.idea !== "any") {
      climb(job);
      return render();
    }
    let spare = null;
    library.version(engine).then(ver => library.update(stored => {
      if (state.making !== job) return stored;
      const [next, found] = library.takeSpare(stored, job.level, Date.now(), ver);
      spare = found;
      return next;
    })).then(stored => {
      state.stored = stored;
      if (state.making !== job) return;
      if (!spare) return climb(job);
      state.making = null;
      if (!gone) landed({ level: job.level, puzzle: spare.puzzle, rating: spare, search: "any", idea: "any", spare: true });
    }, error => {
      if (state.making !== job) return;
      state.making = null;
      state.failed = error.message;
      if (!gone) render();
    });
    render();
  }

  function climb(job) {
    job.timer = setInterval(() => {
      const shown = right.querySelector(".elapsed");
      if (shown) shown.textContent = elapsed(Date.now() - job.started);
    }, 1000);
    for (let i = 0; i < PARALLEL; i++) {
      const climber = { controller: new AbortController(), tried: 0, rating: null, from: null, made: null, failed: false, spares: new Map() };
      job.climbers.push(climber);
      engine("generate", { level: job.level, seed: seed(), search: job.search, idea: job.idea, symmetry: "any" }, {
        signal: climber.controller.signal,
        onEvent(event) {
          if (state.making !== job) return;
          climber.tried = event.tried;
          if (event.type === "made") {
            climber.made = event;
            const doneList = job.climbers.filter(c => c.made);
            const pending = job.climbers.filter(c => !c.made && !c.failed);
            if (job.search === "any") return finish(job, climber);
            if (!pending.length) return finish(job, best(doneList, job));
          }
          if (event.type === "climbed") {
            const r = event.rating;
            climber.rating = r;
            climber.from = event.from;
            if (!climber.spares.has(r.level)) climber.spares.set(r.level, r);
          }
          progress();
        },
      }).catch(error => {
        if (error.cancelled || state.making !== job) return;
        climber.failed = true;
        const doneList = job.climbers.filter(c => c.made);
        const pending = job.climbers.filter(c => !c.made && !c.failed);
        if (!pending.length && doneList.length) return finish(job, best(doneList, job));
        if (!pending.length) {
          stop();
          state.failed = error.message;
          render();
        }
      });
    }
  }

  function finish(job, winner) {
    const { rating, from } = winner.made;
    stop(winner);
    library.update(stored => library.withEntry(stored, rating.puzzle, { source: "made", added: Date.now(), rating })).then(stored => {
      state.stored = stored;
      if (!gone) landed({
        level: job.level, puzzle: rating.puzzle, rating, search: job.search, idea: job.idea,
        from: from.search, spare: false, ms: Date.now() - job.started,
      });
    }, error => { if (!gone) { state.failed = error.message; render(); } });
  }

  function landed(made) {
    state.made = made;
    if (state.shelf === made.level && state.focus === NEW) state.focus = made.puzzle;
    if (state.focus !== made.puzzle) {
      waiting = made;
    } else {
      panel = null;
      arriving = true;
      suggestion = null;
    }
    render();
  }

  function stop(winner = null) {
    const job = state.making;
    if (!job) return;
    state.making = null;
    clearInterval(job.timer);
    for (const climber of job.climbers) if (!climber.made) climber.controller.abort();
    const spares = job.climbers.filter(c => c !== winner).flatMap(c => [...c.spares.values()]);
    if (spares.length) {
      library.update(stored => spares.reduce((next, r) => library.withSpare(next, r), stored))
        .then(stored => { state.stored = stored; if (!gone) render(); }, () => {});
    }
  }

  function best(climbers, { search: want }) {
    const ahead = (c, top) => c.rating.level - top.rating.level
      || SEARCH_SIGN[want] * (c.rating.search - top.rating.search);
    return climbers.filter(c => c.rating).reduce((top, c) => (!top || ahead(c, top) > 0 ? c : top), null);
  }

  const climbing = () => (state.making ? best(state.making.climbers, state.making) : null);
  const makingHere = () => state.making?.level === state.shelf;

  function makingStatus() {
    const job = makingHere() ? state.making : null;
    const ready = search() === "any" && idea() === "any"
      && state.stored.spares.some(r => r.level === state.shelf && !library.due(r));
    if (job) {
      const top = climbing();
      return [h("p", { class: "difficulty" },
        climbLine(top?.rating ?? null, job.level, job.search, top?.from?.search ?? null, job.idea))];
    }
    return state.making ? [h("p", { class: "difficulty" }, P.busy(state.making.level))]
      : state.failed ? [h("p", { class: "bad" }, sentence(state.failed))]
      : [h("p", { class: "difficulty" }, ready ? P.ready : waitLine(state.shelf, search() !== "any"))];
  }

  // ---------- suggestions & paging ----------

  function another() {
    const pool = new Set(untouched().map(e => e.puzzle));
    bag = bag.filter(id => pool.has(id));
    if (!bag.length) bag = [...pool];
    const avoid = state.focus === NEW ? suggestion : row();
    if (bag.length === 1 && bag[0] === avoid && pool.size > 1) bag = [...pool];
    const remaining = bag.length > 1 ? bag.filter(id => id !== avoid) : bag;
    const visible = entries.slice(Math.floor(previous.offset * ROWS), Math.ceil(previous.offset * ROWS) + ROWS);
    const unseen = remaining.filter(id => !visible.some(e => e.puzzle === id));
    const options = unseen.length ? unseen : remaining;
    suggestion = options[Math.floor(Math.random() * options.length)] ?? null;
    bag = bag.filter(id => id !== suggestion);
    choose(NEW);
  }

  function browse(page, turnLeaf = false) {
    const target = shelved()[page * ROWS];
    if (!target) return;
    if (panel !== "index") {
      destination = page;
      return choose(target.puzzle);
    }
    indexPage = page;
    jumping = !turnLeaf;
    render();
    jumping = false;
  }
  const turn = delta => browse(previous.page + delta, true);

  function adjacent(delta) {
    const found = shelved();
    const page = previous.page + delta;
    const entry = found[page * ROWS];
    if (!entry) return null;
    const next = { left: left.cloneNode(false), right: right.cloneNode(false) };
    const count = Math.ceil(found.length / ROWS);
    const browsing = panel === "index";
    contents(found, page, count, next.left, browsing ? null : entry.puzzle);
    next.right.replaceChildren(...(browsing ? index(page, count) : preview(entry, false, false)).flat());
    return next;
  }
  const prepareTurn = leafMotion(spread, left, right, adjacent, turn);

  // ---------- rendering ----------

  function line(entry, i, selected) {
    const { puzzle, rating, played, solved } = entry;
    const name = title(entry);
    const current = selected === puzzle;
    const rank = rating && ratingName(rating, CEILING, "name");
    const mine = played || solved ? playOf(puzzle) : null;
    return button("line-" + i, [
      face(puzzle, { mine }),
      h("span", { class: "line-title" }, h("span", {}, name), !level() && rank ? h("small", {}, rank) : null),
      solved ? completionSeal("book-" + i) : played ? h("i", { class: "stroke", style: "--filled:" + done(entry) }) : null,
    ], () => choose(puzzle), {
      class: "book-line", "aria-current": current ? "true" : null,
      "aria-label": P.tile(name, rank, played || solved ? playLine(entry) : null),
    });
  }

  function contents(found, page, count, host = left, selected = panel === "index" ? null : state.focus) {
    let rows;
    if (host !== left) {
      rows = h("div", { class: "book-lines" }, found.slice(page * ROWS, (page + 1) * ROWS)
        .map((entry, i) => line(entry, i, selected)));
    } else {
      if (!lines || found.length !== entries.length || found.some((e, i) => e !== entries[i])) {
        entries = found;
        lines = h("div", {
          class: "book-lines", onscroll: scrollList,
          style: "grid-template-rows: repeat(" + count * ROWS + ", 20%)",
        }, found.map((entry, i) => line(entry, i, null)), !found.length ? h("p", {}, P.empty) : null);
      }
      lines.querySelector("[aria-current]")?.removeAttribute("aria-current");
      lines.children[found.findIndex(e => e.puzzle === selected)]?.setAttribute("aria-current", "true");
      rows = lines;
    }
    const info = shelfInfo(state.shelf);
    const busy = state.making;
    const startedEntry = state.shelf === STARTED ? lookup(selected) : null;
    const source = startedEntry?.source === "starter" ? startedEntry.rating : null;
    const fresh = () => {
      if (waiting && !busy) {
        const ready = waiting;
        pick(ready.level);
        arriving = true;
        choose(ready.puzzle);
      } else if (busy) {
        if (state.shelf !== busy.level) pick(busy.level);
        choose(NEW);
      } else if (source?.solved) {
        bookmark(source.level, selected);
        pick(source.level);
      } else if (state.focus === NEW) choose(row() ?? NEW);
      else another();
    };
    const grid = svg("svg", { viewBox: "0 0 48 48", "aria-hidden": true });
    grid.append(svg("path", { d: "M1 1H47V47H1Z M16 1V47 M32 1V47 M1 16H47 M1 32H47", fill: "none", stroke: "#869680" }),
      svg("path", { d: "M19 24H29 M24 19V29", stroke: "currentColor", "stroke-width": 2 }));
    host.replaceChildren(
      h("header", {}, heading(info.name), waiting && !busy
        ? button("ready", P.seeNew, fresh, { class: "book-new" })
        : source?.solved && !busy
        ? button("show-level", P.onLevel(source.level), fresh, { class: "book-new" })
        : level() || busy
        ? button("tile-new", [busy ? P.level(busy.level) + "…" : P.newPuzzle, grid],
          fresh, { class: "book-new", "aria-pressed": pressed(state.focus === NEW) }) : null),
      rows,
      h("footer", {},
        count === 1 && !level() ? null : button("pages", pageLabel(page, count), () => open("index"),
          { class: "book-pages", "aria-label": P.pages(page + 1, count), "aria-pressed": pressed(panel === "index") })));
  }

  function pageIndex(page, count) {
    const found = shelved();
    return h("div", { class: "page-index" }, Array.from({ length: count }, (_, n) => {
      const rows = found.slice(n * ROWS, (n + 1) * ROWS);
      const solved = rows.filter(e => e.solved).length;
      const begun = rows.filter(e => library.status(e) === "playing").length;
      const name = P.pages(n + 1, count);
      return button("page-" + n, [
        h("span", {}, n + 1),
        h("span", { class: "page-marks", "aria-hidden": true },
          rows.map(e => h("i", { class: library.status(e) }))),
      ], () => browse(n), {
        "aria-current": n === page ? "page" : null,
        "aria-label": P.shelf(name, solved, begun, rows.length),
      });
    }));
  }

  function index(page, count) {
    const info = shelfInfo(state.shelf);
    const total = entries.length;
    const sealed = [...new Set(entries.flatMap((e, i) => (e.solved ? [Math.floor(i / ROWS)] : [])))];
    const summary = info.solved ? button("seals", [completionSeal("tally"), P.solvedOf(info.solved, total)],
      () => browse(sealed.find(n => n > page) ?? sealed[0]),
      { class: "index-finishes", "aria-label": P.finishes(info.solved, total) }) : h("p", {}, info.aria);
    return [heading(P.index), h("div", { class: "leaf-options" },
      summary, pageIndex(page, count)),
      button("back", P.back, () => open(panel), { class: "book-action" })];
  }

  function progress() {
    const live = right.querySelector(".book-progress");
    if (!live) return;
    live.replaceChildren(...makingStatus());
    const top = climbing()?.rating;
    const frame = right.querySelector(".climb-face");
    if (top && frame.dataset.puzzle !== top.puzzle) {
      frame.dataset.puzzle = top.puzzle;
      frame.replaceChildren(face(top.puzzle));
    }
  }

  function chapter(context, text) {
    return h("header", { class: "book-chapter" }, h("p", {}, context), heading(text));
  }

  // Flat single-page custom puzzle form: spotting + key idea (when offered),
  // plus opening the player's own puzzle.
  function custom() {
    const job = state.making;
    const levelName = P.level(job?.level ?? state.shelf);
    const ideas = offered();
    if (job) {
      const requested = [
        job.search !== "any" ? SEARCHES[job.search] : null,
        job.idea !== "any" ? IDEAS[job.idea]?.name : null,
      ].filter(Boolean);
      return [chapter(levelName, P.creating),
        h("div", { class: "leaf-options" },
          requested.length ? h("p", {}, requested.join(", ")) : null,
          h("div", { class: "climb-face" }), h("div", { class: "book-progress" })),
        button("action", P.stop, () => { stop(); render(); }, { class: "book-action" })];
    }

    const back = suggestion ? button("suggestion", P.returnTo, () => { panel = null; render(); })
      : row() ? button("close-new", P.browse, () => choose(row())) : null;
    const header = h("header", { class: "wish-head" },
      h("div", {}, back, h("span", {}, levelName)), heading(P.custom));

    const pills = (key, values, current) => h("div", { class: "wish-pills", role: "group" },
      Object.entries(values).map(([id, name]) => button(`${key}-${id}`, name, () => ask({ [key]: id }), {
        class: "wish-pill", "aria-pressed": pressed(id === current),
      })));

    const groups = [
      h("div", { class: "wish-group" },
        h("p", { class: "wish-label" }, P.spotting),
        pills("search", SEARCHES, state.search)),
      ideas.length ? h("div", { class: "wish-group" },
        h("p", { class: "wish-label" }, P.idea),
        pills("idea", { any: P.any, ...Object.fromEntries(ideas.map(id => [id, IDEAS[id].name])) }, idea())) : null,
    ].filter(Boolean);

    const exhausted = !suggestion && !untouched().length;
    return [header, h("div", { class: "leaf-options wish-list" },
      exhausted ? h("p", { class: "wish-note" }, P.exhausted) : null,
      ...groups,
      button("own", APP.openWide, openPuzzle, { class: "own-puzzle" })),
      h("div", { class: "wish-time", role: "status" }, makingStatus()),
      button("action", P.create, make, { class: "book-action" })];
  }

  function profile(entry) {
    const r = entry.rating;
    const made = state.made?.puzzle === entry.puzzle ? state.made : null;
    const facts = [r ? ratingName(r, CEILING, "name") : null, library.status(entry) === "new" ? null : playLine(entry),
      made || ["starter", "daily"].includes(entry.source) ? null : sourceLine(entry)];
    if (r?.solved && state.shelf === r.level && r.level > 1) {
      facts[0] = P.spots(shapeSummary(r).stops);
    }
    const peers = r ? all().filter(e => e.puzzle !== entry.puzzle && e.rating?.solved && e.rating.level === r.level).map(e => e.rating.search) : [];
    const note = r ? difficulty(r, CEILING, r.solved ? spotting(r, peers) : null)
      : library.unrated.has(entry.puzzle) ? sentence(library.unrated.get(entry.puzzle)) : null;
    return [
      h("p", { class: "book-facts" }, factLine(facts)),
      note ? h("p", { class: "difficulty" }, note) : null,
      r ? solveDrawing(r, { size: "large", label: P.shape }) : null,
      r ? h("ul", { class: "drawing-key-list" }, P.drawingKey.map(item => h("li", {}, item))) : null,
      made ? h("p", {}, madeLine(made)) : null,
    ].filter(Boolean);
  }

  function facing(page, count) {
    if (panel === "index") return index(page, count);
    const fresh = state.focus === NEW;
    if (fresh && (state.making || panel === "custom" || !suggestion)) return custom();
    return preview(lookup(fresh ? suggestion : state.focus), fresh, panel === "details");
  }

  function preview(entry, fresh, details) {
    const name = title(entry);
    const made = state.made?.puzzle === entry.puzzle;
    const leaf = entry.source === "daily";
    const toggle = () => open("details");
    const action = (mode, key, label) => h("a", {
      class: "book-action", "data-focus": key, href: `#${mode}/${entry.puzzle}`,
      onclick: () => { if (fresh && !made) bookmark(state.shelf, entry.puzzle); },
    }, h("span", {}, label));
    return [fresh ? chapter(P.suggestion, name) : heading(name),
      h("div", { class: "leaf-links" },
        details ? button("details", P.toPuzzle, toggle) : fresh ? [
          untouched().length > 1 ? button("another", P.different, another, { class: "another-pick" }) : null,
          button("custom", P.custom, () => open("custom"), { class: "open-wishes" }),
        ] : button("details", entry.rating ? [h("span", {}, P.drawing), solveDrawing(entry.rating, { size: "large" })] : P.details,
          toggle, { class: "drawing-slip", "aria-label": entry.rating ? P.drawing + ", " + P.details : P.details })),
      details ? h("div", { class: "leaf-options book-profile" }, ...profile(entry),
        made ? button("again", P.another, () => { panel = "custom"; state.focus = NEW; render(); }) : null)
        : face(entry.puzzle, { digits: true, mine: playOf(entry.puzzle), label: P.preview(name) }),
      h("div", { class: "book-actions" },
        action(leaf ? "daily" : "desk", "action", P.play(entry.solved, entry.played)),
        leaf && !entry.solved ? null : action("analyse", "analyse", P.analyse))];
  }

  function pageHeight() {
    return lines.scrollHeight / Math.max(1, Math.ceil(entries.length / ROWS));
  }

  function scrollList(event) {
    if (event.target !== lines || !lines.isConnected || !lines.clientHeight) return;
    const { count, shelf } = previous;
    const offset = Math.max(0, Math.min(count - 1, lines.scrollTop / pageHeight()));
    previous.offset = offset;
    if (panel === "index") indexPage = offset;
    else if (places.has(shelf)) places.get(shelf).offset = offset;
    const page = Math.round(offset);
    if (page === previous.page) return;
    previous.page = page;
    const footer = left.querySelector(".book-pages");
    footer.textContent = pageLabel(page, count);
    footer.setAttribute("aria-label", P.pages(page + 1, count));
    spread.querySelector('[data-focus="prev"]').disabled = !page;
    spread.querySelector('[data-focus="next"]').disabled = page === count - 1;
    if (panel === "index") {
      right.querySelector("[aria-current]")?.removeAttribute("aria-current");
      right.querySelector('[data-focus="page-' + page + '"]').setAttribute("aria-current", "page");
    }
  }

  function draw() {
    if (state.error) return root.replaceChildren(failure(state.error, { openPuzzle, title: P.failed }));
    if (!state.loaded) return;
    if (namedEntries !== state.stored.entries) {
      namedEntries = state.stored.entries;
      named = library.names(library.entries(state.stored), puzzleName);
    }
    const found = shelved();
    const idx = Math.max(0, found.findIndex(e => e.puzzle === row()));
    const current = found[idx]?.puzzle;
    if (!customPreview() && state.focus !== NEW && current !== state.focus) state.focus = current ?? NEW;
    if (state.focus === NEW && !level()) return pick(1);
    if (waiting?.puzzle === state.focus) waiting = null;
    if (state.focus !== NEW && panel === "custom") panel = null;
    if (suggestion && !found.some(e => e.puzzle === suggestion && library.status(e) === "new")) suggestion = null;
    lastShelf = state.shelf;
    if (!MARKS[state.shelf]) beforeMarked = state.shelf;
    const count = Math.max(1, Math.ceil(found.length / ROWS));
    const saved = places.get(state.shelf);
    const same = previous?.shelf === state.shelf;
    const remembered = saved?.puzzle === current && saved?.index === idx ? saved.offset : Math.floor(idx / ROWS);
    const offset = Math.min(count - 1, panel === "index" ? indexPage : destination ??
      (same && !previous.browsing ? previous.offset : remembered));
    destination = undefined;
    if (!current) places.delete(state.shelf);
    else if (panel !== "index") places.set(state.shelf, { offset, index: idx, puzzle: current });
    const page = Math.round(offset);
    const list = shelves();
    const tabs = h("nav", { class: "book-tabs", "aria-label": REGIONS.shelves },
      list.map(s => {
        const active = s === state.shelf;
        const info = shelfInfo(s);
        if (MARKS[s]) {
          const back = list.includes(beforeMarked) ? beforeMarked : 1;
          const mark = svg("svg", { class: "icon", viewBox: "0 0 24 24", "aria-hidden": true });
          mark.append(svg("path", { d: MARKS[s] }));
          return button("shelf-" + s, mark, () => pick(active ? back : s),
            { class: "book-" + s, title: info.name, "aria-label": info.aria, "aria-current": active ? "true" : null });
        }
        return button("shelf-" + s, active ? levelSeal(s) : info.label, () => pick(s),
          { "aria-label": info.aria, "aria-current": active ? "true" : null });
      }));
    const place = list.indexOf(state.shelf);
    const id = state.focus === NEW ? suggestion : state.focus;
    const motion = previous && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delta = !motion ? 0 : state.shelf === previous.shelf ? page - previous.page : place - previous.place;
    const flip = prepareTurn(arriving || jumping ? 0 : delta, previous?.shelf !== state.shelf || Math.abs(delta) > 1);
    contents(found, page, count);
    right.replaceChildren(...facing(page, count).flat());
    if (state.making) progress();
    const corner = d => button(d < 0 ? "prev" : "next", d < 0 ? "‹" : "›", () => turn(d), {
      class: "book-corner", "aria-label": d < 0 ? P.previous : P.next,
      disabled: page + d < 0 || page + d >= count,
    });
    spread.replaceChildren(tabs, left, right, corner(-1), corner(1));
    if (root.firstChild !== spread) root.replaceChildren(spread);
    lines.scrollTop = offset * pageHeight();
    if (flip) flip();
    else if (motion && (previous.id !== id || arriving)) {
      const printed = arriving && right.querySelector(".face.large");
      if (printed) {
        right.querySelector("h2").animate([{ opacity: 0, translate: "0 -7px" }, { opacity: 1, translate: "0" }], 310);
        printed.querySelectorAll("text").forEach(digit => {
          const y = Number(digit.getAttribute("y"));
          digit.animate([{ opacity: 0 }, { opacity: 1 }], { delay: y * 3, duration: 200, fill: "backwards" });
        });
      }
      left.querySelector(".book-line[aria-current] .line-title")?.animate(
        [{ opacity: .5, translate: "-3px" }, { opacity: 1, translate: "0" }], 145);
    }
    arriving = false;
    previous = { place, shelf: state.shelf, page, count, offset, id, browsing: panel === "index" };
  }

  const render = () => keepFocus(draw);

  function ink(puzzle, mine) {
    const i = entries.findIndex(e => e.puzzle === puzzle);
    if (i >= 0) lines.children[i]?.querySelector(".face")?.replaceWith(face(puzzle, { mine }));
    if (previous?.id === puzzle) {
      right.querySelector(".face.large")?.replaceWith(face(puzzle, {
        digits: true, mine, label: P.preview(title(lookup(puzzle))),
      }));
    }
  }

  function onKey(event) {
    if (!state.loaded || (event.target instanceof Element && event.target.closest("input, textarea, select, dialog"))) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const k = event.key;
    const target = event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement ? event.target : null;
    if (k === "PageUp" || k === "PageDown") {
      const list = shelves();
      pick(list[Math.max(0, Math.min(list.length - 1, list.indexOf(state.shelf) + (k === "PageDown" ? 1 : -1)))]);
    } else if (target?.closest(".wish-pills") && k.startsWith("Arrow")) {
      const field = k === "ArrowUp" || k === "ArrowLeft" ? "previousElementSibling" : "nextElementSibling";
      target[field]?.focus();
    } else if (panel === "index" && (k === "ArrowUp" || k === "ArrowDown")) {
      const rows = [...left.querySelectorAll(".book-line")];
      const at = rows.indexOf(target);
      rows[at < 0 ? previous.page * ROWS : at + (k === "ArrowDown" ? 1 : -1)]?.focus();
    } else if (k === "Escape") {
      if (panel === "index") panel = null;
      else if (state.making) stop();
      else if (panel) panel = null;
      else if (state.focus === NEW && row()) state.focus = row();
      else return;
      render();
    } else if (k === "ArrowLeft" || k === "ArrowRight") {
      turn(k === "ArrowRight" ? 1 : -1);
      (panel === "index" ? right : left).querySelector("[aria-current]")?.focus();
    } else if (k === "ArrowUp" || k === "ArrowDown") {
      const found = shelved();
      const at = found.findIndex(e => e.puzzle === row());
      const next = found[at + (k === "ArrowDown" ? 1 : -1)];
      if (next) choose(next.puzzle);
      (panel === "index" ? right : left).querySelector("[aria-current]")?.focus();
    } else if (k.toLowerCase() === "n" && level()) {
      panel = "custom";
      state.focus = NEW;
      render();
    } else if (k === "Enter" && (!target || target.matches(".book-line[aria-current]"))) {
      right.querySelector("a.book-action")?.click();
    } else return;
    event.preventDefault();
  }
  document.addEventListener("keydown", onKey);

  Promise.all([library.load(), store.get(STORE_KEY), engine("ideas", {}).catch(() => [])]).then(([stored, saved, offeredIdeas]) => {
    library.rateDue(engine);
    if (gone) return;
    state.loaded = true;
    state.ideaLevels = offeredIdeas.at(-1)?.levels ?? {};
    if (typeof saved?.idea === "string") state.idea = saved.idea;
    if (saved?.search in SEARCHES) state.search = saved.search;
    state.stored = stored;
    if (state.shelf === null) {
      const latest = library.playing(all())[0];
      if (shelves().includes(lastShelf)) state.shelf = lastShelf;
      else if (latest?.rating?.solved) {
        state.shelf = latest.rating.level;
        state.focus = latest.puzzle;
      }
    }
    if (!shelves().includes(state.shelf)) {
      const solved = library.solvedLevels(all());
      state.shelf = shelves().includes(STARTED) ? STARTED
        : LEVELS.includes(saved?.level) ? saved.level : LEVELS.find(l => !solved.has(l)) ?? 1;
    }
    state.focus ??= restore(state.shelf) || firstOf(state.shelf);
    onPosition({ level: state.shelf });
    render();
    offRated = library.onRated(next => { state.stored = next; render(); });
  }, error => { if (!gone) { state.error = error.message; render(); } });

  return {
    show({ level: target }) {
      if (state.loaded && target !== null && target !== state.shelf) pick(target);
    },
    destroy() {
      gone = true;
      stop();
      offRated();
      document.removeEventListener("keydown", onKey);
    },
  };
}
