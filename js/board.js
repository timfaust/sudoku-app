// The board: one SVG component for every mode. It draws what it is given and
// reports taps; it decides nothing about Sudoku (D49).
//
// A view is
//   { grid, givens, candidates,            // 81 digits (0 empty), 81 booleans, 81 lists or null
//     shade: Map(cell -> [role]),          // role: house, base, cover, fail, assume, force, mistake, clash, by,
//                                          //   ringed (a placement circled in red pencil)
//                                          //   (peer for an unshaded cell in the selection's houses)
//     marks: Map("cell:digit" -> { mark, idea, ringed }),
//                                          // mark: place, remove, option, chain, later,
//                                          //   next (forced next in a case), gone (ruled out in a case),
//                                          //   struck (removed by the player, candidates hidden; ringed
//                                          //   circles it in red pencil)
//     placed: Map(cell -> { digit, idea, latest, assumed, refuted }), // digits placed inside a case walked through
//     ghosts: Map(cell -> [digit]),        // candidates a case ruled out in a cell it then filled
//     links: [{ from, to, idea? }], linkIdea, // implication arrows between candidates
//     numbers: Map("cell:digit" -> n),     // numbered choices
//     targets: { cells, idea },            // frame around the conclusion throughout a proof
//     notes: { cell: { corner, centre } }, // the player's own marks, drawn in cells shown without candidates
//     peers: Set(cell), sameDigit,         // reading aids: the selection's houses, its digit
//     idea, selected, also, label }        // the tone of the shading; a cell or null; more selected
//                                          //   cells (a Set or null); a summary

import { svg as el } from "./dom.js";
import { ROWS, colOf, rowOf } from "./geometry.js";
import { BOARD, IDEAS } from "./text.js";

const CELL = 100;
const SIZE = 9 * CELL;
const PAD = 46; // room for the row and column labels
const BOX = `${-PAD} ${-PAD} ${SIZE + PAD + 6} ${SIZE + PAD + 6}`; // the board with its labels, and its outer line's half
const INSET = 4; // the selection's outline, inside its cell
const SLOT = 28; // pencil marks sit on a 3 × 3 grid a little inside the cell
const STRIKE = 30; // half the slash through a refuted assumption
const LATEST = 36; // the disc under the digit a case forced last
const BIG = 34; // a placement alone in its cell, on a disc as wide as the latest
// Corner notes fill top then bottom in rows of 4; a 9th opens the 5th column.
const CORNER = { left: 20, top: 21, step: 20, row: 4, wide: { left: 18, step: 16, row: 5 } };
export const slot = (cell, digit) => ({
  x: colOf(cell) * CELL + CELL / 2 + (((digit - 1) % 3) - 1) * SLOT,
  y: rowOf(cell) * CELL + CELL / 2 + (Math.floor((digit - 1) / 3) - 1) * SLOT,
});

// A loose loop drawn by hand around (x, y): it starts above right, runs once
// round a little wider each way and overshoots its start. The cell fixes the
// wobble, so the same ring is drawn again on every redraw.
function ring(x, y, r, cell) {
  const start = -1.05 + ((cell * 7) % 5) * .09;
  const points = Array.from({ length: 29 }, (_, i) => {
    const a = start - i * (2 * Math.PI + .5) / 28;
    const grow = 1 + .07 * i / 28 + .03 * Math.sin(3 * a + cell);
    return { x: x + Math.cos(a) * r * .94 * grow, y: y + Math.sin(a) * r * 1.06 * grow };
  });
  const mid = (p, q) => `${((p.x + q.x) / 2).toFixed(1)} ${((p.y + q.y) / 2).toFixed(1)}`;
  let d = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) d += ` Q${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${mid(points[i], points[i + 1])}`;
  return el("path", { d, pathLength: 1, class: "ring" });
}

// The point `by` units from `p` toward `q`.
function toward(p, q, by) {
  const length = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  return { x: p.x + ((q.x - p.x) / length) * by, y: p.y + ((q.y - p.y) / length) * by };
}

// Frame adjacent results once, never enclosing a cell outside the conclusion.
export function targetBoxes(cells) {
  const left = new Set(cells);
  const boxes = [];
  for (const cell of left) {
    let width = 1, height = 1;
    left.delete(cell);
    while (cell % 9 + width < 9 && left.delete(cell + width)) width++;
    const offsets = Array.from({ length: width }, (_, x) => x);
    while (offsets.every(x => left.has(cell + 9 * height + x))) {
      for (const x of offsets) left.delete(cell + 9 * height + x);
      height++;
    }
    boxes.push({ cell, width, height });
  }
  return boxes;
}

function targetInk({ cells, idea }) {
  const layer = el("g", { class: "targetInk tone-" + idea, "pointer-events": "none", "aria-hidden": "true" });
  for (const { cell, width, height } of targetBoxes(cells)) {
    const group = el("g", { transform: `translate(${colOf(cell) * CELL} ${rowOf(cell) * CELL})`, fill: "var(--tone)" });
    const w = width * CELL, h = height * CELL;
    for (const [x, y, angle, length] of [[0, 0, 0, w], [w, 0, 90, h], [w, h, 180, w], [0, h, 270, h]]) {
      const side = el("g", { transform: `translate(${x} ${y}) rotate(${angle})` });
      const end = length - 15.7;
      side.append(el("path", { d: `M4.55 16 Q10.8 12.6 13.8 4.5 Q${length * .49} 3.2 ${end} 4.9 L${end} 6.4 Q${length * .54} 6.8 15.6 6.9 Q12 14.2 6.4 16Z` }),
        el("circle", { cx: 6.5, cy: 6.5, r: 2.1 }));
      group.append(side);
    }
    layer.append(group);
  }
  return layer;
}

// `interactive` boards take cell selections, and show it on hover. With
// `onPress`, a press on a cell reports it at once, with whether a modifier
// (Ctrl, Cmd or Shift) adds to the selection, dragging on from it (a mouse, a
// finger or the pen alike) reports each further cell to `onDrag`, and letting
// go reports the cell under the pointer, with the candidate slot under it, to
// `onRelease` (a press redraws the board, so no click follows it). An
// `underlay` ({ layer, over, render(view, svg) }) puts its layer under the
// grid and its `over` above everything, and redraws after the board.
export function createBoard(host, {
  underlay = null,
  onCell = () => {}, onCandidate = () => {}, onPress = null, onDrag = () => {}, onRelease = () => {}, interactive = false,
} = {}) {
  const svg = el("svg", {
    class: "board",
    viewBox: BOX,
    role: "img",
    tabindex: "0",
  });
  host.replaceChildren(svg);
  let current = null;

  // A click on a marked candidate names it; on a cell, the candidate slot
  // under the pointer comes along, for views that ask about candidates.
  svg.addEventListener("click", event => {
    const target = event.target.closest("[data-cell]");
    if (!target) return;
    const cell = Number(target.dataset.cell);
    if (target.dataset.digit) onCandidate(cell, Number(target.dataset.digit));
    else onCell(cell, slotAt(event, cell));
  });

  let dragging = null; // the last cell pressed or dragged over, while the pointer is down
  // The cell under the pointer, found by where it is: the board holds the
  // pointer from the press on, so the event's own target is the board.
  const cellAt = event => {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("[data-cell]");
    return target && svg.contains(target) ? Number(target.dataset.cell) : null;
  };
  if (onPress) {
    svg.addEventListener("pointerdown", event => {
      const cell = cellAt(event);
      if (event.button !== 0 || cell === null) return;
      svg.setPointerCapture(event.pointerId);
      dragging = cell;
      onPress(cell, { add: event.ctrlKey || event.metaKey || event.shiftKey });
    });
    svg.addEventListener("pointermove", event => {
      if (dragging === null) return;
      const cell = cellAt(event);
      if (cell === null || cell === dragging) return;
      dragging = cell;
      onDrag(cell);
    });
    svg.addEventListener("pointerup", event => {
      if (dragging === null) return;
      dragging = null;
      const cell = cellAt(event);
      if (cell !== null) onRelease(cell, slotAt(event, cell));
    });
    svg.addEventListener("pointercancel", () => { dragging = null; });
  }
  // A long press opens no menu on the board.
  svg.addEventListener("contextmenu", event => event.preventDefault());

  function slotAt(event, cell) {
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const third = i => Math.max(0, Math.min(2, Math.floor((i * 3) / CELL)));
    return third(p.y - rowOf(cell) * CELL) * 3 + third(p.x - colOf(cell) * CELL) + 1;
  }

  function defs() {
    const d = el("defs");
    for (const idea of Object.keys(IDEAS)) {
      const marker = el("marker", {
        id: `arrow-${idea}`, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 4.5, markerHeight: 4.5, orient: "auto-start-reverse",
      });
      marker.append(el("path", { d: "M0,0 L10,5 L0,10 z", class: `arrowhead tone-${idea}` }));
      d.append(marker);
    }
    return d;
  }

  // The cells are made once and kept: a redraw only changes their classes, so
  // the cell a finger or the pen pressed stays in the page, and the browser
  // keeps the touch it began (a removed target loses the next tap).
  const cellLayer = el("g", { class: "cells" });
  for (let cell = 0; cell < 81; cell++) {
    cellLayer.append(el("rect", { x: colOf(cell) * CELL, y: rowOf(cell) * CELL, width: CELL, height: CELL, "data-cell": cell, class: "cell" }));
  }
  function cells(view) {
    [...cellLayer.children].forEach((rect, cell) => {
      const roles = view.shade?.get(cell) ?? [];
      const classes = ["cell", ...roles.map(r => `shade-${r}`)];
      if (!roles.length && view.peers?.has(cell)) classes.push("shade-peer");
      if (view.selected === cell || view.also?.has(cell)) classes.push("selected");
      rect.setAttribute("class", classes.join(" "));
    });
  }

  function grid() {
    const layer = el("g", { class: "grid", "aria-hidden": "true" });
    for (let i = 1; i < 9; i++) {
      const cls = i % 3 ? "minor" : "major";
      layer.append(el("line", { x1: i * CELL, y1: 0, x2: i * CELL, y2: SIZE, class: cls }));
      layer.append(el("line", { x1: 0, y1: i * CELL, x2: SIZE, y2: i * CELL, class: cls }));
    }
    layer.append(el("rect", { x: 0, y: 0, width: SIZE, height: SIZE, class: "frame" }));
    return layer;
  }

  // A contradiction's cell or house, framed above the grid lines, so it differs
  // from an assumption by shape as well as colour. Its cells are one rectangle.
  function contradiction(view) {
    const layer = el("g", { class: "contradiction", "aria-hidden": "true" });
    const cells = [...(view.shade ?? [])].filter(([, roles]) => roles.includes("fail")).map(([cell]) => cell);
    if (cells.length) {
      const rows = cells.map(rowOf);
      const cols = cells.map(colOf);
      const top = Math.min(...rows) * CELL + INSET;
      const left = Math.min(...cols) * CELL + INSET;
      layer.append(el("rect", {
        x: left, y: top, width: (Math.max(...cols) + 1) * CELL - INSET - left, height: (Math.max(...rows) + 1) * CELL - INSET - top,
      }));
    }
    return layer;
  }

  // The selected cells' outlines, above the grid lines: a shape as well as a tint.
  function selection(view) {
    const layer = el("g", { class: "selection", "aria-hidden": "true" });
    const cells = new Set(view.also ?? []);
    if (view.selected !== null && view.selected !== undefined) cells.add(view.selected);
    for (const cell of cells) {
      layer.append(el("rect", {
        x: colOf(cell) * CELL + INSET, y: rowOf(cell) * CELL + INSET, width: CELL - 2 * INSET, height: CELL - 2 * INSET,
      }));
    }
    return layer;
  }

  // The player's notes in an empty cell: corner notes along its top from the
  // left (then along its bottom), centre notes across its middle. A crossed
  // corner keeps its place, struck in graphite; a removal fact among them
  // (marked "struck") is struck in ink.
  function notes(cell, { corner = [], centre = [], crossed = [] }, marks) {
    const g = el("g", { class: "notes" });
    const left = colOf(cell) * CELL;
    const top = rowOf(cell) * CELL;
    const list = [...new Set([...corner, ...crossed])].sort();
    const { left: inset, step, row } = list.length > 8 ? CORNER.wide : CORNER;
    list.forEach((digit, i) => {
      const x = left + inset + (i % row) * step;
      const y = i < row ? top + CORNER.top : top + CELL - CORNER.top;
      const mark = marks?.get(`${cell}:${digit}`);
      const ink = mark?.mark === "struck";
      const struck = ink || crossed.includes(digit);
      g.append(el("text", { x, y, class: struck ? "note-corner struck" : "note-corner" }, String(digit)));
      if (struck) g.append(el("path", {
        class: ink ? "pencil-line ink" : "pencil-line", "data-strike": `${cell}:${digit}`,
        d: `M${x - 8} ${y + 10} q9 -10 16 -20`, pathLength: 1,
      }));
      if (mark?.ringed) g.append(ring(x, y, 12.5, cell));
    });
    if (centre.length) {
      const size = centre.length <= 5 ? "" : centre.length <= 7 ? " smaller" : " smallest";
      g.append(el("text", { x: left + CELL / 2, y: top + CELL / 2, class: `note-centre${size}` }, centre.join("")));
    }
    return g;
  }

  function labels() {
    const layer = el("g", { class: "labels", "aria-hidden": "true" });
    for (let i = 0; i < 9; i++) {
      layer.append(el("text", { x: i * CELL + CELL / 2, y: -PAD / 2 }, String(i + 1)));
      layer.append(el("text", { x: -PAD / 2, y: i * CELL + CELL / 2 }, ROWS[i]));
    }
    return layer;
  }

  // A placement alone in its cell is the cell's answer: it is drawn at the
  // cell's centre, nearly a digit's size, so the step's point is seen first.
  function candidate(cell, digit, mark, at = slot(cell, digit), alone = false) {
    const big = alone && (mark?.mark === "place" || mark?.mark === "next");
    const { x, y } = big ? { x: colOf(cell) * CELL + CELL / 2, y: rowOf(cell) * CELL + CELL / 2 } : at;
    const same = !mark && digit === current?.sameDigit ? " same" : "";
    const g = el("g", { class: `cand${mark ? ` mark-${mark.mark}${mark.idea ? ` tone-${mark.idea}` : ""}` : ""}${big ? " big" : ""}${same}` });
    if (mark) {
      g.setAttribute("data-cell", cell);
      g.setAttribute("data-digit", digit);
      if (mark.level != null) {
        g.classList.toggle("dark", mark.level >= 6);
        g.style.setProperty("--heat", `${mark.level * 10}%`);
        g.append(el("title", {}, mark.label));
      }
      const r = big ? BIG : 13.5;
      if (mark.ringed) g.append(ring(x, y, 12.5, cell));
      else if (mark.mark === "option") {
        g.append(el("rect", { x: x - r, y: y - r, width: 2 * r, height: 2 * r, rx: 5, class: "badge" }));
      } else {
        g.append(el("circle", { cx: x, cy: y, r, class: "badge" }));
      }
      if (["remove", "gone", "struck"].includes(mark.mark)) g.append(el("line", { x1: x - 9, y1: y + 9, x2: x + 9, y2: y - 9, class: "slash" }));
    }
    g.append(el("text", { x, y, class: "digit-small" }, String(digit)));
    return g;
  }

  function ghostAt(cell, digit, placed, ghosts = []) {
    const x = colOf(cell) * CELL + CELL / 2, y = rowOf(cell) * CELL + CELL / 2;
    const target = digit === 5 ? ([1, 3, 7, 9].find(d => !ghosts.includes(d)) ?? 1) : digit;
    const own = slot(cell, target);
    return placed.latest ? toward({ x, y }, own, LATEST + (own.x !== x && own.y !== y ? 11 : 6)) : own;
  }

  function contents(view) {
    const layer = el("g", { class: "contents" });
    for (let cell = 0; cell < 81; cell++) {
      const x = colOf(cell) * CELL + CELL / 2;
      const y = rowOf(cell) * CELL + CELL / 2;
      const placed = view.placed?.get(cell);
      if (view.grid[cell]) {
        const roles = view.shade?.get(cell) ?? [];
        const kind = view.givens[cell] ? "given" : roles.includes("mistake") ? "wrong" : "solved";
        const digit = el("text", { x, y, class: `digit ${kind}` }, String(view.grid[cell]));
        digit.dataset.at = cell;
        layer.append(digit);
        // A mistake or a duplicate is underlined, so it never depends on its colour alone.
        if (kind === "wrong" || roles.includes("clash")) layer.append(el("line", { x1: x - 20, y1: y + 33, x2: x + 20, y2: y + 33, class: "wrong-mark" }));
        if (roles.includes("ringed")) layer.append(ring(x, y, 29, cell));
        if (roles.includes("blocker")) layer.append(el("circle", { cx: x, cy: y, r: 33, class: "blocker" }));
      } else if (placed) {
        // The digit forced last sits on a disc: a shape as well as a colour.
        if (placed.latest) layer.append(el("circle", { cx: x, cy: y, r: LATEST, class: `latest-disc tone-${placed.idea}` }));
        layer.append(el("text", { x, y, class: `digit hypothetical${placed.outer ? " outer" : ""} tone-${placed.idea}` }, String(placed.digit)));
        // An assumption that failed is struck through: the step's conclusion.
        if (placed.refuted) layer.append(el("line", { x1: x - STRIKE, y1: y + STRIKE, x2: x + STRIKE, y2: y - STRIKE, class: "refuted" }));
        // Candidates the case ruled out here before filling the cell keep their
        // own spot, as anywhere else, moved just outside a ring; the middle
        // one, under the digit, goes to the cell's top corner.
        const ghosts = view.ghosts?.get(cell) ?? [];
        ghosts.forEach(digit => {
          const at = ghostAt(cell, digit, placed, ghosts);
          const ghost = candidate(cell, digit, { mark: "gone", idea: placed.idea }, at);
          ghost.removeAttribute("data-cell");
          layer.append(ghost);
        });
      } else {
        const shown = view.candidates[cell] ?? [];
        for (const digit of shown) {
          layer.append(candidate(cell, digit, view.marks?.get(`${cell}:${digit}`), undefined, shown.length === 1));
        }
        if (!view.candidates[cell] && view.notes?.[cell]) layer.append(notes(cell, view.notes[cell], view.marks));
      }
    }
    return layer;
  }

  // Each arrow bows a little to one side, so arrows that share a line stay
  // apart. Arrows run beneath the digits, which an outline keeps readable.
  function links(view) {
    const layer = el("g", { class: `links tone-${view.linkIdea ?? "cases"}`, "aria-hidden": "true" });
    // An end at a digit written big in its cell (placed, assumed, or a sole
    // marked place/next candidate) meets it just outside the digit's shape or
    // on its ring; any other end meets its candidate's spot.
    const bigCand = f => {
      const mark = view.marks?.get(`${f.cell}:${f.digit}`)?.mark;
      return f.value && (mark === "place" || mark === "next")
        && view.candidates[f.cell]?.length === 1 && view.candidates[f.cell][0] === f.digit;
    };
    const big = f => f.value && (view.placed?.get(f.cell)?.digit === f.digit || view.grid[f.cell] === f.digit || bigCand(f));
    const middle = cell => ({ x: colOf(cell) * CELL + CELL / 2, y: rowOf(cell) * CELL + CELL / 2 });
    const edge = (f, aim) => {
      if (!big(f)) {
        const at = slot(f.cell, f.digit);
        return toward(at, aim, 16);
      }
      const at = middle(f.cell);
      if (view.placed?.get(f.cell)?.latest) return toward(at, aim, LATEST - 1);
      if (bigCand(f)) return toward(at, aim, BIG);
      const dx = aim.x - at.x;
      const dy = aim.y - at.y;
      const length = Math.hypot(dx, dy) || 1;
      return toward(at, aim, 1 / Math.hypot(dx / length / 23, dy / length / 30));
    };
    for (const link of view.links ?? []) {
      const a = big(link.from) ? middle(link.from.cell) : slot(link.from.cell, link.from.digit);
      const b = big(link.to) ? middle(link.to.cell) : slot(link.to.cell, link.to.digit);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      const bow = Math.min(length * 0.16, 60);
      // Each arrow bows to its left, or to its right where that keeps it on the board.
      const side = sign => ({ x: (a.x + b.x) / 2 - sign * (dy / length) * bow, y: (a.y + b.y) / 2 + sign * (dx / length) * bow });
      const inside = p => p.x > 10 && p.x < 9 * CELL - 10 && p.y > 10 && p.y < 9 * CELL - 10;
      const c = inside(side(1)) ? side(1) : side(-1);
      // Each end sits on the side facing the other end.
      const start = edge(link.from, b);
      const end = edge(link.to, a);
      const tip = toward(end, a, 2);
      const d = `M${start.x},${start.y} Q${c.x},${c.y} ${tip.x},${tip.y}`;
      const idea = link.idea ?? view.linkIdea ?? "cases";
      layer.append(el("path", { d, class: `stroke tone-${idea}`, "marker-end": `url(#arrow-${idea})` }));
    }
    return layer;
  }

  function numbers(view) {
    const layer = el("g", { class: "numbers", "aria-hidden": "true" });
    for (const [id, n] of view.numbers ?? []) {
      const [cell, digit] = id.split(":").map(Number);
      const placed = view.placed?.get(cell);
      const ghosts = view.ghosts?.get(cell) ?? [];
      const { x, y } = placed && ghosts.includes(digit) ? ghostAt(cell, digit, placed, ghosts) : slot(cell, digit);
      // A framed placement fills the cell. Tuck its number between the
      // central disc and the ornament, independent of the old pencil slot.
      const framed = view.targets?.cells.includes(cell) && view.candidates[cell]?.length === 1 &&
        view.marks.get(id)?.mark === "place";
      const inside = (v, middle) => Math.max(middle - CELL / 2 + 10.5, Math.min(middle + CELL / 2 - 10.5, v));
      const bx = framed ? (colOf(cell) + 1) * CELL - 19 : inside(x + 14, colOf(cell) * CELL + CELL / 2);
      const by = framed ? rowOf(cell) * CELL + 19 : inside(y - 14, rowOf(cell) * CELL + CELL / 2);
      const g = el("g", { class: "number" });
      g.append(el("circle", { cx: bx, cy: by, r: 9.5 }));
      g.append(el("text", { x: bx, y: by }, String(n)));
      layer.append(g);
    }
    return layer;
  }

  const gridLayer = grid();
  const labelLayer = labels();
  const over = el("g"); // marks, digits and links, drawn anew each time
  let frame;
  svg.replaceChildren(defs(), cellLayer, gridLayer, labelLayer, over);
  if (underlay) {
    cellLayer.after(underlay.layer);
    if (underlay.over) svg.append(underlay.over);
  }

  return {
    element: svg,
    render(view) {
      current = view;
      svg.setAttribute("class", `board tone-${view.idea ?? "none"}${interactive ? " interactive" : ""}${view.links?.length ? " has-links" : ""}${(view.selected ?? null) !== null ? " has-selection" : ""}`);
      svg.setAttribute("aria-label", view.label ?? BOARD.label);
      cells(view);
      frame?.remove();
      frame = view.targets && targetInk(view.targets);
      // The result stays visible over both printed and brushed contradictions.
      if (frame) svg.append(frame);
      over.replaceChildren(contradiction(view), selection(view), links(view), contents(view), numbers(view));
      underlay?.render(view, svg);
    },
  };
}

