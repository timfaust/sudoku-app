// A puzzle's face (D102): its givens on a quiet grid, the way the library
// shows a puzzle without giving anything away. Small, the givens are dots, so
// their pattern is what a player recognises; large, they are digits. The
// player's own cells are grey (a smaller dot, or a regular digit beside the
// givens' bold ones), so a face fills in as the puzzle is played.

import { svg } from "./dom.js";

const CELL = 10;
const SIZE = 9 * CELL;
const EDGE = 1; // room round the grid for the frame's outer half, so no edge is cut

// puzzle: the 81 givens ("0" for empty); mine: the player's 81 digits (0 for
// none), or true for every empty cell (a solved puzzle, as dots); digits: draw
// digits, else dots; label: the face in words, or null for a picture beside
// its words.
export function face(puzzle, { mine = null, digits = false, label = null } = {}) {
  const node = svg("svg", {
    class: `face${digits ? " large" : ""}`, viewBox: `${-EDGE} ${-EDGE} ${SIZE + 2 * EDGE} ${SIZE + 2 * EDGE}`,
    role: label ? "img" : null, "aria-label": label, "aria-hidden": label ? null : "true",
  });
  const add = (name, attrs, text) => node.append(svg(name, attrs, text));
  add("rect", { class: "face-paper", width: SIZE, height: SIZE });
  // The cells' lines first, so the boxes' lines lie over them where they cross.
  const lines = [1, 2, 4, 5, 7, 8].filter(() => digits).map(i => [i, "face-minor"]).concat([[3, "face-major"], [6, "face-major"]]);
  for (const [i, kind] of lines) {
    add("line", { class: kind, x1: i * CELL, x2: i * CELL, y1: 0, y2: SIZE });
    add("line", { class: kind, y1: i * CELL, y2: i * CELL, x1: 0, x2: SIZE });
  }
  add("rect", { class: "face-frame", width: SIZE, height: SIZE });
  [...puzzle].forEach((given, cell) => {
    const x = (cell % 9 + 0.5) * CELL;
    const y = (Math.floor(cell / 9) + 0.5) * CELL;
    const own = given === "0" && (mine === true ? !digits : Boolean(mine?.[cell]));
    if (given === "0" && !own) return;
    if (digits) add("text", { class: own ? "face-mine" : "face-given", x, y }, own ? mine[cell] : given);
    else add("circle", { class: own ? "face-mine" : "face-given", cx: x, cy: y, r: own ? 1.9 : 2.6 });
  });
  return node;
}
