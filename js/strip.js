// The difficulty strip: one bar per round, the profile's two numbers (D31,
// D60) on fixed scales, so strips compare across puzzles. Above the line, the
// round's effort up to the rating's ceiling (D58), in the colour of the idea
// the round leads with; below it, in grey, the round's search: the looks to
// its first step. A dashed line marks the level; a puzzle stopped at the
// ceiling ends in an open bar above it, a button to the end, where the round
// beyond can be worked out. The puzzle's fingerprint (D45); each bar is a
// button to its round.

import { h, svg } from "./dom.js";
import { STRIP, leadIdea, looks } from "./text.js";

// The rating's ceiling (D58, path.CEILING; tests/test_web.py checks that they
// agree), the UI's one copy of it. It is also the strip's fixed scale, so that
// every strip, and every bar drawn like one, compares with every other.
export const CEILING = 10;

// Search's fixed scale: the most looks a round can take, every place open (81
// cells and 81 digits in each of rows, columns and boxes) and one start. A
// round's bar grows with the square root of its looks, so that a few looks
// stay short and a well hidden round stands out.
const LOOKS_SCALE = (4 * 81 + 1) / 2;
const fall = value => Math.min(Math.sqrt(value / LOOKS_SCALE), 1);

// rounds: [{ burden, looks, ideas }] (service.rating's strip); ceiling: the rating's effort
// ceiling (null when unbounded, so not always CEILING); level: the profile's level, or the largest so
// far while `final` is false; limited: the next round costs more than the ceiling; current: the selected
// round index, rounds.length meaning the end state; onSelect(index), or null
// for a strip to look at only.
export function renderStrip(host, { rounds, ceiling, level, final, limited, current, onSelect }) {
  const top = ceiling ?? Math.max(level, ...rounds.map(r => r.burden), 1);
  const share = burden => Math.min(burden / top, 1);
  const label = STRIP.level(limited, final, level, ceiling);
  // Bars are buttons to their rounds, or, without `onSelect`, a still picture.
  const bar = ({ onclick, "aria-label": name, "data-focus": focus, roundLooks, ...attrs }) => {
    const marks = [h("i"), roundLooks ? h("b", { style: `--fall: ${fall(roundLooks)}` }) : null];
    return onSelect
      ? h("button", { ...attrs, type: "button", "aria-label": name, "data-focus": focus, onclick }, marks)
      : h("span", { ...attrs, "aria-hidden": "true" }, marks);
  };
  host.replaceChildren(h("div", { class: "strip" },
    h("div", { class: "strip-bars", role: onSelect ? null : "img", "aria-label": onSelect ? null : STRIP.rounds(rounds.length, label) },
      rounds.map((round, i) => bar({
        class: `strip-bar tone-${leadIdea(round.ideas)}`, style: `--share: ${share(round.burden)}`, roundLooks: round.looks,
        "aria-label": STRIP.round(i, round.burden, looks(round.looks)),
        "aria-current": i === current ? "step" : null,
        "data-focus": `round-${i}`, onclick: () => onSelect(i),
      })),
      limited ? bar({
        class: "strip-bar beyond", style: "--share: 1", "aria-label": STRIP.beyond,
        "aria-current": current === rounds.length ? "step" : null, "data-focus": "round-beyond", onclick: () => onSelect(rounds.length),
      }) : null),
    level ? h("div", { class: "strip-level", style: `--share: ${limited ? 1 : share(level)}`, "aria-hidden": "true" }, h("span", {}, label)) : null));
}

// The shape of a solve (SHAPE.md §4, D126, D128): one equal slot per round,
// the whole as long as its search (the square root of search over SEARCH_FULL,
// the full width at most). A hard round stands above the line, as high as its
// effort on one logarithmic scale up to the ceiling for every puzzle, in ink at
// the puzzle's level and grey below; a line joins the tops of a round that
// comes out of the one before. The digits a round places hang below (the
// square root of them over PLACED_FULL). A puzzle the engine cannot finish
// ends in a grey slot hanging its cells left, standing past the ceiling when
// it stopped there. A dotted track runs on to the full width, the longest a
// solve is drawn, so a short one reads as short (D132). No idea's colour, so it
// never tells how to solve it.
// size: "small" (159 × 34, a tile) or "large" (359 × 48, the details pane); label: the drawing in words,
// or null beside its words.
const SEARCH_FULL = 1200;
const PLACED_FULL = 12;
const SHAPE_SIZES = { small: [159, 34], large: [359, 48] };
// Without a rating (not rated yet), the drawing's empty frame holds its place.
export function solveDrawing(rating, { size = "small", label = null } = {}) {
  const [W, H] = SHAPE_SIZES[size], big = size === "large";
  if (!rating) return svg("svg", { class: `solve-drawing ${size}`, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  const rounds = rating.strip.map(r => ({ effort: r.burden, placed: r.placed, joins: r.joins }));
  const rest = rating.solved ? 0 : [...rating.puzzle].filter(d => d === "0").length - rounds.reduce((a, r) => a + r.placed, 0);
  if (!rating.solved) rounds.push({ effort: rating.limited ? CEILING + 1 : 0, placed: rest, joins: false, rest: true });
  if (!rounds.length) return svg("svg", { class: `solve-drawing ${size}`, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  const hard = i => rounds[i]?.effort > 1;
  const rawGap = i => (i === 0 ? 0 : hard(i) && hard(i - 1) ? (big ? 2 : 1.4) : big ? 1 : 0.8);
  const length = Math.max(W * Math.min(Math.sqrt(rating.search / SEARCH_FULL), 1), 16);
  const gapSum = rounds.reduce((a, _, i) => a + rawGap(i), 0);
  const gapScale = gapSum >= length * 0.75 ? (length * 0.75) / gapSum : 1;
  const gap = i => rawGap(i) * gapScale;
  const w = (length - gapSum * gapScale) / rounds.length;
  const hangH = Math.round(H * 0.28), ground = H - hangH - 1, low = big ? 3 : 2.2, top = ground - 3.5;
  const rise = effort => ground - (low + 1.5 + (top - low - 1.5) * Math.log(Math.min(effort, CEILING + 1)) / Math.log(CEILING));
  let x = 0;
  const X = rounds.map((_, i) => ((x += gap(i) + w), x - w));
  const n = v => v.toFixed(2);
  const node = svg("svg", {
    class: `solve-drawing ${size}`, viewBox: `0 0 ${W} ${H}`, role: label ? "img" : null, "aria-label": label, "aria-hidden": label ? null : "true",
  });
  node.append(svg("line", { class: "shape-ground", x1: 0, x2: n(x), y1: ground + 0.5, y2: ground + 0.5 }));
  if (x < W - 2) node.append(svg("line", { class: "shape-track", x1: n(x + 2), x2: W, y1: ground + 0.5, y2: ground + 0.5 }));
  rounds.forEach((r, i) => {
    const width = n(Math.max(w, 0.5));
    if (r.placed) {
      node.append(svg("rect", {
        class: r.rest ? "shape-rest" : "shape-placed", x: n(X[i]), y: ground + 1, width,
        height: n(Math.max(hangH * Math.min(Math.sqrt(r.placed / PLACED_FULL), 1), 1.2)),
      }));
    }
    if (r.effort > 1) {
      const crux = r.rest || (!rating.limited && r.effort === rating.level);
      node.append(svg("rect", { class: crux ? "shape-crux" : "shape-hard", x: n(X[i]), y: n(rise(r.effort)), width, height: n(ground - rise(r.effort)) }));
    }
    if (r.joins) {
      node.append(svg("line", {
        class: "shape-join", x1: n(X[i - 1] + w / 2), y1: n(rise(rounds[i - 1].effort) - 2), x2: n(X[i] + w / 2), y2: n(rise(r.effort) - 2),
      }));
    }
  });
  return node;
}

// Time hangs below the line as search does on the puzzle's strip, on a fixed
// square-root scale up to TIME_SCALE, so that the player's minutes read
// beside the puzzle's looks and across solves.
const TIME_SCALE = 5 * 60 * 1000;

// The player's path (D71): one bar per move, in order, as high as the easiest
// step was at the position the move was made in, on the strip's scale, so it
// reads beside the puzzle's strip; the time it took below the line; the
// puzzle's level dashed across it. One of the easiest steps is filled in its
// idea's colour, hatched when help showed it; any other move is an outline.
// `moves` are play.path's verdicts; `level` the puzzle's, or null.
export function pathStrip(moves, label, level = null) {
  return h("div", { class: "strip path", role: "img", "aria-label": label },
    h("div", { class: "strip-bars" }, moves.map(m => {
      const kind = m.status === "easiest" ? (m.helped ? "helped" : "easiest") : m.status === "pending" ? "pending" : "other";
      const share = m.easiest === null ? 1 : Math.min(m.easiest / CEILING, 1);
      const time = m.took ? h("b", { style: `--fall: ${Math.min(Math.sqrt(m.took / TIME_SCALE), 1)}` }) : null;
      return h("span", { class: `strip-bar ${kind} tone-${m.idea ?? "none"}`, style: `--share: ${share}`, "aria-hidden": "true" },
        h("i"), time);
    })),
    level ? h("div", { class: "strip-level", style: `--share: ${Math.min(level / CEILING, 1)}`, "aria-hidden": "true" }) : null,
    h("span", { class: "path-label", "aria-hidden": "true" }, STRIP.you));
}
