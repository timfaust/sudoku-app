// Knackpunkte (docs/GAME.md#knackpunkte): one rated position after another on
// the writing desk, always at dusk. Three cells are framed and one of them holds
// the position's next step. Only that step scores, a wrong answer costs, and a
// true one beside the step leaves the position open. The engine gives the step
// and says whether an answer is wrong, the pure rules are knackpunkte.js.
import { createBoard } from "../board.js";
import { h, keepAwake, keepFocus, keyDigit, onBackground, shortcuts, svg } from "../dom.js";
import { digitsOf, stepCell } from "../geometry.js";
import * as game from "../knackpunkte.js";
import * as play from "../play.js";
import { completionSeal, levelSeal, stamp, titlePlate } from "../seals.js";
import { boardView, focusMarks, markStep, markText, proofContent, walkKey, walkStepper, withSelection } from "../step.js";
import * as store from "../store.js";
import { writingFeedback } from "../writing.js";
import { IDEAS, KNACKPUNKTE as K, PAD, SOLVE, STEP, essential, shapeName, signed } from "../text.js";
import { failure } from "./failure.js";

const KEY = "knackpunkte";
const BLANK = Array(81).fill(0);

// The positions, once per visit.
let pack = null;
const loadPack = () => (pack ??= fetch("data/knackpunkte.json").then(async response => {
  if (!response.ok) throw new Error(K.missing);
  return (await response.json()).positions;
}).catch(error => { pack = null; throw error; }));

const button = (label, run, attrs = {}) =>
  h("button", { type: "button", onclick: run, disabled: !run, "data-focus": label.replaceAll(" ", "-"), ...attrs }, label);
function primary(label, run) {
  const key = button(label, run, { class: "main" });
  key.replaceChildren(stamp(282, 66, Boolean(run)), h("span", {}, label));
  return key;
}

// A square ink impression with the brush strokes cut out of its face: a cross
// for a miss, a level stroke for a position given up.
function missSeal(answered) {
  const root = svg("svg", { viewBox: "-64 -64 128 128", "aria-hidden": "true" });
  const face = svg("g", { transform: "rotate(-5)" });
  const cut = d => svg("path", { fill: "var(--paper)", d });
  face.append(
    svg("path", { fill: "none", stroke: "currentColor", "stroke-width": 3.5,
      d: "M-40 -48 Q-9 -49 40 -48 Q48 -48 48 -39 L47 39 Q47 48 39 48 Q5 47 -39 48 Q-48 48 -48 39 L-48 -40 Q-48 -48 -40 -48Z" }),
    svg("path", { d: "M-36 -42 Q-2 -43 36 -42 Q42 -42 42 -35 L41 35 Q41 42 35 42 L-35 42 Q-42 42 -42 36 L-42 -35 Q-42 -42 -36 -42Z" }),
    ...(answered
      ? [cut("M-25 -22 Q-19 -26 -12 -19 C-3 -9 14 12 25 25 Q14 21 5 13 C-6 2 -17 -11 -25 -22Z"),
        cut("M18 -26 Q26 -24 25 -17 C15 -5 -8 19 -26 24 Q-20 15 -13 9 C1 -4 15 -20 18 -26Z")]
      : [cut("M-27 -3 Q-9 -7 25 -5 L28 2 Q24 5 15 4 Q-10 4 -24 7Z")]));
  root.append(face);
  return root;
}

export function mountKnackpunkte(root, { engine }) {
  const calls = new AbortController();
  const feedback = writingFeedback();
  const release = keepAwake();
  let gone = false;
  let state = null; // the stored game
  let positions = [];
  let page = "loading"; // begin, play, give, result, proof or failed
  let pos = null, board = null, moves = []; // the open position, its grid and its own next steps
  let result = null; // { move, outcome, delta, rankUp } once answered
  let sheet = play.sheet();
  let group = []; // the selected cells, the one last touched first
  let digit = null; // the digit staged in the selected frame
  let strike = false; // Streichen rather than Setzen
  let pencil = null; // "centre" or "corner" while the pencil is up
  let lead = "centre"; // where the pencil last wrote
  let ui = {}; // how the proof is read (step.js)
  let busy = false, notice = "", details = false, staged = "";

  // Every open tab plays the same game: what one saves, the others go on from.
  const tabs = new BroadcastChannel(KEY);
  const save = next => { state = next; store.set(KEY, state); tabs.postMessage(state); };
  tabs.onmessage = ({ data }) => {
    if (!state) return; // still reading what is stored
    [state, prepared] = [data, null];
    if (page === "result" || page === "proof") return drawPlate(); // read on, the next deal follows
    if (state.current?.id !== pos?.id) return state.current ? arrive() : begin();
    if (!state.current) return drawPlate();
    sheet = play.sheet([], state.current.notes);
    draw();
  };

  // ---------- the position ----------

  // The engine's round for a position, asked for once. The next one is
  // worked out while the player still reads the result.
  let prepared = null;
  function prepare(position) {
    if (prepared?.position === position) return prepared;
    const events = engine("position", { puzzle: position.puzzle, facts: game.factsOf(position) }, { signal: calls.signal });
    prepared = { position, events };
    events.catch(() => { if (prepared?.events === events) prepared = null; });
    return prepared;
  }
  const upcoming = () => prepare(prepared && prepared.position !== pos ? prepared.position : game.pickNext(positions, state));

  async function show(position, notes = {}) {
    ui = {};
    pos = position;
    [board, moves, result, group, digit, strike, pencil, notice, staged, details, busy] = [null, [], null, [], null, false, null, "", "", false, false];
    sheet = play.sheet([], notes);
    page = "loading";
    draw();
    try {
      const events = await prepare(position).events;
      if (gone || pos !== position) return;
      const round = events.find(e => e.type === "round");
      if (!round?.moves.some(m => m.conclusions.some(f => position.cells.includes(f.cell)))) throw new Error(K.missing);
      board = events[0].board;
      moves = round.moves;
      page = "play";
    } catch (error) {
      if (gone || pos !== position || error.cancelled) return;
      page = "failed";
    }
    draw();
  }

  function deal() {
    if (waiting()) return arrive(); // another tab went ahead
    const { position } = upcoming();
    save(game.open(state, position.id));
    show(position);
  }

  // The position left open, unless an update dropped it.
  const waiting = () => positions.find(p => p.id === state.current?.id);
  // Where a visit starts: the open position, or a new one. The rules come
  // before a player's first.
  function arrive() {
    const position = waiting();
    if (position) return show(position, state.current.notes);
    if (state.history.length) return deal();
    begin();
  }
  function begin() {
    [pos, board, group, digit, busy, page] = [null, null, [], null, false, "begin"];
    upcoming();
    draw();
  }

  // ---------- the answer ----------

  const written = () => ({ cell: group[0], digit, value: !strike });
  // The next step that concludes a fact, at best one whose headline names it.
  const step = test => moves.find(m => essential(m.conclusions).some(test)) ?? moves.find(m => m.conclusions.some(test));
  // The step a miss is explained by: the framed cells'.
  const lesson = () => step(f => framed(f.cell));

  async function answer() {
    if (digit === null || busy || page !== "play") return;
    const fact = written();
    const move = step(f => game.says(f, fact, board.candidates[fact.cell]));
    if (move) return finish("solved", move);
    const asked = pos;
    busy = true;
    draw();
    try {
      // Only whether it is wrong or already on the board: no proof is searched for.
      const said = (await engine("ask", { puzzle: pos.puzzle, facts: game.factsOf(pos), fact, max_effort: 2 }, { signal: calls.signal })).at(-1).status;
      if (gone || pos !== asked) return;
      busy = false;
      if (said === "false") return finish("failed", lesson());
      [notice, digit] = [said === "decided" ? K.decided : K.another, null];
    } catch (error) {
      if (gone || pos !== asked || error.cancelled) return;
      busy = false;
      notice = K.again;
    }
    draw();
  }

  function finish(outcome, move) {
    const { state: next, delta, rankUp } = game.finish(state, pos, outcome);
    save(next);
    result = { move, outcome, delta, rankUp };
    [notice, details, page] = ["", false, "result"];
    upcoming();
    draw();
    const drawn = boardHost.querySelector(".board");
    if (outcome === "solved") {
      // A breakthrough completes the whole challenge. Radiate from the answer.
      feedback.place(drawn, [written()], { houses: [[...BLANK.keys()]], digits: new Set() }, []);
    } else if (digit !== null && outcome === "failed") feedback.circle(drawn);
  }

  function giveUp() {
    [group, digit] = [[], null];
    finish("failed", lesson());
  }

  // ---------- the hand ----------

  const playing = () => page === "play" && !busy;
  const framed = cell => pos.cells.includes(cell);
  const targets = () => group.filter(cell => !board.grid[cell]);

  function select(cell, extend = false, toggle = false) {
    if (!playing() || (!pencil && !framed(cell))) return;
    const rest = group.filter(c => c !== cell);
    group = pencil && extend ? (toggle && rest.length < group.length ? rest : [cell, ...rest]) : [cell];
    [digit, notice] = [null, ""];
    draw();
  }
  function clearSelection() {
    [group, digit, notice] = [[], null, ""];
    draw();
  }

  function take(tool) {
    if (tool === "centre" || tool === "corner") pencil = lead = tool;
    else {
      pencil = null;
      strike = tool === "strike";
      group = group.filter(framed).slice(0, 1);
    }
    [digit, notice] = [null, ""];
    draw();
  }

  function note(kind, d) {
    if (!targets().length) return;
    sheet = play.pressTile(sheet, targets(), kind, d);
    save(game.open(state, pos.id, sheet.notes));
    draw();
  }
  function choose(d) {
    if (!playing()) return;
    if (pencil) return note(pencil, d);
    if (!group.length) return;
    notice = "";
    digit = digit === d ? null : d;
    draw();
  }

  // ---------- the page ----------

  const boardHost = h("div", { class: "board-host" });
  const footer = h("footer", { "aria-live": "polite" });
  const folio = h("section", { class: "folio" }, h("div", { class: "folio-cover" }), boardHost, footer);
  const panel = h("section", { "aria-live": "polite" });
  const crest = h("div", { class: "difficulty" });
  const number = h("strong");
  const score = h("div", { class: "rank-score" }, number, h("span", {}, K.elo));
  const stroke = h("i", { class: "stroke", "aria-hidden": "true" });
  const distance = h("span", { class: "distance" });
  const plateKey = h("button", { type: "button", class: "title-key", onclick: () => { details = !details; drawPlate(); } });
  const plate = h("div", { class: "plate" },
    h("div", { class: "rank-name" }, h("h1", {}, K.rank), crest),
    h("div", { class: "rank-caption" }, score, stroke, distance), plateKey);
  const box = h("article", { class: "suzuri" }, h("header", {}, plate), panel);

  let lifting = false; // a press on the selected frame, which puts the selection down on release
  const grid = createBoard(boardHost, {
    interactive: true,
    onPress(cell, { add }) {
      lifting = playing() && !add && group.length === 1 && group[0] === cell;
      if (!lifting) select(cell, add, add);
    },
    onDrag(cell) {
      lifting = false;
      if (pencil) select(cell, true);
    },
    onRelease(cell) {
      if (lifting && group[0] === cell) clearSelection();
      lifting = false;
    },
  });

  let inked = null;
  function drawPlate(resized = false) {
    if (!state || !plate.offsetWidth) return;
    const r = game.rankOf(state.rating);
    if (inked !== r.rank || resized) {
      inked = r.rank;
      crest.replaceChildren(levelSeal(r.rank));
      plate.querySelector(":scope > svg")?.remove();
      const frame = titlePlate(plate.offsetWidth, plate.offsetHeight, r.rank);
      plate.prepend(frame);
      plate.style.setProperty("--rank-ink", frame.querySelector("path").getAttribute("stroke"));
    }
    const next = r.rank === game.RANK_FLOORS.length ? K.highest : K.toNext(r.ceiling - state.rating, r.rank + 1);
    number.textContent = state.rating;
    stroke.style.setProperty("--filled", r.progress);
    distance.textContent = next;
    stroke.hidden = details;
    distance.hidden = !details;
    plateKey.setAttribute("aria-expanded", String(details));
    plateKey.setAttribute("aria-label", K.standing(r.rank, state.rating, next));
  }
  const sizes = new ResizeObserver(() => drawPlate(true));
  sizes.observe(plate);

  const phrase = () => K.phrase(written());

  function view() {
    if (!board) return boardView({ grid: BLANK, candidates: BLANK.map(() => null) }, BLANK, K.board);
    const v = boardView(board, digitsOf(pos.puzzle), K.board);
    if (page === "proof") {
      markStep(v, result.move, { ui, proof: true, blockers: true });
      focusMarks(v);
      return v;
    }
    v.candidates.fill(null);
    v.notes = { ...sheet.notes };
    if (page !== "result") {
      v.targets = { cells: pos.cells, idea: "focus" };
      withSelection(v, group[0] ?? null);
      if (group.length > 1) [v.also, v.peers] = [new Set(group), null];
    }
    if (digit !== null) {
      v.grid = [...board.grid];
      v.grid[group[0]] = digit;
      if (result?.outcome === "failed") v.shade.set(group[0], ["ringed"]);
    }
    return v;
  }

  // What the board draws beyond its view: the frame in hand and a staged digit.
  function ink(drawn) {
    const frames = drawn.querySelector(".targetInk.tone-focus")?.children;
    if (frames) {
      pos.cells.forEach((cell, i) => frames[i]?.classList.toggle("active", group.includes(cell)));
      // A framed cell shows its selection in the ornament itself, never in a box over it.
      for (const box of drawn.querySelectorAll(".selection rect")) {
        if (framed(Math.floor(box.getAttribute("y") / 100) * 9 + Math.floor(box.getAttribute("x") / 100))) box.remove();
      }
    }
    const now = digit !== null && page === "play" ? `${group[0]}:${digit}:${strike}` : "";
    const fresh = now && now !== staged ? ["fresh"] : [];
    staged = now;
    if (digit === null || page === "proof") return;
    const at = drawn.querySelector(`[data-at="${group[0]}"]`);
    const draft = page === "play" ? ["draft", ...fresh] : [];
    at?.classList.add(...draft);
    if (!strike) return;
    const x = (group[0] % 9) * 100 + 25, y = Math.floor(group[0] / 9) * 100 + 75;
    at?.after(svg("path", { class: ["answer-strike", ...draft].join(" "), d: `M${x} ${y} q25 -25 50 -50` }));
  }

  function instrument(brush) {
    const tools = brush ? [["place", PAD.modes.place.word], ["strike", PAD.modes.remove.word]] : ["centre", "corner"].map(k => [k, PAD.modes[k].word]);
    const up = brush ? !pencil : Boolean(pencil);
    const current = brush ? (strike ? "strike" : "place") : lead;
    const name = brush ? tools.find(([tool]) => tool === current)[1] : SOLVE.notes;
    const pen = h("button", { type: "button", class: brush ? "brush" : "cedar", "aria-label": name, "aria-pressed": String(up),
      "data-focus": brush ? "brush" : "cedar", onclick: () => take(current) }, h("i"), h("span", {}, name));
    return h("div", { class: "pencil" }, pen, h("div", { class: "positions", hidden: !up }, tools.map(([tool, word]) =>
      h("button", { type: "button", "aria-pressed": String(up && tool === current), "data-focus": `tool-${tool}`, onclick: () => take(tool) },
        h("span", {}, word)))));
  }

  function writingBox() {
    const cells = targets();
    const kind = pencil ?? "place";
    const pad = h("div", { class: `keypad${group.length ? "" : " resting"}`, "data-tool": kind }, Array.from({ length: 9 }, (_, i) => {
      const d = i + 1;
      const status = pencil ? play.tile(sheet, cells, pencil, d) : digit === d ? "down" : "up";
      const tile = h("button", { type: "button", class: "paper-key", disabled: busy || !cells.length, "aria-pressed": String(status !== "up"),
        "data-focus": `digit-${d}`, "aria-label": pencil ? SOLVE.note(pencil, d) : strike ? K.strikes(d) : SOLVE.place(d) }, h("span", {}, d));
      tile.classList.toggle("crossed", pencil ? status === "struck" : strike && status === "down");
      // Chrome can suppress the click just after a drag, so a finger counts on
      // release and the click serves the mouse and the keyboard.
      tile.addEventListener("pointerup", e => {
        if (e.pointerType === "touch" && e.isPrimary && !tile.disabled && tile.contains(document.elementFromPoint(e.clientX, e.clientY))) choose(d);
      });
      tile.addEventListener("click", e => { if (e.pointerType !== "touch" || !e.detail) choose(d); });
      return tile;
    }));
    const send = primary(busy ? K.checking : K.answer, digit !== null && !busy ? answer : null);
    if (digit !== null) send.setAttribute("aria-label", `${K.answer}: ${phrase()}`);
    const tray = h("div", { class: "tray" }, h("div", { class: "instruments" }, instrument(true), instrument(false)), send);
    tray.firstChild.inert = busy;
    return [pad, tray];
  }

  // A slip of words with a quiet way on and the main one under it.
  const slip = (words, quiet, main) =>
    [h("div", { class: "reading" }, words), h("div", { class: "row" }, quiet), main];
  const line = words => h("p", {}, words);
  const earned = delta => h("p", { class: `earned${delta < 0 ? " lost" : ""}` }, h("strong", {}, signed(delta)), ` ${K.elo}`);

  function resultSlip() {
    const { outcome, delta, rankUp } = result;
    const won = outcome === "solved";
    const words = [
      won ? h("div", { class: "impression" }, completionSeal()) : h("div", { class: "impression loss" }, missSeal(digit !== null)),
      h("h2", {}, rankUp ? K.newRank : won ? K.found : digit === null ? K.gaveUp : K.missed),
      earned(delta),
      line(won ? K.right(written()) : digit === null ? K.shown : K.wrong(written())),
    ];
    const read = button(won ? K.proof : K.solution, () => { page = "proof"; draw(); }, { "data-focus": "read" });
    return slip(words, read, primary(K.next, deal));
  }

  function panelFor() {
    switch (page) {
      case "loading": return [h("div", { class: "reading" }, line(K.loading))];
      case "failed": return slip([line(K.failed)], null, primary(K.retry, () => show(pos, sheet.notes)));
      case "begin": return slip([h("h2", {}, K.title), line(K.rules), line(K.scoring)], null, primary(K.begin, deal));
      case "play": return writingBox();
      case "give": return slip([h("h2", {}, K.giveTitle), line(K.giveText)], button(K.giveYes, giveUp, { "data-focus": "give-yes" }),
        primary(K.keepOn, () => { page = "play"; draw(); }));
      default: return resultSlip();
    }
  }

  function backToResult() {
    ui = {};
    page = "result";
    draw();
    panel.querySelector('[data-focus="read"]').focus({ preventScroll: true });
  }

  // The proof in Analyse's own words and layout (step.proofContent, D205).
  function drawProof(v) {
    const { move } = result;
    const old = panel.querySelector(".answer");
    const proof = proofContent(v, move, ui, draw, "study");
    const reasons = h("div", { class: "reasons" }, proof.body);
    if (reasons.querySelector(":scope > .case-row")) reasons.classList.add("inlineCases");
    const words = h("div", { class: `study-words tone-${move.idea}`, tabindex: 0, "data-focus": "reading" },
      h("div", { class: "study-copy" }, h("h2", {}, proof.head), h("div", { class: "technique" }, shapeName(move) ?? IDEAS[move.idea].name), reasons));
    const done = () => button(STEP.done, () => { ui = {}; draw(); });
    const foot = ui.walk ? [walkStepper(move, ui, draw), done()] : ui.raw ? [done()]
      : [button(K.back, backToResult), proof.follow ? button(proof.follow.label, proof.follow.run) : null];
    const answered = h("div", { class: "answer", "data-page": ui.walk ? "walk" : ui.raw ? "raw" : "proof" }, words, h("div", { class: "study-foot" }, foot));
    panel.replaceChildren(h("div", { class: "view", "data-mode": "analyse" }, answered));
    markText(reasons, v);
    if (old?.dataset.page === answered.dataset.page) {
      words.scrollTop = old.firstChild.scrollTop;
      reasons.scrollTop = old.querySelector(".reasons").scrollTop;
    }
    const sequence = words.querySelector(".sequence");
    if (sequence) {
      sequence.scrollTop = old?.querySelector(".sequence")?.scrollTop ?? 0;
      sequence.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
    }
    words.onscroll = () => {
      words.classList.toggle("more-above", words.scrollTop > 1);
      words.classList.toggle("more-below", words.scrollTop + words.clientHeight < words.scrollHeight - 1);
    };
    words.onscroll();
  }

  function draw() { keepFocus(render); }
  function render() {
    if (!folio.isConnected) root.replaceChildren(folio, h("div", { class: "writing" }, box));
    drawPlate();
    const v = view();
    if (page !== "result") feedback.render(boardHost.querySelector(".board"), [], true, false);
    grid.render(v);
    if (board) ink(boardHost.querySelector(".board"));
    const open = page === "play" || page === "give";
    footer.replaceChildren(...(open ? [
      h("span", { class: "message" }, notice),
      button(K.give, playing() ? () => { page = "give"; draw(); } : null, { "data-focus": "give" }),
    ] : []));
    panel.className = page === "play" ? "implements" : page === "proof" ? "explanation" : "slip";
    if (page === "proof") return drawProof(v);
    panel.replaceChildren(...panelFor().filter(Boolean));
  }

  function onKey(event) {
    if (event.altKey || event.target.closest?.("dialog, input, textarea, select, [popover]")) return;
    const k = event.key;
    const d = keyDigit(event);
    if (page === "proof") {
      if (walkKey(event, result.move, ui)) draw();
      else if (k !== "Escape") return;
      else if (ui.walk || ui.raw) { ui = {}; draw(); }
      else backToResult();
    } else if (page === "give" && k === "Escape") { page = "play"; draw(); }
    else if (!playing()) return;
    else if (d !== null) {
      if (event.repeat) return event.preventDefault();
      if (event.ctrlKey || event.metaKey) note("centre", d);
      else if (event.shiftKey) note("corner", d);
      else choose(d);
    } else if (event.ctrlKey || event.metaKey) return;
    else if (k === "Escape") clearSelection();
    else if (k.toLowerCase() === "s" && !event.repeat) take(!pencil && !strike ? "strike" : "place");
    else if (k.toLowerCase() === "n" && !event.repeat) take(pencil ? "place" : lead);
    // Enter answers, also from the digit just clicked. On any other key it presses that.
    else if (k === "Enter" && digit !== null && !event.repeat
      && !event.target.closest?.('button:not(.paper-key[aria-pressed="true"]), a')) answer();
    else if (k.startsWith("Arrow")) {
      if (pencil) {
        const to = stepCell(group[0] ?? 40, k);
        if (to !== null) select(to, event.shiftKey);
      } else {
        // The brush only knows the frames: the arrows go round them.
        const at = pos.cells.indexOf(group[0]);
        const step = ["ArrowRight", "ArrowDown"].includes(k) ? 1 : -1;
        select(pos.cells[at < 0 ? 0 : (at + step + pos.cells.length) % pos.cells.length]);
      }
    } else return;
    event.preventDefault();
  }
  const { keys, shortcuts: s } = SOLVE;
  shortcuts([
    [[keys.arrows], s.move], [["1–9"], K.keys.digit], [["S"], K.keys.strike], [["N"], SOLVE.notes],
    [[PAD.keys.Shift, "1–9"], s.corner], [[PAD.keys.Control, "1–9"], s.centre], [["↵"], K.answer], [["Esc"], s.close],
  ]);
  const offBackground = onBackground(() => { if (playing() && group.length) clearSelection(); });
  document.addEventListener("keydown", onKey);

  draw();
  Promise.all([store.read(KEY), loadPack()]).then(([saved, found]) => {
    if (gone) return;
    state = saved ?? game.emptyState();
    positions = found;
    arrive();
  }).catch(error => { if (!gone) root.replaceChildren(failure(error.message, { title: K.cannotStart })); });

  return {
    show() {},
    destroy() {
      gone = true;
      calls.abort();
      tabs.close();
      release();
      sizes.disconnect();
      feedback.destroy();
      offBackground();
      document.removeEventListener("keydown", onKey);
    },
  };
}
