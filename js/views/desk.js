// The landscape writing desk. Only the sheet changes under the player's hand.
// Keep the board and controls mounted through engine replies and rapid taps.
import { createBoard } from "../board.js";
import { brushLayer } from "../brush.js";
import { h, icon, keepFocus, keyDigit, onBackground, shortcuts } from "../dom.js";
import { digitsOf, key, sees, stepCell } from "../geometry.js";
import { face } from "../face.js";
import * as library from "../library.js";
import * as store from "../store.js";
import * as play from "../play.js";
import { completionSeal, digitSeal, levelSeal, stamp, titlePlate } from "../seals.js";
import { openSession } from "../session.js";
import { brushed } from "../settings.js";
import { boardView, focusMarks, fitCard, markStep, markText, proofContent, walkKey, walkStepper, withSelection } from "../step.js";
import { CEILING } from "../strip.js";
import { RIPPLE, writingFeedback } from "../writing.js";
import {
  APP, BOARD, NEXT_RUNG, NO_STEP, PAD, REGIONS, SCROLL, SOLVE, STEP, applyLabel, essential, factLine, playLine, stepPlace, puzzleName, ratingName,
  scrollText, stopLine, CALENDAR, PUZZLES,
} from "../text.js";
import { failure } from "./failure.js";
import { bookmark } from "./book.js";
import { dateOf, harder, layOut, pack as dailyPack } from "../daily.js";

const button = (name, onclick, ...children) => h("button", { type: "button", class: name, onclick }, children);
const pressed = (node, value) => node.setAttribute("aria-pressed", String(value));

// The lines of words in a block, top to bottom, each the box its text
// fills, in the block's own coordinates.
function textLines(block) {
  const box = block.getBoundingClientRect();
  const range = document.createRange();
  const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const lines = [];
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    range.selectNodeContents(node);
    for (const { left, right, top, bottom } of range.getClientRects()) {
      if (right <= left) continue;
      const line = lines.find(l => Math.abs(l.top + l.bottom - top - bottom) < l.bottom - l.top);
      if (!line) lines.push({ left, right, top, bottom });
      else Object.assign(line, { left: Math.min(line.left, left), right: Math.max(line.right, right),
        top: Math.min(line.top, top), bottom: Math.max(line.bottom, bottom) });
    }
  }
  return lines.sort((a, b) => a.top - b.top)
    .map(l => ({ x: l.left - box.left, y: l.top - box.top, w: l.right - l.left, h: l.bottom - l.top }));
}

// Brush words onto the page: line after line in reading order at one steady
// speed, each line's soft edge running left to right. Returns the animations.
// A block's mask belongs to its latest brush: an earlier one, cancelled,
// reports so only after the next has begun.
const FEATHER = 26;
const brushes = new WeakMap();
function brushIn(blocks, delay) {
  const lined = blocks.map(block => [block, textLines(block)]);
  const total = lined.reduce((sum, [, lines]) => sum + lines.reduce((s, l) => s + l.w + FEATHER, 0), 0);
  const duration = Math.min(620, Math.max(260, total / 2.4));
  let before = 0;
  return lined.filter(([, lines]) => lines.length).map(([block, lines]) => {
    const layers = lines.map(({ x, y, w, h }) => {
      const edge = `calc(var(--written) * ${total}px - ${before}px)`;
      before += w + FEATHER;
      return { image: `linear-gradient(90deg, #000 calc(${edge} - ${FEATHER}px), #0000 ${edge})`,
        position: `${x - 1}px ${y - 3}px`, size: `${w + 2}px ${h + 6}px` };
    });
    const mask = { maskImage: "image", maskPosition: "position", maskSize: "size" };
    for (const [property, part] of Object.entries(mask)) block.style[property] = layers.map(l => l[part]).join(", ");
    block.style.maskRepeat = "no-repeat";
    const animation = block.animate([{ "--written": 0 }, { "--written": 1 }], { delay, duration, fill: "backwards" });
    brushes.set(block, animation);
    animation.onfinish = animation.oncancel = () => {
      if (brushes.get(block) !== animation) return;
      for (const property of [...Object.keys(mask), "maskRepeat"]) block.style[property] = "";
    };
    return animation;
  });
}

// The red pencil circles each wrong entry, the same mark whether Prüfen or the
// hint shows them: a placement in its cell, a removal among the corner notes
// or, with the candidates showing, in its own slot. A duplicate keeps its
// underline beside the ring.
function ringWrong(view, mistakes) {
  for (const m of mistakes) {
    if (m.value) view.shade.set(m.cell, [...(view.shade.get(m.cell) ?? []), "ringed"]);
    else {
      view.marks.set(key(m), { mark: "struck", idea: null, ringed: true });
      const list = view.candidates[m.cell];
      if (list) view.candidates[m.cell] = [...new Set([...list, m.digit])].sort((a, b) => a - b);
    }
  }
}

// The page as the player left it. A removal fact (made in Solve) shows in ink
// among the corner notes. Leave both saved layers alone. While the position
// stream catches up, a new placement covers its own cell and takes its digit
// from the candidates of the cells it sees, as the engine's next position will:
// the rules, never reasoning (D93). A hint's step is marked on the engine's
// candidates less every crossed note, as the hint reasons past the crosses
// that hold (D172) without saying which do; the crossed ones then stand
// unmarked as the player left them (D179). With the notes showing the hint
// brings back only the candidates it marks or names, and its answer shows
// nothing else.
function page(board, givens, sheet, selection, candidates, shown = null) {
  const view = boardView(board, givens, BOARD.label);
  view.grid = play.writtenGrid(givens, sheet.facts);
  if (candidates) {
    view.grid.forEach((digit, cell) => {
      if (!digit || board.grid[cell] === digit) return;
      view.candidates.forEach((list, other) => {
        if (list && sees(cell, other)) view.candidates[other] = list.filter(d => d !== digit);
      });
    });
  }
  if (shown) {
    const crossed = view.candidates.map((list, cell) => list?.filter(d => play.noted(sheet.notes, cell, "crossed", d)) ?? []);
    view.candidates = view.candidates.map((list, cell) => list?.filter(d => !crossed[cell].includes(d)) ?? null);
    markStep(view, shown.move, { show: shown.show, ui: shown.ui, place: stepPlace(shown.move), proof: true });
    crossed.forEach((digits, cell) => {
      if (digits.length) view.candidates[cell] = [...new Set([...(view.candidates[cell] ?? []), ...digits])].sort((a, b) => a - b);
    });
  }
  // The answer shows only its own case: the step's marks, never the notes or
  // the other candidates.
  const answer = shown?.show >= 4;
  if (!candidates || answer) focusMarks(view);
  if (!candidates && !answer) {
    view.notes = { ...sheet.notes };
    for (const fact of sheet.facts) {
      if (fact.value || view.marks.has(key(fact))) continue;
      const notes = view.notes[fact.cell] ?? {};
      const corner = [...new Set([...(notes.corner ?? []), fact.digit])].sort();
      view.notes[fact.cell] = { ...notes, corner };
      view.marks.set(key(fact), { mark: "struck", idea: null });
    }
  }
  if (selection.length <= 1) return withSelection(view, selection[0] ?? null);
  view.selected = selection[0];
  view.also = new Set(selection.slice(1));
  return view;
}

// A trip to the book keeps the hand's place on the last unfinished sheet.
// The scroll, checks and undo history belong to one opening of the desk. The
// hand is stored under "hand" too, so the app's next start finds it (main.js).
let hand;
export const recall = async () => { hand ??= await store.read("hand"); };
export function mountDesk(root, options) {
  const { puzzle, engine, openPuzzle, sample, daily = false } = options;
  const givens = digitsOf(puzzle);
  let { selection = [], candidates = false, mode = "place", pencil = "centre" } =
    hand?.puzzle === puzzle ? hand : {};
  // The hint (D44): whether its scroll is unrolled, the rung read on this page
  // (kept while it is rolled up), which move of the round is shown, an optional
  // cell-local proof request, how its step is read, and whether the wrong
  // digits show. A change of facts starts the page's hint over.
  let reading = false;
  let rung = 0;
  let ui = { raw: false, walk: null, page: 0 };
  let mistakesShown = false;
  let hintCell = null; // empty cell selected when Tipp opened
  let hintIndex = 0;
  let local = null; // null | { cell, pending, move, status, error }
  let localCall = null;
  function cancelLocal() {
    localCall?.abort();
    localCall = null;
  }
  const session = openSession(options, {
    early: true,
    render,
    failed: error => root.replaceChildren(failure(error.message, { openPuzzle, title: SOLVE.failed })),
    resetHelp() {
      cancelLocal();
      reading = false;
      rung = 0;
      ui = { raw: false, walk: null, page: 0 };
      mistakesShown = false;
      hintCell = null;
      hintIndex = 0;
      local = null;
    },
  });
  const { state, travel } = session;
  // The Sudoku of the day has only its pens: no candidates, checks or hints, and
  // no starting over.
  let leaf = daily ? undefined : null; // its entry, undefined until the library says
  if (daily) library.load().catch(() => null).then(stored => { leaf = stored?.entries[puzzle] ?? null; render(); });
  const today = () => leaf?.source === "daily" && leaf.date === dateOf();
  // An app put away is often closed without a word, so the hand is kept then,
  // after the ink (session.js), and not with every entry, which would delay it.
  function keepHand() {
    if (!state.board) return;
    hand = !state.solved && play.begun(state.history.sheet) ? { puzzle, selection, candidates, mode, pencil } : null;
    store.set("hand", hand);
  }
  const onHidden = () => { if (document.hidden) keepHand(); };
  document.addEventListener("visibilitychange", onHidden);
  const feedback = writingFeedback();
  let progress;
  const boardHost = h("div", { class: "board-host" });
  function select(cell, extend = false, toggle = false) {
    if (state.solved) return;
    const rest = selection.filter(c => c !== cell);
    if (toggle && rest.length < selection.length) selection = rest;
    else selection = extend ? [cell, ...rest] : [cell];
    render();
  }

  function clearSelection() {
    selection = [];
    render();
  }

  let release = false;
  let dismiss = false;
  const board = createBoard(boardHost, {
    interactive: true, underlay: brushed() ? brushLayer() : null,
    onPress(cell, { add }) {
      dismiss = !question.hidden;
      if (dismiss) return dismissRestart();
      if (reading) {
        selection = []; // a board tap chooses a new target, even on the previous cell
        rollUp();
      }
      release = !add && selection.length === 1 && selection[0] === cell;
      if (!release) select(cell, add, add);
    },
    onDrag(cell) {
      release = false;
      if (!dismiss) select(cell, true);
    },
    onRelease(cell) {
      if (!dismiss && release && selection[0] === cell) clearSelection();
      release = false;
    },
  });
  const stroke = h("i", { class: "stroke", role: "progressbar", "aria-valuemin": 0 });
  const message = h("span", { class: "message", "aria-live": "polite", hidden: true });
  const reveal = button("reveal", toggleCandidates, icon("candidates"), SOLVE.candidates);
  reveal.setAttribute("aria-keyshortcuts", "C");
  const seal = h("div", { class: "completion-seal", hidden: true }, completionSeal());
  // Travelling through history never replays the finish (see settle).
  let wrote = false; // the sheet's last change was written, not travelled to
  const back = step => {
    if (step === play.undo ? undo.disabled : redo.disabled) return;
    checked = null;
    wrote = false;
    travel(step);
  };
  const undo = button("undo", () => back(play.undo), icon("undo"));
  const redo = button("redo", () => back(play.redo), icon("redo"));
  undo.setAttribute("aria-label", SOLVE.undo);
  redo.setAttribute("aria-label", SOLVE.redo);
  const arrows = h("div", { class: "history-arrows" }, undo, redo);
  const footer = h("footer", {}, arrows, stroke, message, daily ? null : reveal, seal);
  const title = h("h1");
  const difficulty = h("div", { class: "difficulty", role: "img", hidden: true });
  let pictured = null;
  // The crest and name share a title plate in the level's ink, drawn to the
  // plate's size whenever that or the level changes. Tapping it asks whether to
  // begin again.
  const restart = button("title-key", ask);
  restart.setAttribute("aria-label", SOLVE.restart);
  const plate = h("div", { class: "plate" }, difficulty, title, daily ? null : restart);
  let inked = null;
  function drawPlate() {
    const { offsetWidth: width, offsetHeight: height } = plate;
    if (!width || !height) return;
    plate.querySelector(":scope > svg")?.remove();
    plate.prepend(titlePlate(width, height, inked));
  }
  const sizes = new ResizeObserver(() => {
    drawPlate();
    if (reading) render();
  });
  sizes.observe(plate);

  // Inspect the rules without changing what the next tile will write.
  function toggleCandidates() {
    if (daily) return;
    candidates = !candidates;
    render();
  }

  // One pen is up at a time: the brush, the pencil or the red pencil (Prüfen).
  function choose(tool) {
    checked = null;
    mode = tool;
    if (mode !== "place") {
      pencil = mode;
      candidates = false;
    }
    render();
  }

  const brush = button("brush", () => choose("place"), h("i"), h("span", {}, PAD.modes.place.word));
  const lead = button("cedar", () => choose(pencil), h("i"), h("span", {}, SOLVE.notes));
  lead.setAttribute("aria-label", SOLVE.notes);
  const positions = ["centre", "corner"].map(kind => button(kind, () => choose(kind), h("span", {}, PAD.modes[kind].word)));
  const switcher = h("div", { class: "positions" }, positions);
  const tools = h("div", { class: "instruments" }, brush, h("div", { class: "pencil" }, lead, switcher));

  function targets(tool) {
    if (state.solved) return [];
    if (tool === "place") return selection.length === 1 && !givens[selection[0]] ? selection : [];
    return selection.filter(cell => !givens[cell] && !session.facts().some(f => f.cell === cell && f.value));
  }

  function write(digit, tool = mode) {
    const cells = targets(tool);
    if (!cells.length) return;
    if (tool !== "place") candidates = false; // show the edit in the player's notes
    checked = null;
    commit(play.pressTile(state.history.sheet, cells, tool, digit));
  }

  function commit(sheet) {
    wrote = true;
    const before = session.notes();
    const lifted = feedback.lift(board.element, session.facts(), sheet.facts);
    const added = session.change(sheet);
    lifted();
    const crosses = before === sheet.notes ? [] : play.crossed(sheet.notes)
      .filter(f => !play.noted(before, f.cell, "crossed", f.digit));
    feedback.strike(board.element, crosses, added.filter(f => !f.value), candidates);
    feedback.place(board.element, added.filter(f => f.value), progress, tiles);
  }
  const tiles = Array.from({ length: 9 }, (_, i) => button("paper-key", () => write(i + 1), h("span", {}, i + 1), digitSeal(i + 1)));
  const pad = h("div", { class: "keypad" }, tiles);
  // The tray under the tiles holds the pens, and below them the red pencil that
  // checks, the eraser and the scroll that holds the hint.
  // The red pencil is the third pen: taken up, it puts the others
  // down, circles each wrong entry and says how many in the footer in place
  // of the progress stroke. Put down again, by another pen or by any change
  // to the sheet (the next edit writes with the pen last used), the footer
  // shows the stroke. It waits, faded, while there is nothing to check.
  let checked = null; // the sheet as it was checked, and its wrong entries
  const check = button("check", () => {
    checked = standing() ? null : { sheet: state.history.sheet, mistakes: state.mistakes };
    render();
    if (checked) feedback.circle(board.element);
  }, h("i"), SOLVE.check);
  const standing = () => (checked?.sheet === state.history.sheet ? checked : null);
  const eraser = button("eraser", ask, h("i"), SOLVE.erase);
  eraser.setAttribute("aria-label", `${SOLVE.erase}: ${SOLVE.restart}`);
  const hint = button("hint", () => unroll(), h("i"), NEXT_RUNG[0]);
  hint.setAttribute("aria-keyshortcuts", "H");
  const tray = h("div", { class: "tray" }, tools, daily ? null : h("div", { class: "aids" }, check, eraser, hint));
  function erase() {
    if (state.solved) return;
    checked = null;
    commit(play.erase(state.history.sheet, selection));
  }

  // The hint is a hanging scroll taken from the tray and unrolled from the top
  // of the box over the title slip, the tiles and the tray (D164). Its paper says one
  // rung at a time, nothing said before: the board keeps where to look. The
  // words take the largest size the paper holds; a step too long even then
  // shows a page at a time. Its strips, bands, name and action are in the
  // idea's colour, as the step's marks on the board are.
  const forLine = h("p", { class: "for-cell", hidden: true });
  const titleLine = h("h2", { class: "idea", id: "scroll-title" });
  const words = h("div", { class: "words" });
  const foot = h("div", { class: "foot" });
  const paper = h("div", { class: "honshi", tabindex: -1, "aria-labelledby": "scroll-title" },
    forLine, h("div", { class: "head" }, titleLine, h("i")), words, foot);
  function hangingScroll(label, content, close) {
    const roller = button("jiku", close, h("span", {}, h("i")));
    roller.setAttribute("aria-label", SOLVE.rollUp);
    return h("section", { class: "kakejiku", hidden: true, "aria-label": label, "aria-live": "polite" },
      h("i", { class: "rod" }), h("div", { class: "mount" }, h("div", { class: "silk" }, content)), roller);
  }
  const scroll = hangingScroll(NEXT_RUNG[0], paper, () => rollUp(true));
  sizes.observe(scroll);
  const blocked = () => state.unique === null || (state.solvable === false && !state.mistakes.length);
  const touches = (step, cell) => cell !== null && essential(step.conclusions).some(f => f.cell === cell);
  function roundMoves() {
    const list = state.current && !state.error && !blocked() && !state.mistakes.length ? state.next?.moves ?? [] : [];
    if (hintCell === null || list.length <= 1) return list;
    return [...list].sort((a, b) => Number(touches(b, hintCell)) - Number(touches(a, hintCell)));
  }
  const move = () => {
    if (local) return local.move ?? null;
    const list = roundMoves();
    return list.length ? list[hintIndex % list.length] : null;
  };
  // The step the board marks: from Wo suchen on, while the scroll is open.
  const shown = () => (reading && rung >= 2 && move() ? { move: move(), show: rung, ui } : null);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  // The paper falls from its rod as the roller drops to the foot of the box,
  // and is rolled back the same way.
  function sway(sheet, opening) {
    if (motion.matches) return null;
    const mount = sheet.querySelector(".mount");
    const drop = mount.offsetHeight;
    const timing = { duration: opening ? 460 : 300, easing: opening ? "cubic-bezier(.2,.7,.2,1)" : "ease-in" };
    // The window comes down with the roller while the silk hangs still behind it.
    const slide = (node, from) => {
      const frames = [{ transform: `translateY(${from}px)` }, { transform: "none" }];
      return node.animate(opening ? frames : frames.reverse(), timing);
    };
    slide(mount, -drop);
    slide(mount.firstChild, drop);
    return slide(sheet.querySelector(".jiku"), -drop);
  }

  // The first time the scroll opens on this page its roller's arrows lift
  // once, to show where it rolls up again.
  let nudged = false;
  function unroll() {
    if (state.solved || reading) return;
    const cell = selection[0] ?? null;
    const empty = cell !== null && !givens[cell] && !play.writtenGrid(givens, state.history.sheet.facts)[cell];
    const focus = empty ? cell : null;
    if (focus !== hintCell) {
      cancelLocal();
      hintCell = focus;
      hintIndex = 0;
      local = null;
    }
    reading = true;
    rung = Math.max(rung, 1);
    render();
    const opened = sway(scroll, true);
    if (opened && !nudged) {
      nudged = true;
      for (const pseudoElement of ["::before", "::after"]) {
        scroll.querySelector(".jiku i").animate([{}, { translate: "0 -3px", offset: .3 }, {}, { translate: "0 -2px", offset: .7 }, {}],
          { duration: 900, delay: 700, easing: "ease-in-out", pseudoElement });
      }
    }
    paper.focus({ preventScroll: true });
  }

  function anotherHint() {
    const list = roundMoves();
    if (list.length <= 1) return;
    paper.focus({ preventScroll: true });
    rewrite(() => {
      hintIndex = (hintIndex + 1) % list.length;
      ui = { raw: false, walk: null, page: 0 };
      render();
    });
  }

  function askLocal(cell) {
    cancelLocal();
    const call = localCall = new AbortController();
    local = { cell, pending: true, move: null, status: null, error: null };
    ui = { raw: false, walk: null, page: 0 };
    rung = 1;
    render();
    const crossed = play.crossed(session.notes());
    const burden = state.next?.burden ?? 1;
    const max_effort = state.rating?.solved
      ? Math.min(CEILING, Math.max(2, state.rating.level, burden))
      : Math.min(CEILING, Math.max(2, burden + 2));
    engine("ask", { puzzle, facts: session.facts(), ...(crossed.length ? { crossed } : {}), cell, max_effort }, {
      signal: call.signal,
      onEvent(event) {
        if (localCall !== call) return;
        if (event.type === "answer") {
          local = { cell, pending: false, move: event.move ?? null, status: event.status, error: null };
          render();
        }
      },
    }).catch(error => {
      if (error.cancelled || localCall !== call) return;
      local = { cell, pending: false, move: null, status: null, error: error.message };
      render();
    });
  }

  function leaveLocal() {
    cancelLocal();
    paper.focus({ preventScroll: true });
    rewrite(() => {
      local = null;
      rung = 1;
      ui = { raw: false, walk: null, page: 0 };
      render();
    });
  }

  function rollUp(refocus = false) {
    if (!reading) return;
    reading = false;
    ui.walk = null;
    ui.row = null;
    const finishRoll = () => {
      render();
      if (refocus && !hint.disabled) hint.focus({ preventScroll: true });
    };
    const rolled = sway(scroll, false);
    if (!rolled) return finishRoll();
    scroll.classList.add("rolling");
    rolled.finished.then(() => {
      scroll.classList.remove("rolling");
      finishRoll();
    }, () => {});
  }

  // The paper says something new: the words standing lift off, as erased
  // ink does, and the new ones are brushed on in reading order. The rule
  // under the title stays; a title of more or fewer lines moves it, and it
  // glides there once the old title is gone.
  let rewriting = [];
  function rewrite(change) {
    rewriting.forEach(animation => animation.cancel());
    if (motion.matches) return change();
    const box = paper.getBoundingClientRect();
    const rule = titleLine.nextElementSibling;
    const was = rule.getBoundingClientRect().top;
    const copies = [titleLine, words].map(part => {
      const { left, top, width, height } = part.getBoundingClientRect();
      const copy = part.cloneNode(true);
      copy.removeAttribute("id");
      copy.setAttribute("aria-hidden", "true");
      Object.assign(copy.style, { position: "absolute", margin: 0, pointerEvents: "none", width: `${width}px`, height: `${height}px`,
        left: `${left - box.left - paper.clientLeft}px`, top: `${top - box.top - paper.clientTop}px` });
      return copy;
    });
    change();
    paper.append(...copies);
    rewriting = copies.map(copy => {
      const fade = copy.animate([{ opacity: 1 }, { opacity: 0, filter: "blur(1.2px)" }], { duration: 110, easing: "ease-in", fill: "forwards" });
      fade.onfinish = fade.oncancel = () => copy.remove();
      return fade;
    });
    const moved = was - rule.getBoundingClientRect().top;
    if (moved) rewriting.push(rule.animate([{ translate: `0 ${moved}px` }, {}], { delay: 100, duration: 220, easing: "cubic-bezier(.3,.6,.4,1)", fill: "backwards" }));
    // Cards and buttons are not lines of words: they come up whole.
    const lined = words.querySelector("button:not(.case-row), .case, svg") ? [titleLine] : [titleLine, words];
    rewriting.push(...brushIn(lined, 100));
    if (lined.length === 1) rewriting.push(words.animate([{ opacity: 0 }, {}], { delay: 100, duration: 240, fill: "backwards" }));
  }

  function climb() {
    if (!move() || rung >= 4) return;
    paper.focus({ preventScroll: true });
    rewrite(() => {
      rung++;
      ui.page = 0;
      render();
    });
  }

  // The step's conclusions are written in as the player's own, helped, while
  // the scroll rolls up as its roller would.
  function writeIn(step) {
    let facts = session.facts();
    for (const fact of essential(step.conclusions)) facts = fact.value ? play.place(facts, fact.cell, fact.digit) : [...facts, fact];
    selection = [];
    rollUp();
    commit(play.sheet(facts, session.notes()));
  }

  // A hint and a walk share the same paper. Keep the claim in sight when
  // following the evidence, and the stamp outside the paged area.
  function said(view) {
    const plain = { tone: "none", head: NEXT_RUNG[0] };
    if (state.error) return { ...plain, body: [state.error] };
    if (state.current && blocked()) return { ...plain, body: [SCROLL.none] };
    if (state.current && state.mistakes.length) {
      const n = state.mistakes.length;
      if (mistakesShown) return { ...plain, body: state.mistakes.map(SCROLL.mistake) };
      return { ...plain, body: [SCROLL.wrong(n)],
        action: { label: SCROLL.reveal(n), run: () => rewrite(() => { mistakesShown = true; render(); }) } };
    }
    if (local) {
      const back = { label: SCROLL.allMoves, run: leaveLocal };
      if (local.error) return { ...plain, forCell: local.cell, body: [local.error], links: [back] };
      if (local.pending) return { ...plain, forCell: local.cell, body: [SOLVE.lookingAsk], searching: true, links: [back] };
      if (!local.move) {
        const msg = local.status === "limited" ? SCROLL.localLimited(local.cell) : SCROLL.localNone(local.cell);
        return { ...plain, body: [msg], links: [back] };
      }
    }
    if (!local && (!state.current || !state.next)) return { ...plain, body: [SOLVE.looking], searching: true,
      action: { label: NEXT_RUNG[Math.min(rung, 3)] } };
    if (!local && state.next.stop) return { ...plain, body: [
      ...(state.unique === false ? [SCROLL.several] : []), state.next.limited ? stopLine(true) : NO_STEP,
    ] };
    const step = move();
    const links = [];
    if (local) {
      links.push({ label: SCROLL.allMoves, run: leaveLocal });
    } else {
      if (roundMoves().length > 1 && !ui.walk) links.push({ label: SCROLL.anotherHint, run: anotherHint });
      if (hintCell !== null && !touches(step, hintCell) && !ui.walk) {
        links.push({ label: SCROLL.lookIn(hintCell), run: () => askLocal(hintCell) });
      }
    }
    if (rung < 4) {
      const [head, ...body] = scrollText(step, rung);
      const forCell = local ? local.cell : hintCell !== null && touches(step, hintCell) ? hintCell : null;
      return { tone: step.idea, forCell, head, body, links, action: { label: NEXT_RUNG[rung], run: climb } };
    }
    const { head, body, follow } = proofContent(view, step, ui, render, "desk");
    const page = { tone: step.idea, head, body, links, answer: !ui.raw && !ui.walk };
    page.action = ui.walk
      ? { label: STEP.done, run: () => { ui.walk = null; paper.focus({ preventScroll: true }); render(); } }
      : { label: applyLabel(step), run: () => writeIn(step), apply: true };
    if (ui.walk) page.follow = walkStepper(step, ui, render);
    else if (follow) page.follow = button("follow step-raw", () => {
      paper.focus({ preventScroll: true });
      follow.run();
    }, follow.label);
    return page;
  }

  function drawScroll(view) {
    const { tone, forCell = null, head, body, searching, follow, links = [], action, answer } = said(view);
    scroll.className = `kakejiku tone-${tone}`;
    forLine.hidden = forCell === null;
    forLine.textContent = forCell === null ? "" : SCROLL.forCell(forCell);
    titleLine.textContent = head;
    const lines = body.map(line => typeof line === "string"
      ? h("p", { class: searching ? "saying searching" : "saying" }, line) : line);
    words.replaceChildren(h("div", { class: answer ? "step answer" : "step" }, lines));
    const altRow = links.length ? h("div", { class: "scroll-links" },
      links.map((item, i) => button(`scroll-alt`, item.run, item.label))) : null;
    const key = action && h("button", {
      type: "button", class: `act${action.apply ? " apply" : ""}`, disabled: !action.run, onclick: action.run,
      "aria-keyshortcuts": action.apply ? "Enter" : action.run === climb ? "H" : null,
    }, action.label);
    foot.replaceChildren(...[follow, altRow, key].filter(Boolean));
    if (key) key.prepend(stamp(key.offsetWidth, key.offsetHeight, action.apply));
    markText(words, view);
    words.style.fontSize = "";
    const start = Math.floor(parseFloat(getComputedStyle(words).fontSize));
    for (let size = start; size >= 17 && words.scrollHeight > words.clientHeight; size--) {
      words.style.fontSize = `${size}px`;
    }
    fitCard(words, ui, render, words, foot);
  }

  // The finished page puts the tray and tiles away. The box says the page is
  // solved and when, over a faint blossom like a finished digit's (D178), and
  // offers what follows once the library names it: today's harder leaf, else the
  // level's next puzzle in the book. Undo takes the finish back.
  const dated = h("p", { class: "dated" });
  const solved = h("div", { class: "solved" }, digitSeal("finish"), h("h2", {}, SOLVE.finished), dated);
  const finish = h("section", { class: "finish", hidden: true, "aria-label": SOLVE.next });
  const following = (caption, next, name, attrs) => h("a", { class: "next", ...attrs },
    h("small", {}, caption), h("span", { class: "paper-key" }, face(next.puzzle), h("span", {}, name)));
  const analysis = h("a", { class: "level", href: `#analyse/${puzzle}` }, PUZZLES.analyse);
  let offered;
  async function offerNext() {
    if (offered === state.rating) return;
    const rating = offered = state.rating;
    const level = rating?.solved ? rating.level : null;
    finish.replaceChildren(solved);
    const [stored, ratings] = await Promise.all([library.load().catch(() => null), today() ? dailyPack() : null]);
    if (offered !== rating) return;
    const leafAfter = ratings && stored && harder(stored, ratings, leaf);
    if (leafAfter) {
      return finish.replaceChildren(solved, following(CALENDAR.another, leafAfter, CALENDAR.grades[leafAfter.grade], {
        href: `#daily/${leafAfter.puzzle}`,
        onclick: event => {
          event.preventDefault();
          layOut(leafAfter.grade).then(next => { location.hash = `#daily/${next}`; }, () => {});
        },
      }), h("div", { class: "more" }, analysis));
    }
    const shelf = {
      href: level ? `#puzzles/${level}` : "#puzzles",
      onclick: () => {
        if (level && stored?.entries[puzzle]?.source === "starter") bookmark(level, puzzle);
      },
    };
    const next = level && stored && library.nextAt(library.starters(stored), level, puzzle);
    finish.replaceChildren(solved, ...(next ? [
      following(SOLVE.next, next, library.names(library.entries(stored), puzzleName).get(next.puzzle),
        { href: `#desk/${next.puzzle}`, onclick: () => bookmark(level, next.puzzle) }),
      h("div", { class: "more" }, h("a", { class: "level", ...shelf }, SOLVE.shelf(level)), analysis),
    ] : [h("a", { class: "paper-key next", ...shelf }, h("span", {}, SOLVE.another(level))), h("div", { class: "more" }, analysis)]));
  }
  const controls = h("div", { class: daily ? "implements pens" : "implements" }, pad, tray, finish);
  // A tap on the blossom or empty wood brings the choices forward.
  finish.addEventListener("click", () => finish.classList.remove("arriving"));

  // When the player's own stroke (or Tipp's step) solves the page, its ripple
  // crosses the board and the instruments are put down; then the seal stamps the page, the box
  // dates it and the next puzzle comes last (tablet goal 6). Resume, undo,
  // redo and reduced motion show the finished page at once.
  let finished = false;
  let away = null; // the tiles and tray fading as they are put down
  function settle() {
    away = [pad, tray].map(node => node.animate([{ opacity: 0, translate: "0 6px" }],
      { delay: RIPPLE - 240, duration: 240, easing: "ease-in", fill: "forwards" }));
    away[0].finished.then(() => {
      if (!away) return;
      const fades = away;
      away = null;
      finish.classList.add("arriving");
      seal.classList.add("stamping");
      render();
      fades.forEach(fade => fade.cancel());
    }, () => {});
  }
  function unsettle() {
    away?.forEach(fade => fade.cancel());
    away = null;
    finish.classList.remove("arriving");
    seal.classList.remove("stamping");
  }
  const cancel = button("cancel", dismissRestart, APP.cancel);
  const confirm = button("paper-key", () => {
    selection = [];
    candidates = false;
    mode = "place";
    checked = null;
    dismissRestart();
    wrote = false;
    session.restart();
  }, SOLVE.restart);
  const question = hangingScroll(SOLVE.restartQuestion, h("div", { class: "honshi restart" },
    h("h2", {}, SOLVE.restartQuestion), h("p", {}, SOLVE.restartMessage), confirm, cancel), dismissRestart);
  question.classList.add("tone-none");
  let opener;
  function ask(event) {
    opener = event.currentTarget;
    controls.inert = plate.inert = true;
    question.hidden = false;
    updateMargin();
    sway(question, true);
    cancel.focus({ preventScroll: true });
  }
  function dismissRestart() {
    question.hidden = true;
    controls.inert = plate.inert = false;
    updateMargin();
    opener.focus({ preventScroll: true });
  }
  function updateMargin() {
    const confirming = !question.hidden;
    undo.disabled = confirming || !state.history.past.length;
    redo.disabled = confirming || !state.history.future.length;
    reveal.disabled = confirming || state.solved || daily;
  }
  updateMargin();
  root.replaceChildren(
    h("section", { class: brushed() ? "folio brushed" : "folio", "aria-label": REGIONS.board },
      h("div", { class: "folio-cover" }), boardHost, footer),
    h("div", { class: "writing" },
      h("section", { class: "suzuri", "aria-label": REGIONS.digits },
        h("header", {}, plate), controls, scroll, question)));

  function render() {
    if (!state.board) {
      if (state.error) root.replaceChildren(failure(state.error, { openPuzzle, back: state.refused ? sample : null }));
      return;
    }
    if (leaf === undefined) return;
    const { sheet } = state.history;
    if (state.solved) reading = false;
    if (state.solved !== finished) {
      finished = state.solved;
      if (!finished) unsettle();
      else if (wrote && !motion.matches) settle();
    }
    const down = state.solved && !away; // the instruments are put down
    const view = page(state.board, givens, sheet, state.solved || reading ? [] : selection, candidates, shown());
    progress = play.progress(view.grid);
    for (const cell of progress.duplicates) view.shade.set(cell, ["clash"]);
    if (reading && state.current && mistakesShown) ringWrong(view, state.mistakes);
    else if (standing()) ringWrong(view, standing().mistakes);
    board.render(view);
    feedback.render(board.element, sheet.facts, reading || Boolean(standing()), candidates);
    title.textContent = today() ? CALENDAR.title : state.name ?? SOLVE.title;
    if (state.rating && pictured !== state.rating) {
      pictured = state.rating;
      const label = ratingName(pictured, CEILING, "name");
      difficulty.hidden = false;
      difficulty.title = label;
      difficulty.setAttribute("aria-label", label);
      const { level } = pictured;
      const numbered = pictured.solved && Number.isInteger(level) && level >= 1 && level <= CEILING;
      difficulty.replaceChildren(numbered ? levelSeal(level) : ratingName(pictured, CEILING, "figure"));
      inked = numbered ? level : null;
      drawPlate();
    }
    // The footer's stroke grows from the left along a fixed rule with the cells
    // the player filled. The seal stamps where the candidates were.
    const left = view.grid.filter(d => !d).length;
    const open = givens.filter(d => !d).length;
    footer.style.setProperty("--filled", 1 - left / Math.max(1, open));
    stroke.setAttribute("aria-valuemax", open);
    stroke.setAttribute("aria-valuenow", open - left);
    stroke.setAttribute("aria-valuetext", factLine([playLine({ solved: state.solved, played: true, left })]));
    const wrong = standing()?.mistakes.length;
    const said = state.error ?? (state.current && blocked() ? SCROLL.none : null)
      ?? (standing() && (wrong ? SCROLL.wrong(wrong) : SCROLL.right));
    message.classList.toggle("bad", Boolean(wrong));
    check.disabled = Boolean(!standing() && (!state.current || state.solved || !view.grid.some((d, i) => d && !givens[i])));
    pressed(check, Boolean(standing()));
    message.textContent = said ?? "";
    message.hidden = !said;
    stroke.hidden = Boolean(said);
    seal.hidden = !down;
    reveal.classList.toggle("away", state.solved);
    tray.hidden = pad.hidden = down;
    finish.hidden = !down;
    if (state.solved) {
      dated.textContent = SOLVE.dated(state.solvedOn ?? Date.now());
      offerNext();
    }
    pressed(reveal, candidates);
    updateMargin();
    pressed(brush, mode === "place" && !standing());
    pressed(lead, mode !== "place" && !standing());
    switcher.hidden = mode === "place" || Boolean(standing());
    for (const pos of positions) pressed(pos, mode === pos.className);
    pad.dataset.tool = mode;
    pad.classList.toggle("resting", !selection.length);
    const cells = targets(mode);
    const enabled = cells.length > 0;
    tiles.forEach((tile, i) => {
      const d = i + 1;
      const status = enabled ? play.tile(sheet, cells, mode, d) : "up";
      tile.disabled = !enabled;
      pressed(tile, status !== "up");
      tile.classList.toggle("crossed", status === "struck");
      const complete = progress.digits.has(d);
      tile.classList.toggle("complete", complete);
      if (complete) tile.setAttribute("aria-description", SOLVE.allNine(d));
      else tile.removeAttribute("aria-description");
      const next = mode === "corner" && status !== "up"
        ? (status === "struck" ? SOLVE.erase : SOLVE.crossOut) : "";
      const action = next ? `${d}, ${next}` :
        mode === "place" && status === "down" ? `${SOLVE.erase} ${d}` :
        mode === "place" ? SOLVE.place(d) : SOLVE.note(mode, d);
      tile.setAttribute("aria-label", action);
    });
    hint.disabled = state.solved || daily;
    // While the scroll is open the title slip, tiles and tray beneath it rest.
    plate.inert = reading || !question.hidden;
    pad.inert = tray.inert = reading;
    if (!scroll.classList.contains("rolling")) scroll.hidden = !reading;
    if (reading) keepFocus(() => drawScroll(view));
  }

  function onKey(event) {
    if (!state.board || event.altKey || event.target.closest?.("dialog, input, textarea, select, [popover]")) return;
    const k = event.key;
    const mod = event.ctrlKey || event.metaKey;
    if (!question.hidden) {
      if (k === "Escape") dismissRestart();
      return;
    }
    if (reading) return readKey(event);
    if (state.solved && (k === "Escape" || k === "Tab")) finish.classList.remove("arriving");
    if (mod && k.toLowerCase() === "z") back(event.shiftKey ? play.redo : play.undo);
    else if (mod && k.toLowerCase() === "y") back(play.redo);
    else if (keyDigit(event) !== null) {
      const digit = keyDigit(event);
      if (event.repeat) return event.preventDefault();
      write(digit, mod ? "centre" : event.shiftKey ? "corner" : mode);
    }
    else if (mod) return;
    else if (k.toLowerCase() === "c" && !event.repeat && !reveal.disabled) toggleCandidates();
    else if (k.toLowerCase() === "h" && !event.repeat && !hint.disabled) unroll();
    else if (k === "Escape") clearSelection();
    else if (k.startsWith("Arrow")) {
      const to = stepCell(selection[0] ?? 40, k);
      if (to !== null) select(to, event.shiftKey);
    } else if (["Backspace", "Delete"].includes(k) && selection.length) erase();
    else return;
    event.preventDefault();
  }

  // While the scroll is open: H climbs, Enter writes the step in, the arrows
  // walk a case and Escape closes the case, then the scroll.
  function readKey(event) {
    const k = event.key;
    const mod = event.ctrlKey || event.metaKey;
    const step = rung >= 4 ? move() : null;
    if (step && walkKey(event, step, ui)) render();
    else if (mod && k.toLowerCase() === "z") back(event.shiftKey ? play.redo : play.undo);
    else if (mod && k.toLowerCase() === "y") back(play.redo);
    else if (mod) return;
    else if (k === "Escape") rollUp(true);
    else if (k.toLowerCase() === "h" && !event.repeat) climb();
    else if (k === "Enter" && step && !event.target.closest?.("button, a, summary")) {
      if (ui.walk) { ui.walk = null; paper.focus({ preventScroll: true }); render(); }
      else writeIn(step);
    }
    else if (k.toLowerCase() === "c" && !event.repeat && !reveal.disabled) toggleCandidates();
    else return;
    event.preventDefault();
  }
  const { keys: k, shortcuts: s } = SOLVE;
  const { Shift: shift, Control: ctrl } = PAD.keys;
  shortcuts([
    [[k.arrows], s.move], [[shift, k.arrows], s.more], [[ctrl, k.click], s.more],
    [["1–9"], s.write], [[shift, "1–9"], s.corner], [[ctrl, "1–9"], s.centre],
    [["⌫"], s.erase], ...(daily ? [] : [[["C"], s.candidates], [["H"], s.hint]]), [["Esc"], s.close],
    [[ctrl, "Z"], s.undo], [[ctrl, shift, "Z"], SOLVE.redo], [[ctrl, "Y"], SOLVE.redo],
  ]);
  const offBackground = onBackground(() => { if (selection.length) clearSelection(); });
  document.addEventListener("keydown", onKey);
  return {
    show() {},
    destroy() {
      cancelLocal();
      keepHand();
      unsettle();
      document.removeEventListener("visibilitychange", onHidden);
      document.removeEventListener("keydown", onKey);
      sizes.disconnect();
      offBackground();
      feedback.destroy();
      session.destroy();
    },
  };
}
