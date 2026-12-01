// How to read a puzzle's drawing (SHAPE.md §4, D130): one page. A solve is built
// up mark by mark, the same drawing in every row, then five solves show five
// shapes, the last one the app stops on. The solves are starter puzzles' as they
// stood when this was written: illustrations, drawn by the app's own drawing,
// never a rating to go stale.

import { columnHead, h, shortcuts, svg } from "../dom.js";
import { solveDrawing } from "../strip.js";
import { SHAPE_PAGE } from "../text.js";

// Per round: effort, digits placed, whether it joins the round before. A
// puzzle stopped at the ceiling has `empty` cells to fill; its rest is the ones left.
const solve = (level, search, rounds, empty = null) => ({
  level, search, solved: empty === null, limited: empty !== null, puzzle: empty === null ? null : "0".repeat(empty).padEnd(81, "1"),
  strip: rounds.map(([burden, placed, joins]) => ({ burden, placed, joins: Boolean(joins) })),
});
const BUILT = solve(5, 509, [[1, 6], [1, 3], [1, 3], [1, 2], [1, 1], [3, 0], [2, 0, 1], [1, 1], [1, 1], [3, 0], [1, 2], [5, 3], [1, 5], [1, 6], [1, 6], [1, 8], [1, 6]]);
const FEELS = {
  stroll: solve(1, 96, [[1, 8], [1, 4], [1, 5], [1, 7], [1, 7], [1, 6], [1, 9], [1, 7], [1, 2]]),
  wall: solve(5, 108, [[1, 10], [1, 7], [1, 3], [2, 0], [5, 4, 1], [1, 6], [1, 7], [1, 9], [1, 9]]),
  stops: solve(4, 511, [[1, 3], [1, 2], [2, 0], [3, 0, 1], [1, 3], [1, 3], [1, 2], [2, 0], [3, 0], [4, 0], [1, 1], [1, 1], [2, 1], [1, 5], [1, 5], [1, 8], [1, 9], [1, 7], [1, 4], [1, 1]]),
  fight: solve(7, 346, [[1, 5], [1, 4], [1, 1], [2, 0], [3, 0], [2, 0, 1], [5, 0, 1], [7, 3, 1], [1, 2], [1, 3], [1, 7], [1, 9], [1, 10], [1, 7], [1, 4]]),
  stopped: solve(9, 640, [[1, 4], [1, 3], [1, 2], [2, 0], [3, 1, 1], [1, 2], [1, 3], [5, 0], [1, 1], [9, 0], [1, 2]], 58),
};

// The first step: a short line over a long one, as the drawing's width scales them.
function lengths() {
  const line = (y, x2, words) => [svg("line", { x1: 0, x2, y1: y, y2: y }), svg("text", { x: x2 + 5, y }, words)];
  const node = svg("svg", { class: "solve-drawing large shape-lines", viewBox: "0 0 359 48", "aria-hidden": "true" });
  node.append(...line(16, 90, SHAPE_PAGE.quick), ...line(32, 234, SHAPE_PAGE.slow));
  return node;
}

function step(name) {
  const [title, words] = SHAPE_PAGE.steps[name];
  return h("li", { class: "shape-step" },
    h("div", {}, h("h2", {}, title), h("p", {}, words)),
    h("div", { class: "shape-build", "data-step": name }, name === "length" ? lengths() : solveDrawing(BUILT, { size: "large" })));
}

// back(): to where the page was opened from, or to Learn when it was opened first (main.js).
export function mountShape(root, { back }) {
  shortcuts([]);
  root.replaceChildren(h("article", { class: "shape-page" },
    columnHead(SHAPE_PAGE.title, {
      aside: h("button", { class: "button text", type: "button", "data-focus": "back",
        onclick: back }, SHAPE_PAGE.back),
    }),
    h("p", { class: "shape-lead" }, SHAPE_PAGE.lead),
    h("ol", { class: "shape-steps" }, Object.keys(SHAPE_PAGE.steps).map(step)),
    h("h2", { class: "shape-feels-title" }, SHAPE_PAGE.feelsTitle),
    h("ul", { class: "shape-feels" }, Object.entries(FEELS).map(([name, rating]) => {
      const [title, words] = SHAPE_PAGE.feels[name];
      return h("li", { class: "shape-feel" }, solveDrawing(rating, { size: "large" }), h("div", {}, h("h3", {}, title), h("p", {}, words)));
    }))));
  return { show() {}, destroy() {} };
}
