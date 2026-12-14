// Puzzles: the library and the generator in one place (APP_CONCEPT.md §4,
// D64, D102). Three panes: the shelves (puzzles started, then the levels,
// each with a bar of how much of it is done), the shelf picked (its puzzles'
// faces, names and progress; a level's opens with a new one to make), and the
// puzzle in focus (its name, its face as the player left it, how it goes in
// words and drawn, never naming an idea, and one wide button at the foot:
// play it, make one, stop making it).
//
// A click, a tap or the keyboard puts a tile in focus; the button or Enter
// opens it. While a puzzle is made, the new tile shows the one the climbs
// stand on highest (service.generate).
//
// On the phone (D135) the top bar and the levels as tabs, then the shelf's
// tiles; a tap on a tile opens the puzzle in focus (or the new-puzzle form)
// as a sheet from the bottom.

import { columnFoot, columnHead, fitPages, focusList, h, icon, keepFocus, menuButton, onResize, phone, progress, shortcuts, wordSwitch } from "../dom.js";
import { PARALLEL, seed } from "../engine.js";
import { face } from "../face.js";
import { digitsOf } from "../geometry.js";
import * as library from "../library.js";
import { simple } from "../settings.js";
import * as store from "../store.js";
import { CEILING, solveDrawing } from "../strip.js";
import {
  ABOVE, APP, FEEL_ABOUT, FEELS, IDEAS, factLine, IDEA_ORDER, PUZZLES, REGIONS, SEARCHES, SHAPE_PAGE, SPOT_ABOUT, STARTED, climbLine, difficulty, elapsed, levelAbout, levelIdeas,
  madeLine, playLine, puzzleName, ratingName, sentence, sourceLine, spotting, waitLine,
} from "../text.js";
import { failure } from "./failure.js";

const LEVELS = Array.from({ length: CEILING }, (_, i) => i + 1);
const NEW = "new"; // a level's first tile: a puzzle to make there
const STORE_KEY = "puzzles"; // { level, search, idea, feel }: the level last picked, the search, key idea and feel asked
// The feels a made puzzle can be asked for (D131), in pairs of opposites; the
// engine says at which levels and which way each wants its reading (service.ideas).
const FEEL_PAIRS = [["earlier", "later"], ["one", "several"], ["apart", "chained"]];
const SEARCH_SIGN = { any: 0, less: -1, more: 1 };

export function mountPuzzles(root, { engine, position, onPosition, openPuzzle }) {
  const state = {
    loaded: false, stored: library.emptyLibrary(), error: null,
    shelf: position.level, search: "any", idea: "any", feel: "any", focus: null,
    ideaLevels: {}, feelsOffered: {}, // the key ideas and feels a made puzzle can be asked for (service.ideas)
    // A puzzle being made: { level, search, idea, feel, started, timer,
    // climbers: [{ controller, tried, rating, feel, from, made, spares }] },
    // a climb's `from` the search and feel reading where it reached the level
    // (what any would have made), `made` its last event, `spares` its puzzles
    // by level; one made: { level, puzzle, rating, search, idea, feel, met,
    // from, spare, ms }, `from` the made climb's search at the level.
    making: null, made: null, failed: null,
    formPage: 0, // the page of the new-puzzle form shown where it does not fit (dom.fitPages)
  };
  let offRated = () => {}; // stops hearing the background rating (library.onRated)
  let gone = false; // destroyed
  const plays = new Map(); // puzzle -> the player's 81 digits (0 where none), once loaded

  const railHost = h("nav", { class: "rail", "aria-label": REGIONS.shelves });
  const shelfHost = h("section", { class: "shelf", "aria-label": REGIONS.shelf });
  const sideHost = h("aside", { class: "side inspector", "aria-label": REGIONS.focus });
  // On the phone the puzzle in focus is a sheet over the shelf (D135).
  const sheet = h("div", { class: "menu more-sheet puzzle-sheet", popover: "", "aria-label": REGIONS.focus });
  const focusHost = () => (phone.matches ? sheet : sideHost);
  root.replaceChildren(railHost, shelfHost, sideHost, sheet);
  const k = PUZZLES.shortcuts;
  shortcuts([[["←", "→", "↑", "↓"], k.move], [["⇞", "⇟"], k.shelves], [["↵"], k.solve], [["N"], k.make], [["Esc"], k.stop]]);

  const all = () => library.entries(state.stored);
  const unsolvable = () => all().filter(e => e.rating && !e.rating.solved);
  const shelves = () => [
    ...(library.playing(all()).length ? [STARTED] : []), ...LEVELS, ...(unsolvable().length ? [ABOVE] : []),
  ];
  const isLevel = shelf => LEVELS.includes(shelf);
  const entryOf = puzzle => state.stored.entries[puzzle] ?? null;

  // A shelf's puzzles: started ones, the latest first; a level's, easiest to
  // spot first and the solved ones after (library.atLevel), one just made
  // first; above the ceiling, those the engine rates no level.
  function shelved(shelf = state.shelf) {
    if (shelf === STARTED) return library.playing(all());
    if (shelf === ABOVE) return unsolvable();
    const found = library.atLevel(all(), shelf);
    const made = found.findIndex(e => e.puzzle === state.made?.puzzle);
    return made > 0 ? [found[made], ...found.slice(0, made), ...found.slice(made + 1)] : found;
  }
  const firstOf = shelf => (shelved(shelf).find(e => !e.solved) ?? shelved(shelf)[0])?.puzzle ?? (isLevel(shelf) ? NEW : null);

  // The player's digits on a puzzle (Solve's sheet), loaded once; the face
  // shows them when they come.
  function playOf(puzzle) {
    if (!plays.has(puzzle)) {
      plays.set(puzzle, null);
      library.loadPlay(puzzle).then(saved => {
        const givens = digitsOf(puzzle);
        const mine = Array(81).fill(0);
        for (const fact of saved?.facts ?? []) if (fact.value && !givens[fact.cell]) mine[fact.cell] = fact.digit;
        plays.set(puzzle, mine);
        if (!gone) render();
      }, () => {});
    }
    return plays.get(puzzle);
  }

  // ---------- choosing ----------

  function pick(shelf) {
    if (!shelves().includes(shelf)) return;
    state.shelf = shelf;
    state.failed = null;
    state.focus = firstOf(shelf);
    onPosition({ level: shelf });
    save();
    render();
  }

  function focus(id) {
    if (state.focus === id) return;
    state.focus = id;
    render();
  }
  const rowFocus = focusList({
    host: shelfHost, rows: ".tile", current: () => state.focus, select: focus, render: () => render(),
    open: id => (id === NEW ? make() : null),
    tap: () => { if (phone.matches) { sheet.showPopover(); fitForm(); } },
    grid: true,
  });

  // The key ideas offered at the level (D73), and the one asked while it is.
  const offered = () => IDEA_ORDER.filter(idea => state.ideaLevels[idea]?.includes(state.shelf));
  const idea = () => (offered().includes(state.idea) ? state.idea : "any");
  // The search asked; simple mode asks none (D80), its player reads no search.
  const search = () => (simple() ? "any" : state.search);
  // The feels offered at the level (D131), and the one asked; simple mode asks none.
  const feels = () => FEEL_PAIRS.flat().filter(feel => state.feelsOffered[feel]?.levels.includes(state.shelf));
  const feel = () => (!simple() && feels().includes(state.feel) ? state.feel : "any");
  const ask = change => { Object.assign(state, change); save(); render(); };
  const save = () => store.set(STORE_KEY, {
    level: isLevel(state.shelf) ? state.shelf : null, search: state.search, idea: state.idea, feel: state.feel,
  });

  // ---------- making ----------

  // With any search, key idea and feel, a spare of the level is made at once;
  // else PARALLEL climbs run. With any search and feel the first to make the
  // puzzle wins; else the job waits for every climb and keeps the one furthest
  // along the feel, then the search, since a climb can end where no neighbour
  // moves it.
  // The puzzles the others stood on become spares (library.js); the winner's
  // are the made puzzle's neighbours, so they are let go.
  function make() {
    if (state.making || !isLevel(state.shelf)) return;
    const job = {
      level: state.shelf, search: search(), idea: idea(), feel: feel(), started: Date.now(), timer: null, climbers: [],
    };
    state.making = job;
    state.made = state.failed = null;
    state.focus = NEW;
    if (job.search !== "any" || job.idea !== "any" || job.feel !== "any") {
      climb(job);
      return render();
    }
    let spare = null;
    library.version(engine).then(ver => library.update(stored => {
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
      const shown = focusHost().querySelector(".elapsed");
      if (shown) shown.textContent = elapsed(Date.now() - job.started);
    }, 1000);
    for (let i = 0; i < PARALLEL; i++) {
      const climber = { controller: new AbortController(), tried: 0, rating: null, feel: null, from: null, made: null, failed: false, spares: new Map() };
      job.climbers.push(climber);
      engine("generate", { level: job.level, seed: seed(), search: job.search, idea: job.idea, feel: job.feel }, {
        signal: climber.controller.signal,
        onEvent(event) {
          if (state.making !== job) return;
          climber.tried = event.tried;
          if (event.type === "made") {
            climber.made = event;
            const done = job.climbers.filter(c => c.made);
            const pending = job.climbers.filter(c => !c.made && !c.failed);
            if (job.search === "any" && job.feel === "any") return finish(job, climber);
            if (!pending.length) return finish(job, best(done, job));
          }
          if (event.type === "climbed") {
            const r = event.rating;
            climber.rating = r;
            climber.feel = event.feel;
            climber.from = event.from;
            // One spare per level from each climb: its puzzles there are neighbours.
            if (!climber.spares.has(r.level)) climber.spares.set(r.level, r);
          }
          render();
        },
      }).catch(error => {
        if (error.cancelled || state.making !== job) return;
        climber.failed = true;
        const done = job.climbers.filter(c => c.made);
        const pending = job.climbers.filter(c => !c.made && !c.failed);
        if (!pending.length && done.length) return finish(job, best(done, job));
        if (!pending.length) {
          stop();
          state.failed = error.message;
          render();
        }
      });
    }
  }

  // The engine says where the winning climb reached the level and whether
  // it met the feel asked (service.generate).
  function finish(job, winner) {
    const { rating, met, from } = winner.made;
    stop(winner);
    library.update(stored => library.withEntry(stored, rating.puzzle, { source: "made", added: Date.now(), rating })).then(stored => {
      state.stored = stored;
      if (!gone) landed({ level: job.level, puzzle: rating.puzzle, rating, search: job.search, idea: job.idea, feel: job.feel, met, from: from.search,
        spare: false, ms: Date.now() - job.started });
    }, error => { if (!gone) { state.failed = error.message; render(); } });
  }

  // A made puzzle joins its shelf, first, and takes the focus from the new tile.
  function landed(made) {
    state.made = made;
    if (state.shelf === made.level && state.focus === NEW) state.focus = made.puzzle;
    render();
  }

  // Stop the job; every climb but the winner leaves its spares.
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

  // Of `climbers`, the one that stands highest, and at one level, the one
  // furthest along the feel asked for, then the search.
  function best(climbers, { search, feel }) {
    const sign = feel === "any" ? 0 : (state.feelsOffered[feel]?.sign ?? 0);
    const ahead = (c, top) => c.rating.level - top.rating.level
      || (feel === "any" ? 0 : (c.feel !== null) - (top.feel !== null) || sign * ((c.feel ?? 0) - (top.feel ?? 0)))
      || SEARCH_SIGN[search] * (c.rating.search - top.rating.search);
    return climbers.filter(c => c.rating).reduce((top, c) => (!top || ahead(c, top) > 0 ? c : top), null);
  }

  const climbing = () => (state.making ? best(state.making.climbers, state.making) : null);
  const makingHere = () => state.making?.level === state.shelf;

  // ---------- the shelves ----------

  // What a level's puzzles need beyond one option left: their ideas, in order.
  const needs = found => levelIdeas([...new Set(found.flatMap(e => (e.rating?.strip ?? []).flatMap(round => round.ideas)))]);

  // A shelf as the shelves show it: its name, its short label, its count, a
  // bar of how much of it is done (solved, then started, in the solved
  // colour) and the line of facts the phone's head gives it.
  function shelfInfo(shelf) {
    const found = shelved(shelf);
    if (shelf === STARTED) {
      return { name: PUZZLES.started, label: PUZZLES.started, figure: String(found.length), bar: null,
        aria: `${PUZZLES.started}: ${found.length}`, facts: factLine([PUZZLES.started, PUZZLES.count(found.length)]) };
    }
    const solved = found.filter(e => e.solved).length;
    const begun = found.filter(e => library.status(e) === "playing").length;
    const share = n => (found.length ? n / found.length : 0);
    const name = shelf === ABOVE ? PUZZLES.pastCeiling(CEILING) : PUZZLES.level(shelf);
    return { name, label: shelf === ABOVE ? `>${CEILING}` : String(shelf), figure: `${solved} / ${found.length}`,
      bar: progress([{ share: share(solved) }, { share: share(begun), kind: "begun" }]),
      aria: PUZZLES.shelf(name, solved, begun, found.length), facts: factLine([name, PUZZLES.solvedOf(solved, found.length)]) };
  }

  // The shelves: Started, then each level with its bar and count. On the
  // phone, the top bar (the menu, the page and the shelf's facts) over the
  // shelves as tabs, each a number over its bar, Started its pencil.
  function rail() {
    if (phone.matches) {
      return [
        h("div", { class: "phone-head" }, menuButton(), columnHead(APP.modes.puzzles, { facts: shelfInfo(state.shelf).facts })),
        h("nav", { class: "level-tabs", "aria-label": REGIONS.shelves }, shelves().map(shelf => {
          const info = shelfInfo(shelf);
          return h("button", {
            class: "level-tab", type: "button", "data-focus": `shelf-${shelf}`, "aria-current": shelf === state.shelf ? "true" : null,
            "aria-label": info.aria, title: info.name, onclick: () => pick(shelf),
          }, shelf === STARTED ? icon("solve") : h("span", { class: "level-tab-name", "aria-hidden": "true" }, info.label), info.bar);
        })),
      ];
    }
    const item = (shelf, { label, figure, bar, aria }) => h("li", {}, h("button", {
      class: `pick rail-item${shelf === STARTED ? " started" : ""}`, type: "button", "data-focus": `shelf-${shelf}`,
      "aria-current": shelf === state.shelf ? "true" : null, "aria-label": aria, onclick: () => pick(shelf),
    }, h("span", { class: "pick-name rail-name", "aria-hidden": "true" }, label), bar,
    h("span", { class: "rail-count", "aria-hidden": "true" }, figure)));
    return [
      shelves().includes(STARTED) ? h("ul", { class: "rail-list" }, item(STARTED, shelfInfo(STARTED))) : null,
      h("p", { class: "rail-head" }, PUZZLES.levels),
      h("ul", { class: "rail-list" }, shelves().filter(s => s !== STARTED).map(shelf => item(shelf, shelfInfo(shelf)))),
    ].filter(Boolean);
  }

  // A puzzle's tile: its face, the shape of its solve (an empty frame while it
  // is rated), its name, and only what sets it apart: how far the player got,
  // as a bar under the face and in words (with its level, on the shelf of
  // started puzzles), solved (a check on the face), or still being rated.
  function tile(entry) {
    const r = entry.rating;
    const failed = library.unrated.get(entry.puzzle);
    const name = nameOf(entry) ?? (failed ? PUZZLES.notRated : PUZZLES.beingRated);
    const play = library.status(entry) === "new" ? null : playLine(entry);
    const note = factLine([state.shelf === STARTED && r ? ratingName(r, CEILING, "name") : null, play]);
    const mine = entry.solved ? true : entry.played ? playOf(entry.puzzle) : null;
    return h("li", {}, h("a", {
      class: `pick tile ${library.status(entry)}`, href: `#solve/${entry.puzzle}`, "data-focus": `tile-${entry.puzzle}`,
      title: failed ? sentence(failed) : null,
      "aria-label": PUZZLES.tile(name, r ? ratingName(r, CEILING, "name") : null, play), ...rowFocus.row(entry.puzzle),
    },
    h("span", { class: "tile-face" }, face(entry.puzzle, { mine }),
      entry.solved ? h("span", { class: "tile-check", "aria-hidden": "true" }, "✓") : null),
    play ? progress([{ share: done(entry) }]) : null,
    solveDrawing(r),
    h("span", { class: "pick-name tile-name" }, name),
    note ? h("span", { class: "tile-note" }, note) : null));
  }

  // The level's first tile: a puzzle to make; while one is made, the one the
  // climbs stand on, its shape, and how far they got.
  function newTile() {
    const at = makingHere() ? climbing()?.rating ?? null : null;
    const note = makingHere() ? (at ? PUZZLES.soFar(at.level) : climbLine(null)) : null;
    return h("li", {}, h("button", {
      class: "pick tile make", type: "button", "data-focus": "tile-new", "aria-label": PUZZLES.newPuzzle, ...rowFocus.row(NEW),
    },
    h("span", { class: "tile-face" }, at ? face(at.puzzle) : h("span", { class: "plus", "aria-hidden": "true" }, "+")),
    solveDrawing(at),
    h("span", { class: "pick-name tile-name" }, PUZZLES.newPuzzle),
    note ? h("span", { class: "tile-note" }, note) : null));
  }

  function shelf() {
    const found = shelved();
    const title = state.shelf === STARTED ? PUZZLES.started : state.shelf === ABOVE ? PUZZLES.pastCeiling(CEILING) : PUZZLES.level(state.shelf);
    const about = state.shelf === ABOVE ? levelAbout(CEILING) : isLevel(state.shelf) && found.length
      ? needs(found).map(idea => h("a", { class: `idea tone-${idea}`, href: `#learn/${idea}`, "data-focus": `needs-${idea}`, title: PUZZLES.lesson(idea) },
        IDEAS[idea].name))
      : null;
    return [
      phone.matches ? null : columnHead(title),
      h("p", { class: "shelf-about" }, about),
      h("ul", { class: "tiles" }, ...(isLevel(state.shelf) ? [newTile()] : []), ...found.map(tile)),
    ];
  }

  // ---------- the puzzle in focus ----------

  // How much of a puzzle the player has done: its cells filled, of those to fill.
  function done(entry) {
    if (entry.solved) return 1;
    const empty = [...entry.puzzle].filter(d => d === "0").length;
    return entry.played && empty ? Math.max(0, 1 - entry.left / empty) : 0;
  }

  // A puzzle's name (library.names); null while it is not rated.
  let named = new Map();
  const nameOf = entry => named.get(entry.puzzle) ?? null;

  // Top to bottom: the name and a line of facts, the face as the player left
  // it, how the puzzle goes in words and drawn (never naming an idea, so
  // nothing tells how to solve it, D102), and at the foot the one wide button
  // over quiet links; a puzzle just made says there, where its making was
  // shown, how it went.
  function inspector() {
    if (state.focus === NEW) return making();
    const entry = entryOf(state.focus);
    if (!entry) return [];
    const r = entry.rating;
    const name = nameOf(entry) ?? PUZZLES.beingRated;
    const made = state.made?.puzzle === entry.puzzle ? state.made : null;
    const facts = [r ? ratingName(r, CEILING, "name") : null, library.status(entry) === "new" ? null : playLine(entry),
      made || entry.source === "starter" ? null : sourceLine(entry)];
    const peers = r ? all().filter(e => e.puzzle !== entry.puzzle && e.rating?.solved && e.rating.level === r.level).map(e => e.rating.search) : [];
    return [
      columnHead(name, { facts: factLine(facts) }),
      h("div", { class: "preview" }, face(entry.puzzle, { digits: true, mine: playOf(entry.puzzle), label: PUZZLES.preview(name) })),
      h("div", { class: "inspector-body" },
        h("p", { class: "difficulty" }, r ? difficulty(r, CEILING, r.solved ? spotting(r, peers) : null)
          : library.unrated.has(entry.puzzle) ? sentence(library.unrated.get(entry.puzzle)) : null),
        r ? solveDrawing(r, { size: "large", label: PUZZLES.shape }) : null),
      columnFoot(made ? [h("p", { class: "meta" }, madeLine(made))] : [],
        h("a", { class: "button wide primary", href: `#solve/${entry.puzzle}`, "data-focus": "action", "aria-keyshortcuts": "Enter" },
          h("span", {}, PUZZLES.play(entry.solved, entry.played)), h("kbd", { "aria-hidden": "true" }, "↵")),
        [simple() ? null : { icon: "analyse", word: PUZZLES.analyse, href: `#analyse/${entry.puzzle}`, "data-focus": "analyse" },
          r ? { icon: "info", word: SHAPE_PAGE.link, href: "#shape", "data-focus": "read-shape" } : null,
          made ? { icon: "puzzles", word: PUZZLES.another, "data-focus": "another", onclick: () => { state.focus = NEW; make(); } } : null]),
    ];
  }

  // A puzzle to make at the level, as one form: the idea asked of its hard
  // stretches (D73), each in its idea's colour, the chosen one ticked; in full
  // mode its spotting (D66). At the foot, over the button, how long it takes,
  // or while it is made where the climbs stand (the new tile shows the puzzle
  // they stand on). The form stays, fixed, while a puzzle is made, so nothing moves.
  function making() {
    const job = makingHere() ? state.making : null;
    const busy = Boolean(state.making);
    const option = (value, name, tone) => h("li", {}, h("button", {
      class: `ticked${tone ? ` tone-${tone}` : " any"}`, type: "button", "aria-pressed": idea() === value ? "true" : "false",
      "data-focus": `idea-${value}`, disabled: busy, onclick: () => ask({ idea: value }),
    }, h("span", { class: "ticked-dot", "aria-hidden": "true" }), h("span", { class: "ticked-name" }, name),
    h("span", { class: "ticked-check", "aria-hidden": "true" }, idea() === value ? "✓" : "")));
    const ideas = offered();
    const group = (label, control) => h("div", { class: "form-group", role: "group", "aria-label": label }, h("p", { class: "form-label" }, label), control);
    const ready = search() === "any" && idea() === "any" && feel() === "any"
      && state.stored.spares.some(r => r.level === state.shelf && !library.due(r));
    const offeredFeels = feels();
    const status = job
      ? [h("p", { class: "difficulty" }, climbLine(climbing()?.rating ?? null, job.level, job.search, climbing()?.from?.search ?? null, job.idea, job.feel)),
        h("p", { class: "meta" }, h("span", { class: "elapsed" }, elapsed(Date.now() - job.started)),
          PUZZLES.tried(job.climbers.reduce((sum, c) => sum + c.tried, 0)))]
      : state.making ? [h("p", { class: "difficulty" }, PUZZLES.busy(state.making.level))]
      : state.failed ? [h("p", { class: "bad" }, sentence(state.failed))]
      : [h("p", { class: "difficulty" }, ready ? PUZZLES.ready : waitLine(state.shelf, search() !== "any" || feel() !== "any"))];
    const button = job
      ? h("button", { class: "button wide", type: "button", "data-focus": "action", "aria-keyshortcuts": "Escape", onclick: () => { stop(); render(); } },
        h("span", {}, PUZZLES.stop), h("kbd", { "aria-hidden": "true" }, "Esc"))
      : h("button", { class: "button wide primary", type: "button", "data-focus": "action", "aria-keyshortcuts": "N", disabled: busy, onclick: make },
        h("span", {}, PUZZLES.make(state.shelf)), h("kbd", { "aria-hidden": "true" }, "N"));
    return [
      columnHead(PUZZLES.newPuzzle, { facts: PUZZLES.level(state.shelf) }),
      h("div", { class: "form" },
        ideas.length ? group(PUZZLES.keyStep, h("ul", { class: "ticked-list" },
          option("any", PUZZLES.any, null), ...ideas.map(i => option(i, IDEAS[i].name, i)))) : null,
        simple() ? null : group(PUZZLES.spotting, wordSwitch(PUZZLES.spotting, Object.entries(SEARCHES).map(([value, name]) => ({
          chosen: state.search === value, content: name, "data-focus": `search-${value}`, disabled: busy, onclick: () => ask({ search: value }),
        })), { title: SPOT_ABOUT })),
        // The feels as a word switch, each pair of opposites on a row; none
        // chosen is any, and the chosen one tapped again is any once more.
        simple() || !offeredFeels.length ? null : group(PUZZLES.feel, wordSwitch(PUZZLES.feel,
          FEEL_PAIRS.filter(pair => pair.every(f => offeredFeels.includes(f))).flat().map(value => ({
            chosen: feel() === value, content: FEELS[value], "data-focus": `feel-${value}`, disabled: busy,
            onclick: () => ask({ feel: feel() === value ? "any" : value }),
          })), { class: "switch pairs", title: FEEL_ABOUT }))),
      columnFoot(status, button),
    ];
  }

  // ---------- render ----------

  // A short screen shows the new-puzzle form a page of whole groups at a time.
  // On the phone the form sits in `sheet`, so wait until the sheet is open to measure.
  function fitForm() {
    if (phone.matches && !sheet.matches(":popover-open")) return;
    const form = focusHost().querySelector(".form");
    if (form) state.formPage = fitPages(form, { frame: focusHost(), at: state.formPage, pick: i => { state.formPage = i; render(); } });
  }

  const render = () => keepFocus(draw);
  phone.addEventListener("change", render);
  const offResize = onResize(() => { if (state.loaded) fitForm(); });

  function draw() {
    if (state.error) return root.replaceChildren(failure(state.error, { openPuzzle, title: PUZZLES.failed }));
    if (!state.loaded) return;
    named = library.names(all(), puzzleName);
    railHost.replaceChildren(...rail());
    shelfHost.replaceChildren(...shelf().filter(Boolean));
    // The puzzle in focus: its column, or on the phone its sheet (D135).
    if (phone.matches) {
      sideHost.replaceChildren();
      sheet.replaceChildren(h("div", { class: "sheet-grip", "aria-hidden": "true" }), ...inspector());
    } else {
      if (sheet.matches(":popover-open")) sheet.hidePopover();
      sheet.replaceChildren();
      sideHost.replaceChildren(...inspector());
    }
    fitForm();
    rowFocus.fit(shelfHost.querySelector(".tiles"));
  }

  function onKey(event) {
    if (!state.loaded || (event.target instanceof Element && event.target.closest("input, textarea, select, dialog"))) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const k = event.key;
    const onControl = event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement;
    if (k === "PageUp" || k === "PageDown") {
      const list = shelves();
      pick(list[Math.max(0, Math.min(list.length - 1, list.indexOf(state.shelf) + (k === "PageDown" ? 1 : -1)))]);
    } else if (rowFocus.step(k)) {
      // the arrows moved the focus (dom.focusList)
    } else if (k === "n" || k === "N") make();
    else if (k === "Escape" && state.making) { stop(); render(); }
    else if (k === "Enter" && !onControl && state.focus === NEW) make();
    else if (k === "Enter" && !onControl && entryOf(state.focus)) location.hash = `#solve/${state.focus}`;
    else return;
    event.preventDefault();
  }
  document.addEventListener("keydown", onKey);

  // Without the key ideas (the engine could not say) the making column offers
  // none; the puzzles still show, and a dead engine shows in their rating.
  const loading = [library.load(), store.get(STORE_KEY), engine("ideas", {}).catch(() => [])];
  Promise.all(loading).then(([stored, saved, offeredIdeas]) => {
    // Background rating goes on across screens (D122) even if Puzzles closed while loading.
    library.rateDue(engine);
    if (gone) return;
    state.loaded = true;
    state.ideaLevels = offeredIdeas.at(-1)?.levels ?? {};
    state.feelsOffered = offeredIdeas.at(-1)?.feels ?? {};
    if (typeof saved?.idea === "string") state.idea = saved.idea;
    if (saved?.search in SEARCHES) state.search = saved.search;
    if (FEEL_PAIRS.flat().includes(saved?.feel)) state.feel = saved.feel;
    state.stored = stored;
    if (!shelves().includes(state.shelf)) {
      const solved = library.solvedLevels(all());
      state.shelf = shelves().includes(STARTED) ? STARTED
        : LEVELS.includes(saved?.level) ? saved.level : LEVELS.find(l => !solved.has(l)) ?? 1;
    }
    state.focus = firstOf(state.shelf);
    onPosition({ level: state.shelf });
    render();
    offRated = library.onRated(next => { state.stored = next; render(); });
  }, error => { if (!gone) { state.error = error.message; render(); } });

  return {
    show({ level }) {
      if (state.loaded && level !== null && level !== state.shelf) pick(level);
    },
    destroy() {
      gone = true;
      stop();
      offRated();
      offResize();
      phone.removeEventListener("change", render);
      document.removeEventListener("keydown", onKey);
    },
  };
}
