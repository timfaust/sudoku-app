// One step, presented: its marks on the board, its legend, and its card with the
// case walkthrough. Shared by every mode; reads only the engine's move (D49).

import { fitPages, h } from "./dom.js";
import { HOUSES, cellName, houseCells, key, rowOf, colOf, sees } from "./geometry.js";
import {
  LEGEND, SCROLL, STEP, essential, factPhrase, headline,
  failing, pluralNames, regionName, scrollText, stepPhrase, survivor, threads, witnessPhrase,
} from "./text.js";

// A board view of the engine's board, with nothing marked yet (see board.js).
// `shown` holds candidates a hint names without marking them ("cell:digit"),
// kept in sight when the notes stand in for the candidates.
export function boardView(board, givens, label) {
  return {
    grid: board.grid,
    givens: givens.map(Boolean),
    candidates: board.candidates.map(c => (c ? [...c] : null)),
    shade: new Map(), marks: new Map(), shown: new Set(), placed: new Map(), ghosts: new Map(), links: [], numbers: new Map(), selected: null, label,
  };
}

// The selected cell on a view, with its reading aids: the cells it sees and
// those holding its digit are shaded, and its digit's candidates stand out.
export function withSelection(view, cell) {
  view.selected = cell;
  if (cell === null || cell === undefined) return view;
  const d = view.grid[cell];
  view.peers = new Set();
  for (let other = 0; other < 81; other++) {
    if (other === cell || sees(other, cell) || (d && view.grid[other] === d)) view.peers.add(other);
  }
  view.sameDigit = d || null;
  return view;
}

// The cells of a focus region (service.Encoder.focus): a house, or where one
// digit is still a candidate in the grid, a band or a stack.
function regionCells(region, candidates) {
  if (["row", "column", "box"].includes(region.kind)) return houseCells(region);
  const inside = cell => region.kind === "digit"
    || (region.kind === "band" ? Math.floor(rowOf(cell) / 3) === region.index : Math.floor(colOf(cell) / 3) === region.index);
  return candidates.flatMap((c, cell) => (c?.includes(region.digit) && inside(cell) ? [cell] : []));
}

// Mark `move` on `view`. `show` is how much: 2 where to look, 3 the structure,
// 4 everything with the conclusions. `ui` holds the reader's choices: `raw` (a
// map read case by case) and `walk` ({ branch, step } of a case being walked).
// `place` (the desk's `stepPlace`) shades the step's own houses on rung 2 and
// keeps a cover's covers for the answer. Both landscape scrolls frame the
// proof's result, even while walking a branch in a different ink.
export function markStep(view, move, { show = 4, ui = {}, others = [], place = null, blockers = false, proof = false } = {}) {
  const idea = move.idea;
  view.idea = idea;
  if (proof && show === 4) {
    view.targets = { idea, cells: essential(move.conclusions).map(f => f.cell).sort((a, b) => a - b) };
  }
  const shade = (cells, role) => cells.forEach(c => view.shade.set(c, [...(view.shade.get(c) ?? []), role]));
  const mark = (fact, kind) => view.marks.set(key(fact), { mark: kind, idea });

  // A refutation's argument is its one case, so it opens on that case's last
  // frame. A split with one option left keeps its strikes for the walk
  // so they cannot cross out the result (D173).
  const refutation = move.kind === "case" && move.source === null;
  const row = show === 4 && !ui.raw && !ui.walk ? ui.row : null;
  const branch = row != null && !refutation ? move.branches[row] : null;
  const at = ui.walk ?? (refutation ? lastFrame(move.branches[0], 0)
    : branch && move.kind === "case" ? lastFrame(branch, row) : null);
  // The board's label names what it shows, once the step itself is shown.
  if (show >= 4) view.label = `${view.label}. ${headline(move)}`;
  if (show >= 4 && at) {
    walk(view, move, at, idea, shade, mark);
    const thread = refutation && row != null && threads(move)?.[row];
    if (thread) {
      const path = new Set(thread.layers.flat().map(key));
      view.links = view.links.filter(l => l.to.value ? path.has(key(l.to)) : key(l.to) === key(thread.end));
    }
    return view;
  }
  if (show === 2 && (place || move.kind === "single")) {
    shade(place ? place.flatMap(houseCells) : houseCells(move.source), "house");
    return view;
  }
  if (show === 2) {
    for (const region of move.focus[0]) {
      const cells = regionCells(region, view.candidates);
      shade(cells, "house");
      if (region.digit) for (const cell of cells) if (view.candidates[cell]?.includes(region.digit)) view.shown.add(key({ cell, digit: region.digit }));
    }
    return view;
  }
  if (show >= 4) {
    for (const other of others) {
      for (const fact of essential(other.conclusions)) view.marks.set(key(fact), { mark: "later", idea: other.idea });
    }
  }
  if (move.kind === "single") shade(houseCells(move.source), "house");
  if (((show === 3 && place) || blockers) && move.blockers) shade(move.blockers.map(f => f.cell), "blocker");
  if (move.kind === "cover") {
    move.bases.forEach(b => shade(houseCells(b), "base"));
    if (!place || show >= 4) move.covers.forEach(c => shade(houseCells(c), "cover"));
    for (const b of move.bases) {
      for (const cell of houseCells(b)) {
        for (const digit of view.candidates[cell] ?? []) {
          if (b.kind === "cell" || digit === b.digit) mark({ cell, digit }, "option");
        }
      }
    }
  }
  if (move.source && move.kind !== "cover" && move.kind !== "single") shade(houseCells(move.source), "house");
  if (move.kind === "map" && !ui.raw) {
    // An arrow within one cell (placing 7 removes that cell's 1) is left to the marks.
    view.links = move.links.filter(link => link.from.cell !== link.to.cell);
    if (branch) {
      // The map includes all joint conclusions, even when the branch's
      // own replay ends at just one of them.
      const path = new Set([key(branch.assumption), ...branch.steps.map(s => key(s.fact))]);
      view.links = view.links.filter(l => path.has(key(l.from)) && (!l.to.value || path.has(key(l.to))));
    }
    view.linkIdea = idea;
    for (const link of move.links) mark(link.to, "chain");
    move.choices.forEach((c, i) => { mark(c, "option"); view.numbers.set(key(c), i + 1); });
    // Why each arrow is forced: what its step's constraint lost in that case.
    for (const branch of move.branches) branch.steps.forEach((s, i) => strike(view, lost(branch, i, s.source), idea));
  }
  if (move.kind === "case" || ui.raw) {
    move.branches.forEach((b, i) => {
      mark(b.assumption, "option");
      if (move.branches.length > 1) view.numbers.set(key(b.assumption), i + 1);
    });
    if (proof && !ui.raw && show === 4) markSharedPlacement(view, move, shade);
  }
  if (show >= 4) for (const fact of essential(move.conclusions)) mark(fact, fact.value ? "place" : "remove");
  return view;
}

// Overlay two direct paths only when both force the same placement.
// One empty house can be framed without mixing different cases' losses.
function markSharedPlacement(view, move, shade) {
  const [target] = move.conclusions;
  const failed = move.branches.filter(b => b.contradiction);
  if (move.branches.length !== 2 || failed.length !== 1 || !target?.value || move.conclusions.length !== 1) return;
  if (!move.branches.every(b => b.steps.length === 1 && b.links?.some(l => l.to.value && key(l.to) === key(target)))) return;
  const links = move.branches.flatMap(b => b.links);
  const losses = links.filter(l => !l.to.value).map(l => l.to);
  if (!losses.length || losses.some(f => view.marks.has(key(f)) || key(f) === key(target))) return;
  shade(houseCells(failed[0].witness), "fail");
  strike(view, losses, "fail");
  view.links = links.filter(l => l.from.cell !== l.to.cell).map(l => l.to.value ? l : { ...l, idea: "fail" });
}

// A round with no step picked. The study also shows the direction of
// each change, using the same pencil slash as the individual proof.
export function markRound(view, moves, { strikeRemovals = false } = {}) {
  for (const m of moves) for (const fact of essential(m.conclusions)) {
    view.marks.set(key(fact), { mark: strikeRemovals && !fact.value ? "remove" : "later", idea: m.idea });
  }
  return view;
}

// Whether a removed candidate belongs to a constraint: a cell's digit, or a
// house's cell for the constraint's digit.
const inside = (constraint, r) => (constraint.kind === "cell"
  ? r.cell === constraint.index
  : r.digit === constraint.digit && houseCells(constraint).includes(r.cell));

// The candidates `constraint` lost in a case before its step `n`, from the
// engine's removal lists: why that constraint forces its step, or is empty.
export function lost(branch, n, constraint) {
  return [branch.removes, ...branch.steps.slice(0, n).map(s => s.removes)].flat().filter(r => inside(constraint, r));
}

// Struck candidates, drawn back where they were; in a cell the case has filled,
// in its corner (a ghost).
function strike(view, removed, idea) {
  for (const r of removed) {
    if (view.grid[r.cell] || view.marks.has(key(r))) continue;
    if (view.placed.has(r.cell)) {
      view.ghosts.set(r.cell, [...new Set([...(view.ghosts.get(r.cell) ?? []), r.digit])]);
      continue;
    }
    if (!view.candidates[r.cell]?.includes(r.digit)) view.candidates[r.cell] = [...(view.candidates[r.cell] ?? []), r.digit];
    view.marks.set(key(r), { mark: "gone", idea });
  }
}

// Split a branch into walkthrough segments. Depth-1 branches have one segment;
// a 1-lemma depth-2 branch splits into trunk + two parallel failing branches
// (Branch 1: inner assumption, Branch 2: inner negation); multi-lemma branches
// list the outer trunk plus each nested sub-assumption as its own segment.
function segmentsOf(branch) {
  const nestedIndices = branch.steps.flatMap((s, i) => (s.branches ? [i] : []));
  if (!nestedIndices.length) {
    const frames = [
      { kind: "start", pre: 0 },
      ...branch.steps.map((step, i) => ({ kind: "step", pre: i, step })),
      { kind: "end", pre: branch.steps.length },
    ];
    return [{ kind: "trunk", fact: branch.assumption, bad: branch.contradiction, status: branch.contradiction ? STEP.fails : STEP.reaches, frames }];
  }
  const innerFrames = (pre, lemma, inner) => [
    { kind: "sub-start", pre, lemma, inner, innerPre: 0 },
    ...inner.steps.map((step, j) => ({ kind: "sub-step", pre, lemma, inner, innerPre: j, step })),
    { kind: "sub-end", pre, lemma, inner, innerPre: inner.steps.length },
  ];
  if (nestedIndices.length === 1 && branch.steps[nestedIndices[0]].source === null) {
    const idx = nestedIndices[0];
    const lemma = branch.steps[idx];
    const inner = lemma.branches[0];
    const trunkFrames = [
      { kind: "start", pre: 0 },
      ...branch.steps.slice(0, idx).map((step, i) => ({ kind: "step", pre: i, step })),
    ];
    const tailFrames = [
      ...branch.steps.slice(idx + 1).map((step, j) => ({ kind: "step", pre: idx + 1 + j, step })),
      { kind: "end", pre: branch.steps.length },
    ];
    return [
      { kind: "trunk", fact: branch.assumption, bad: false, status: idx ? STEP.stepCount(idx) : null, frames: trunkFrames },
      { kind: "fork", forkIndex: 0, fact: inner.assumption, bad: inner.contradiction, status: inner.contradiction ? STEP.fails : STEP.reaches, frames: innerFrames(idx, lemma, inner) },
      { kind: "fork", forkIndex: 1, fact: lemma.fact, bad: branch.contradiction, status: branch.contradiction ? STEP.fails : STEP.reaches, frames: tailFrames },
    ];
  }
  const outerFrames = [
    { kind: "start", pre: 0 },
    ...branch.steps.flatMap((step, i) => (step.branches ? [] : [{ kind: "step", pre: i, step }])),
    { kind: "end", pre: branch.steps.length },
  ];
  const subs = nestedIndices.flatMap(idx => {
    const lemma = branch.steps[idx];
    return lemma.branches.filter(ib => ib.steps.length || ib.contradiction).map(inner => ({
      kind: "sub", fact: inner.assumption, bad: inner.contradiction, status: inner.contradiction ? STEP.fails : STEP.reaches, frames: innerFrames(idx, lemma, inner),
    }));
  });
  return [
    { kind: "trunk", fact: branch.assumption, bad: branch.contradiction, status: branch.contradiction ? STEP.fails : STEP.reaches, frames: outerFrames },
    ...subs,
  ];
}

function lastFrame(branch, branchIndex) {
  const segs = segmentsOf(branch);
  const seg = segs.findIndex(s => s.frames.at(-1)?.kind === "end");
  const idx = seg >= 0 ? seg : segs.length - 1;
  return { branch: branchIndex, seg: idx, step: segs[idx].frames.length - 1 };
}

// A frame of a case being walked: frame 0 the assumption; forced steps one by
// one (with any nested sub-assumption played in its own segment, outer digits
// in neutral grey while inside it); the last frame the result or contradiction.
function walk(view, move, at, idea, shade, mark) {
  const branch = move.branches[at.branch];
  if (!branch) return view;
  const segs = segmentsOf(branch);
  const seg = segs[Math.max(0, Math.min(at.seg ?? 0, segs.length - 1))];
  const frames = seg.frames;
  const frame = frames[Math.max(0, Math.min(at.step, frames.length - 1))];
  const isSub = frame.kind.startsWith("sub-");
  const activeIdea = isSub ? (frame.lemma.source === null ? "fail" : "cases") : idea;
  view.idea = activeIdea;
  const apply = (fact, removes, { latest = false, assumed = false, outer = false, tone = activeIdea } = {}) => {
    for (const r of removes) view.candidates[r.cell] = (view.candidates[r.cell] ?? []).filter(d => d !== r.digit);
    if (fact.value) view.placed.set(fact.cell, { digit: fact.digit, idea: tone, latest, assumed, outer });
  };
  // The disc marks the digit just forced, so a walk's last frame (the answer) has none.
  const fresh = !isSub && frame.kind !== "end";
  apply(branch.assumption, branch.removes, { latest: fresh && frame.pre === 0, assumed: true, outer: isSub, tone: idea });
  branch.steps.slice(0, frame.pre).forEach((s, i) => apply(s.fact, s.removes, { latest: fresh && i === frame.pre - 1, outer: isSub, tone: idea }));

  let text;
  if (isSub) {
    const { inner, innerPre } = frame;
    view.shade.set(branch.assumption.cell, ["outer-assume"]);
    apply(inner.assumption, inner.removes, { latest: innerPre === 0, assumed: true });
    inner.steps.slice(0, innerPre).forEach((s, i) => apply(s.fact, s.removes, { latest: i === innerPre - 1 }));
    view.shade.set(inner.assumption.cell, ["assume"]);
    if (frame.kind === "sub-step") {
      shade(houseCells(frame.step.source).filter(c => c !== inner.assumption.cell), "force");
      mark(frame.step.fact, "next");
      strike(view, lost(inner, innerPre, frame.step.source), activeIdea);
      text = stepPhrase(frame.step);
    } else if (frame.kind === "sub-end") {
      if (inner.contradiction) {
        view.placed.get(inner.assumption.cell).refuted = true;
        shade(houseCells(inner.witness), "fail");
        strike(view, lost(inner, innerPre, inner.witness), activeIdea);
        text = witnessPhrase(inner.witness);
      } else {
        const fact = frame.lemma.fact;
        if (!fact.value && !view.candidates[fact.cell]?.includes(fact.digit)) {
          view.candidates[fact.cell] = [...(view.candidates[fact.cell] ?? []), fact.digit];
        }
        mark(fact, fact.value ? "place" : "remove");
        text = STEP.frameEnd;
      }
    } else {
      text = STEP.frameStart;
    }
    view.label = STEP.frame(view.label, inner.assumption, text);
    return view;
  }

  view.shade.set(branch.assumption.cell, ["assume"]);
  // A refutation's threads (its answer's rows) are numbered at the options
  // they take away, each struck with its arrow once the walk has played its
  // last step. The case's arrows grow with the walk: into the steps taken,
  // the next step, and any completed thread's end.
  const done = (threads(move) ?? []).map((t, i) => ({ ...t, n: i + 1 }))
    .filter(t => frame.kind === "end" || (frame.pre > 0 && t.last < frame.pre));
  const reached = new Set([
    ...branch.steps.slice(0, frame.pre + (frame.kind === "step" ? 1 : 0)).map(s => key(s.fact)),
    ...done.map(t => key(t.end)),
  ]);
  view.links = (branch.links ?? []).filter(l => l.from.cell !== l.to.cell && (frame.kind === "end" || reached.has(key(l.to))));
  view.linkIdea = idea;
  strike(view, done.map(t => t.end), idea);
  // Ends in the one cell a clash empties are told apart by their digits.
  if (branch.witness?.kind !== "cell") for (const t of done) view.numbers.set(key(t.end), t.n);
  if (frame.kind === "step") {
    shade(houseCells(frame.step.source).filter(c => c !== branch.assumption.cell), "force");
    mark(frame.step.fact, "next");
    strike(view, lost(branch, frame.pre, frame.step.source), idea);
    text = stepPhrase(frame.step);
  } else if (frame.kind === "end") {
    if (branch.contradiction) {
      view.placed.get(branch.assumption.cell).refuted = true;
      shade(houseCells(branch.witness), "fail");
      strike(view, lost(branch, frame.pre, branch.witness), idea);
      // Mark any nested lemma eliminations so the fork point is visible on the overview frame.
      for (const s of branch.steps) {
        if (!s.branches || s.fact.value || view.placed.has(s.fact.cell) || view.marks.has(key(s.fact))) continue;
        if (!view.candidates[s.fact.cell]?.includes(s.fact.digit)) {
          view.candidates[s.fact.cell] = [...(view.candidates[s.fact.cell] ?? []), s.fact.digit];
        }
        mark(s.fact, "remove");
      }
      text = witnessPhrase(branch.witness);
    } else {
      for (const fact of essential(move.conclusions)) {
        if (view.placed.has(fact.cell)) {
          if (!fact.value) view.ghosts.set(fact.cell, [...new Set([...(view.ghosts.get(fact.cell) ?? []), fact.digit])]);
          continue;
        }
        if (!fact.value && !view.candidates[fact.cell]?.includes(fact.digit)) {
          view.candidates[fact.cell] = [...(view.candidates[fact.cell] ?? []), fact.digit];
        }
        mark(fact, fact.value ? "place" : "remove");
      }
      text = STEP.frameEnd;
    }
  } else {
    text = STEP.frameStart;
  }
  view.label = STEP.frame(view.label, branch.assumption, text);
  return view;
}

export function legend(view) {
  const shown = new Set([...view.marks.values()].map(v => v.mark));
  for (const roles of view.shade.values()) roles.forEach(r => shown.add(r));
  if (view.ghosts.size) shown.add("gone");
  if (view.links.length) shown.add("arrow");
  if (view.placed.size) shown.add("assume");
  if ([...view.placed.values()].some(p => !p.assumed)) shown.add("hypothetical");
  if ([...view.placed.values()].some(p => p.refuted)) shown.add("refuted");
  return LEGEND.filter(([id]) => shown.has(id)).map(([id, text]) =>
    h("span", { class: "legend-item" }, h("i", { class: `key ${id} tone-${view.idea ?? "none"}` }),
      id === "gone" && view.links.length ? STEP.goneByArrows : id === "later" && !view.idea ? STEP.stepsNow : text));
}

// The marks named in the step's words (the phone's legend, D134): where the
// text names a cell or a house the board marks, the name carries that mark,
// so the words say what the colours mean. A cell keeps its strongest mark; a
// house is named for a mark on all its cells (but the one assumed or failed),
// and houses of one kind sharing a mark also by their name together.
const CELL_MARKS = ["fail", "assume", "place", "next", "hypothetical", "mistake", "clash", "by", "base", "house"];
const HOUSE_MARKS = ["fail", "force", "base", "cover", "house"];

function namedMarks(view) {
  const named = new Map();
  const add = (name, mark) => {
    const was = named.get(name);
    if (!was || CELL_MARKS.indexOf(mark) < CELL_MARKS.indexOf(was)) named.set(name, mark);
  };
  const failCells = [...view.shade.values()].filter(roles => roles.includes("fail")).length;
  for (const [cell, roles] of view.shade) {
    for (const role of roles) {
      if (role === "fail" && failCells > 1) continue; // full-house witness is marked by house name
      if (CELL_MARKS.includes(role)) add(cellName(cell), role);
    }
  }
  for (const [k, m] of view.marks) if (m.mark === "place" || m.mark === "next") add(cellName(Number(k.split(":")[0])), m.mark);
  for (const [cell, p] of view.placed) if (!p.assumed) add(cellName(cell), "hypothetical");
  const roleOf = cell => view.shade.get(cell) ?? [];
  const groups = new Map();
  for (const house of HOUSES) {
    const cells = houseCells(house);
    const mark = HOUSE_MARKS.find(m => cells.every(c => roleOf(c).includes(m) || roleOf(c).some(r => r === "assume" || r === "fail"))
      && cells.some(c => roleOf(c).includes(m)));
    if (mark && !named.has(regionName(house))) named.set(regionName(house), mark);
    if (mark) groups.set(`${house.kind}:${mark}`, [...(groups.get(`${house.kind}:${mark}`) ?? []), house]);
  }
  for (const [id, houses] of groups) {
    if (houses.length > 1) for (const name of pluralNames(houses)) named.set(name, id.split(":")[1]);
  }
  return named;
}

// A case's row stays untinted: its number and ending already point at the board.
export function markText(root, view) {
  const named = namedMarks(view);
  if (!named.size) return;
  const names = [...named.keys()].sort((a, b) => b.length - a.length);
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${names.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const byLower = new Map([...named].map(([name, mark]) => [name.toLowerCase(), mark]));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: t => (t.parentElement.closest("button:not([aria-current=step]), kbd, summary, .ref, .case-row") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const text of texts) {
    const parts = text.data.split(pattern);
    if (parts.length < 2) continue;
    // A name keeps the punctuation after it on its line.
    text.replaceWith(...parts.map((part, i) => {
      if (!(i % 2)) return i && /^[,.;:!?]/.test(part) ? part.slice(1) : part;
      const ref = h("span", { class: `ref ref-${byLower.get(part.toLowerCase())} tone-${view.idea ?? "none"}` }, part);
      const tail = parts[i + 1].match(/^[,.;:!?]/)?.[0];
      return tail ? h("span", { class: "ref-tail" }, ref, tail) : ref;
    }));
  }
}

// Desk and study share the same quiet board and tappable answer rows.
export function focusMarks(view) {
  view.candidates = view.candidates.map((list, cell) => {
    const marked = list?.filter(d => view.marks.has(`${cell}:${d}`) || view.shown.has(`${cell}:${d}`)) ?? [];
    return marked.length ? marked : null;
  });
}

// Both scrolls read the same proof from the marks on the starting grid.
// The desk isolates a row on tap. Analyse opens a simple case immediately.
export function proofContent(view, move, ui, render, layout) {
  const places = move.kind === "cover"
    ? [...view.marks].filter(([, m]) => m.mark === "option").map(([id]) => Number(id.split(":")[0])) : [];
  const [head, ...lines] = scrollText(move, 4, places);
  const argued = failing(move) ?? move.branches?.map((_, i) => i) ?? [];
  const simple = i => !move.branches[i].steps.some(s => s.branches);
  const direct = layout === "study" && move.source !== null && argued.every(simple);
  const openCase = branch => {
    ui.walk = { branch, seg: 0, step: 0 };
    render();
  };
  // A single refutation thread has no other arrows to hide.
  const isolate = move.source !== null || lines.filter(l => typeof l !== "string").length > 1;
  const body = ui.raw || ui.walk ? [cases(move, ui, render, layout)]
    : answerLines(lines, ui, isolate ? render : null, direct ? openCase : null);
  const proof = { head, body };
  if (!argued.length || direct || ui.walk) return proof;
  const single = argued.length === 1 && simple(argued[0]);
  const back = move.kind === "map" ? STEP.rawOn : SCROLL.back;
  proof.follow = {
    label: ui.raw ? back : single ? STEP.walk : argued.length === 1 ? STEP.rawOff : SCROLL.cases(argued.length),
    run() {
      ui.row = null;
      ui.page = 0;
      if (single) return openCase(argued[0]);
      ui.raw = !ui.raw;
      render();
    },
  };
  return proof;
}

const caseNumber = n => h("span", { class: "case-n" }, h("span", {}, n));

function answerLines(body, ui, render, openCase) {
  // A line of words or a case's row (numbered as on the board).
  let thread = 0;
  const line = item => {
    if (typeof item === "string") return h("p", { class: "saying" }, item);
    // Failing cases keep their original numbers. Threads ending in a
    // single cell have no printed number and follow the thread order.
    const row = item.n ? item.n - 1 : thread++;
    return h(render ? "button" : "p", {
      class: `saying case-row${openCase ? " openCase" : ""}${item.n ? " numbered" : ""}`,
      ...render && {
        type: "button", "data-focus": `answer-${row}`, "aria-pressed": openCase ? null : String(ui.row === row),
        onclick() {
          if (openCase) return openCase(row);
          ui.row = ui.row === row ? null : row;
          render();
        },
      },
    }, item.n && caseNumber(item.n), item.chain,
    item.end && (item.fail ? [" ", h("span", { class: "ref-tail" }, "→ ", h("span", { class: "ref ref-fail tone-fail" }, item.end))] : ` ${item.end}`));
  };
  return body.map(line);
}

// The cases (with any nested fork branches shown indented under their parent),
// or the one segment walked through alone. Both scrolls use one key per
// simple case and leave a walk's stepper to the page (`walkStepper`).
function cases(move, ui, rerender, layout = "card") {
  const lean = layout !== "card";
  const many = move.branches.length > 1;
  // Both scrolls argue a sole surviving option by the failed cases (D173).
  const left = lean && survivor(move);
  return h("ol", { class: "cases" }, move.branches.flatMap((b, i) => {
    if (b === left) return [];
    const segs = segmentsOf(b);
    if (!ui.walk) {
      return segs.map((seg, s) => {
        const label = seg.kind === "fork" ? STEP.forkLabel(seg.forkIndex)
          : seg.kind === "sub" ? STEP.subLabel
          : STEP.caseLabel(i, many);
        const canWalk = seg.frames.length > 1 || b.contradiction;
        const walkButton = () => h("button", { class: "link quiet", type: "button", "data-focus": `case-${i}-${s} next-${i}`,
          onclick: () => { ui.walk = { branch: i, seg: s, step: 0 }; rerender(); } }, STEP.walk);
        if (layout === "desk" && !many && seg.kind === "trunk") return canWalk ? h("li", { class: "case walk-only" }, walkButton()) : [];
        const rowClass = seg.kind === "trunk" ? "case" : "case case-fork";
        // Lean, a case that can be walked is one key: its name, its fact and how it ends.
        if (lean && canWalk && segs.length === 1) {
          return h("li", { class: rowClass }, h("button", { class: "case-key", type: "button", "data-focus": `case-${i}-${s} next-${i}`,
            "aria-label": `${label}: ${factPhrase(seg.fact)}${seg.status ? `, ${seg.status}` : ""}. ${STEP.walk}`,
            onclick: () => { ui.walk = { branch: i, seg: s, step: 0 }; rerender(); } },
          ...(seg.kind === "trunk" ? caseHead(i, many, b.assumption, seg) : [
            h("span", { class: "case-label" }, label),
            h("span", { class: "case-fact" }, factPhrase(seg.fact)),
            seg.status ? h("span", { class: `case-status${seg.bad ? " bad" : ""}` }, seg.status) : null])));
        }
        return h("li", { class: rowClass },
          h("div", { class: "case-head" },
            h("span", { class: "case-label" }, label),
            h("span", { class: "case-fact" }, factPhrase(seg.fact)),
            seg.status ? h("span", { class: `case-status${seg.bad ? " bad" : ""}` }, seg.status) : null,
            canWalk ? walkButton() : null));
      });
    }
    if (ui.walk.branch !== i) return [];
    const s = Math.max(0, Math.min(ui.walk.seg ?? 0, segs.length - 1));
    const seg = segs[s];
    const frames = seg.frames;
    const total = frames.length - 1;
    const at = Math.max(0, Math.min(ui.walk.step, total));

    function describe(frame) {
      if (frame.kind === "start") return STEP.supposed(b.assumption);
      if (frame.kind === "step" || frame.kind === "sub-step") return stepPhrase(frame.step);
      if (frame.kind === "sub-start") return STEP.alsoSupposed(frame.inner.assumption, frame.lemma.fact);
      if (frame.kind === "sub-end") {
        const denied = frame.lemma.source === null ? frame.lemma.fact : { ...frame.inner.assumption, value: false };
        return frame.inner.contradiction
          ? STEP.subImpossible(frame.inner.witness, denied)
          : STEP.subReached(frame.lemma.fact);
      }
      return b.contradiction ? STEP.impossible(b.witness) : STEP.reached(headline(move));
    }

    const isSub = frames[at].kind.startsWith("sub-");
    const sequence = layout === "study" && h("div", { class: "sequence" }, frames.map((frame, n) =>
      h("button", {
        type: "button", "data-focus": "frame-" + n, "aria-current": at === n ? "step" : null,
        onclick() { if (n !== at) { ui.walk.step = n; rerender(); } },
      }, h("span", { class: "ordinal" }, String(n + 1)), h("span", { class: "phrase" }, describe(frame)))));
    const label = seg.kind === "fork" ? STEP.forkLabel(seg.forkIndex)
      : seg.kind === "sub" ? STEP.subLabel
      : STEP.caseLabel(i, many);
    const factNode = seg.kind === "trunk"
      ? h("span", { class: "case-fact" }, factPhrase(b.assumption))
      : h("span", { class: "case-fact" }, factPhrase(b.assumption), h("span", { class: "case-sub" }, ` › ${factPhrase(seg.fact)}`));
    // Lean, a walked case is headed like its answer row: its number as on the
    // board, its fact in words and how it ends (D173).
    if (lean && seg.kind === "trunk") {
      return [h("li", { class: "case open" },
        h("p", { class: `case-row${many ? " numbered" : ""}` }, ...caseHead(i, many, b.assumption, seg)),
        sequence || h("p", { class: "case-line" }, describe(frames[at])))];
    }
    return [h("li", { class: "case open" },
      h("div", { class: "case-head" },
        h("span", { class: "case-label" }, label),
        factNode,
        seg.status ? h("span", { class: `case-status${seg.bad ? " bad" : ""}` }, seg.status) : null),
      sequence || h("p", { class: isSub ? "case-line sub" : "case-line" }, describe(frames[at])),
      lean ? null : h("div", { class: "stepper" }, ...stepperKeys(i, s, at, total, ui, rerender),
        h("button", { class: "link quiet push", type: "button", "data-focus": `done-${i} case-${i}-${s}`,
          onclick: () => { ui.walk = null; rerender(); } }, STEP.done)))];
  }));
}

// A case on the desk as its answer row reads: its number as on the board, its
// fact in words and, when it fails, that it fails (every other case reaches
// the title's result).
const caseHead = (i, many, fact, seg) => [
  many && caseNumber(i + 1), h("span", { class: "case-fact" }, STEP.fact(fact)),
  seg.bad && [" ", h("span", { class: "case-status bad" }, seg.status)],
].filter(Boolean);

// Back, the count and forward through a walked case.
function stepperKeys(i, s, at, total, ui, rerender) {
  return [
    h("button", { class: "button text", type: "button", "aria-label": STEP.previous, disabled: at === 0,
      "data-focus": `back-${i} next-${i} case-${i}-${s}`,
      onclick: () => { ui.walk.step--; rerender(); } }, STEP.back),
    h("span", { class: "count" }, STEP.count(at + 1, total + 1)),
    h("button", { class: "button text", type: "button", "aria-label": STEP.next, disabled: at === total,
      "data-focus": `next-${i} back-${i} case-${i}-${s}`,
      onclick: () => { ui.walk.step++; rerender(); } }, STEP.forward),
  ];
}

// The walk's stepper on its own, for a page that keeps it in one place below
// the words (the desk's scroll, D170).
export function walkStepper(move, ui, rerender) {
  const segs = segmentsOf(move.branches[ui.walk.branch]);
  const s = Math.max(0, Math.min(ui.walk.seg ?? 0, segs.length - 1));
  const total = segs[s].frames.length - 1;
  const at = Math.max(0, Math.min(ui.walk.step, total));
  return h("div", { class: "stepper" }, ...stepperKeys(ui.walk.branch, s, at, total, ui, rerender));
}

// A step card that is taller than the room its column leaves shows a page at
// a time (dom.fitPages), whole blocks only: its lines, and each case. Its head
// (the idea) stays on every page. The page is the step's own (`ui.page`).
// `frame` is what must not overflow: the column, or the phone's help (D133);
// `into`, the row its page arrows go in (dom.fitPages).
export function fitCard(host, ui, rerender, frame = host.closest(".side"), into = null) {
  const card = host.querySelector(".step");
  if (!card) return;
  // An open case is one block; only one too tall for any page breaks into its lines.
  const blocks = split => [...card.children].filter(child => !child.classList.contains("step-meta"))
    .flatMap(child => (!child.classList.contains("cases") ? [child]
      : [...child.children].flatMap(item => (split && item.classList.contains("open") ? [...item.children] : [item]))));
  const reader = ui.walk ?? ui;
  const fit = split => fitPages(card, { items: blocks(split), at: reader.page ?? 0, frame, into, name: "card", pick: i => { reader.page = i; rerender(); } });
  reader.page = fit(false);
  if (frame && frame.scrollHeight > frame.clientHeight && card.querySelector(".case.open")) reader.page = fit(true);
}

// The arrow keys step through an open case, Escape closes it. True when handled.
export function walkKey(event, move, ui) {
  if (!ui.walk || !move?.branches) return false;
  const segs = segmentsOf(move.branches[ui.walk.branch]);
  const seg = segs[Math.max(0, Math.min(ui.walk.seg ?? 0, segs.length - 1))];
  const last = seg.frames.length - 1;
  if (event.key === "ArrowRight" && ui.walk.step < last) ui.walk.step++;
  else if (event.key === "ArrowLeft" && ui.walk.step > 0) ui.walk.step--;
  else if (event.key === "Escape") { ui.walk = null; }
  else return ["ArrowRight", "ArrowLeft"].includes(event.key);
  return true;
}
