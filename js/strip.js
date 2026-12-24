// The difficulty strip (Analyse) and the spoiler-free solve drawing (Book, Compare).

import { h, svg } from "./dom.js";
import { STRIP, leadIdea, looks } from "./text.js";

// The rating's ceiling (D58, path.CEILING; tests/test_web.py checks equality).
export const CEILING = 10;

// Search's fixed scale per round on the difficulty strip.
const LOOKS_SCALE = 250;
const fall = value => Math.min(Math.sqrt(value / LOOKS_SCALE), 1);

export function renderStrip(host, { rounds, ceiling, level, final, limited, stalled = false, current, onSelect }) {
  const top = ceiling ?? Math.max(level, ...rounds.map(r => r.burden), 1);
  const share = burden => Math.min(burden / top, 1);
  const label = STRIP.level(limited, final, level, ceiling);
  const bar = ({ onclick, "aria-label": name, "data-focus": focus, roundLooks, ...attrs }) => {
    const marks = [h("i"), roundLooks ? h("b", { style: `--fall: ${fall(roundLooks)}` }) : null];
    return onSelect
      ? h("button", { ...attrs, type: "button", "aria-label": name, "data-focus": focus, onclick }, marks)
      : h("span", { ...attrs, "aria-hidden": "true" }, marks);
  };
  host.replaceChildren(h("div", { class: "strip" },
    h("div", { class: "strip-bars", role: onSelect ? null : "img", "aria-label": onSelect ? null : STRIP.rounds(rounds.length, label) },
      rounds.map((round, i) => bar({
        class: `strip-bar tone-${leadIdea(round.ideas)}${round.witness ? " witness" : ""}${round.beyond && i > 0 && !rounds[i - 1].beyond ? " beyond-start" : ""}`,
        style: `--share: ${share(round.burden)}`, roundLooks: round.looks,
        "aria-label": STRIP.round(i, round.burden, looks(round.looks)),
        "aria-current": i === current ? "step" : null,
        "data-focus": `round-${i}`, onclick: () => onSelect(i),
      })),
      limited || stalled ? bar({
        class: "strip-bar beyond", style: "--share: 1", "aria-label": STRIP.beyond,
        "aria-current": current === rounds.length ? "step" : null, "data-focus": "round-beyond", onclick: () => onSelect(rounds.length),
      }) : null),
    level ? h("div", { class: "strip-level", style: `--share: ${limited ? 1 : share(level)}`, "aria-hidden": "true" }, h("span", {}, label)) : null));
}

// The spoiler-free solve drawing (Book and Compare): total length follows
// sqrt(search / SEARCH_FULL) under M2_clean_stop; hard rounds stand above the
// line (ink at level, grey below, joined tops linked), placements hang below.
const SEARCH_FULL = 2600;
const PLACED_FULL = 12;
const SHAPE_SIZES = { small: [159, 34], large: [359, 48] };

export function solveDrawing(rating, { size = "small", label = null } = {}) {
  const [W, H] = SHAPE_SIZES[size], big = size === "large";
  if (!rating) return svg("svg", { class: `solve-drawing ${size}`, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  const rounds = rating.strip.map(r => ({ effort: r.burden, placed: r.placed, joins: r.joins, looks: r.looks ?? 1 }));
  const rest = rating.solved ? 0 : [...rating.puzzle].filter(d => d === "0").length - rounds.reduce((a, r) => a + r.placed, 0);
  const hangH = Math.round(H * 0.28), ground = H - hangH - 1, low = big ? 3 : 2.2, top = ground - 3.5;
  const n = v => v.toFixed(2);
  const node = svg("svg", {
    class: `solve-drawing ${size}`, viewBox: `0 0 ${W} ${H}`, role: label ? "img" : null, "aria-label": label, "aria-hidden": label ? null : "true",
  });
  const addOutsideZone = (fromX, bandTop) => {
    const bandW = W - fromX;
    if (bandW <= 0) return;
    const bandH = ground - bandTop;
    const step = big ? 8 : 6;
    const lines = [];
    for (let x0 = fromX - bandH; x0 < W; x0 += step) {
      const x1 = Math.max(fromX, x0), y1 = ground - (x1 - x0);
      const x2 = Math.min(W, x0 + bandH), y2 = ground - (x2 - x0);
      if (x2 > x1) lines.push(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`);
    }
    node.append(svg("rect", { class: "shape-outside-bg", x: n(fromX), y: bandTop, width: n(bandW), height: bandH }));
    node.append(svg("path", { class: "shape-outside", d: lines.join("") }));
  };
  if (!rating.solved && !rounds.length) {
    addOutsideZone(0, Math.round(ground * 0.28));
    node.append(svg("line", { class: "shape-track", x1: 0, x2: W, y1: ground + 0.5, y2: ground + 0.5 }));
    return node;
  }
  if (!rating.solved) rounds.push({ effort: rating.limited ? CEILING + 1 : 0, placed: rest, joins: false, looks: 1, rest: true });
  if (!rounds.length) return node;
  const hard = i => rounds[i]?.effort > 1;
  const rawGap = i => (i === 0 ? 0 : hard(i) && hard(i - 1) ? (big ? 2 : 1.4) : big ? 1 : 0.8);
  const length = Math.max(W * Math.min(Math.sqrt(rating.search / SEARCH_FULL), 1), 16);
  const gapSum = rounds.reduce((a, _, i) => a + rawGap(i), 0);
  const gapScale = gapSum >= length * 0.75 ? (length * 0.75) / gapSum : 1;
  const gap = i => rawGap(i) * gapScale;
  // Weight slot width gently by round difficulty/looks so hard stops do not
  // shrink to slivers beside long runs of singles.
  const weights = rounds.map((r, i) => 1 + (hard(i) ? 0.6 : 0) + Math.min(Math.sqrt(Math.max(0, r.looks) / 60), 1.4));
  const wSum = weights.reduce((a, b) => a + b, 0);
  const usable = length - gapSum * gapScale;
  const widths = weights.map(weight => usable * (weight / wSum));
  const rise = effort => ground - (low + 1.5 + (top - low - 1.5) * Math.log(Math.min(effort, CEILING + 1)) / Math.log(CEILING));
  let x = 0;
  const X = rounds.map((_, i) => ((x += gap(i) + widths[i]), x - widths[i]));
  if (!rating.solved) addOutsideZone(X.at(-1), Math.round(ground * 0.28));
  node.append(svg("line", { class: "shape-ground", x1: 0, x2: n(x), y1: ground + 0.5, y2: ground + 0.5 }));
  if (x < W - 2) node.append(svg("line", { class: "shape-track", x1: n(x + 2), x2: W, y1: ground + 0.5, y2: ground + 0.5 }));
  rounds.forEach((r, i) => {
    const width = n(Math.max(widths[i], 0.5));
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
        class: "shape-join", x1: n(X[i - 1] + widths[i - 1] / 2), y1: n(rise(rounds[i - 1].effort) - 2), x2: n(X[i] + widths[i] / 2), y2: n(rise(r.effort) - 2),
      }));
    }
  });
  return node;
}
