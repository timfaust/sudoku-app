// The day calendar (docs/APP_CONCEPT.md#sudoku-of-the-day): it lies in the
// writing box over the tools and offers the day's three leaves. The page stays
// empty until one is chosen. Then the calendar's leaf is torn off (leaf.js) and
// the desk lies ready underneath.
import { createBoard } from "../board.js";
import { h, svg } from "../dom.js";
import { dateOf, layOut, leaves, timeOf } from "../daily.js";
import { completionSeal, levelSeal, titlePlate } from "../seals.js";
import { boardView } from "../step.js";
import { BOARD, CALENDAR as C, REGIONS } from "../text.js";
import { failure } from "./failure.js";

const BLANK = Array(81).fill(0);
const THREAD = "M14 14V6Q14 1 19 1M62 14V6Q62 1 57 1M180 14V6Q180 1 185 1M228 14V6Q228 1 223 1M346 14V6Q346 1 351 1M394 14V6Q394 1 389 1M14 14H394";

// The book's cloth and lacing across the top, and what the earlier leaves left
// under it.
function binding() {
  const lace = svg("svg", { viewBox: "0 0 408 30", preserveAspectRatio: "none", "aria-hidden": true });
  for (const x of [14, 62, 180, 228, 346, 394]) lace.append(svg("circle", { cx: x, cy: 14, r: 3, fill: "#162b23" }));
  for (const [stroke, width, y] of [["#1b271d", 3, 1.6], ["#b8996a", 2.6, 0], ["#ffe8b1", 1.1, -.6]]) {
    lace.append(svg("path", { d: THREAD, fill: "none", stroke, "stroke-width": width, "stroke-linecap": "round", transform: `translate(0 ${y})` }));
  }
  let edge = "";
  for (let x = 406; x > 0; x -= 6) edge += `L${x} ${(7.6 + 1.3 * Math.sin(x * 1.7) + .9 * Math.sin(x * .61)).toFixed(1)}`;
  const stub = svg("svg", { class: "stub", viewBox: "0 0 408 13", preserveAspectRatio: "none", "aria-hidden": true });
  stub.append(svg("path", { d: `M0 0H408V8${edge}L0 8Z`, fill: "#fffaec" }));
  return h("div", { class: "binding" }, stub, h("div", { class: "cloth" }, lace));
}

// One of the day's leaves: its level, its word, and how far the player got.
function choice({ grade, level, solved, filled }) {
  const state = solved ? C.solved : filled ? C.started : null;
  return h("button", {
    type: "button", class: "grade", "data-focus": `grade-${grade}`,
    "aria-label": [C.grades[grade], state].filter(Boolean).join(", "),
    onclick: () => layOut(grade).then(puzzle => { location.hash = `#daily/${puzzle}`; }, () => {}),
  }, levelSeal(level), h("span", {}, C.grades[grade]),
  solved ? h("i", { class: "done" }, completionSeal())
    : filled ? h("i", { class: "stroke", style: `--filled: ${filled}` }) : h("i"));
}

export function mountDaily(root) {
  let gone = false;
  const { weekday, day, month } = C.printed(timeOf(dateOf()));
  const boardHost = h("div", { class: "board-host" });
  const plate = h("div", { class: "plate" }, h("h1", {}, C.title));
  const sizes = new ResizeObserver(() => {
    plate.querySelector(":scope > svg")?.remove();
    if (plate.offsetWidth) plate.prepend(titlePlate(plate.offsetWidth, plate.offsetHeight, null));
  });
  sizes.observe(plate);
  leaves().then(found => {
    if (gone) return;
    createBoard(boardHost, {}).render(boardView({ grid: BLANK, candidates: BLANK.map(() => null) }, BLANK, BOARD.label));
    root.replaceChildren(
      h("section", { class: "folio", "aria-label": REGIONS.board }, h("div", { class: "folio-cover" }), boardHost, h("footer")),
      h("div", { class: "writing" }, h("section", { class: "suzuri", "aria-label": C.title }, h("header", {}, plate),
        h("div", { class: "implements" }, h("section", { class: "calendar", "aria-label": C.label },
          h("div", { class: "leaf" },
            h("p", { class: "date" }, h("span", {}, weekday), h("strong", {}, day), h("span", {}, month)),
            h("div", { class: "grades" }, found.map(choice))),
          binding())))));
  }).catch(error => { if (!gone) root.replaceChildren(failure(error.message, { title: C.title })); });
  return { show() {}, destroy() { gone = true; sizes.disconnect(); } };
}
