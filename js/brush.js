// The desk's brush mode: transparent impressions under the grid for the
// hint's houses, and the givens and the player's digits painted with the same
// bristles along a written skeleton. Each mask is made once and reused across
// colours, hints and resizes, so no bristle moves at rest.
import { svg } from "./dom.js";
import { HOUSES, colOf, houseCells, rowOf } from "./geometry.js";

const sizes = { box: [300, 300], row: [900, 100], cell: [100, 100] };
const houses = HOUSES.map(h => ({ kind: h.kind, cells: houseCells(h) }));

function impression(kind) {
  const [width, height] = sizes[kind];
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  let seed = 54787;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;

  // Small bundles of hairs share their reach and pigment. The brush fans
  // out in the middle of a pass and lifts unevenly at the far end.
  function pass(y, breadth, angle, bow, reverse = false) {
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(angle);
    if (reverse) { ctx.translate(width, 0); ctx.scale(-1, 1); }
    ctx.lineCap = "round";
    const phase = random() * 6;
    let start = 0, end = 0, wet = 1;
    for (let i = 0; i < breadth * 5; i++) {
      const u = i / (breadth * 2.5) - 1;
      if (random() < .045) {
        start = random() * 4;
        end = random() * 10;
        wet = .83 + .17 * random();
      }
      const a = 3 + start + random() * 2.5 + 3 * Math.sin(u * 4 + phase) + u * u * 5;
      const b = width - 2 - end - random() * 6 - 6 * Math.sin(u * 4 + phase) - u * u * 7;
      const drift = (random() - .5) * .8;
      ctx.lineWidth = 1.25 + .75 * random();
      ctx.globalAlpha = .072 * wet * (.66 + .48 * random()) * (Math.abs(u) > .95 ? .55 : 1);
      ctx.beginPath();
      for (let j = 0; j <= 32; j++) {
        const t = j / 32;
        const arc = Math.sin(Math.PI * t);
        const spread = .92 + .105 * arc + .035 * Math.sin(t * 7 + phase);
        ctx.lineTo(a + (b - a) * t, u * breadth / 2 * spread + bow * arc + 2 * Math.sin(5.1 * t + phase) + drift * t);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  if (kind === "box") {
    pass(64, 110, -.053, -5);
    pass(149, 116, .032, 5, true);
    pass(252, 104, -.027, 3);
  } else pass(50, 93, 0, 1, true);

  const mask = svg("mask", { id: `desk-${kind}`, "mask-type": "alpha", maskUnits: "userSpaceOnUse", x: 0, y: 0, width, height });
  mask.append(svg("image", { width, height, href: canvas.toDataURL() }));
  return mask;
}

// Each digit's strokes in the order written, around its centre, 40 units tall.
const STROKES = {
  1: ["M-9 -11 L1 -20", "M1 -20 C1.5 -6 1 8 1.5 20"],
  2: ["M-11 -10 C-10 -20 10 -22 11 -11 C12 -3 2 5 -12 19 L13 19"],
  3: ["M-11 -15 C-4 -22 11 -21 10 -11 C9 -4 3 -2 -3 -1", "M-3 -1 C9 -1 13 6 12 11 C10 21 -6 22 -12 15"],
  4: ["M6 -20 L-13 8 L14 8", "M7 -5 C7 4 7 12 7.5 20"],
  5: ["M-8 -19 L-10 -3 C-2 -8 13 -6 12 7 C11 20 -4 22 -12 15", "M-8 -19 L11 -19"],
  6: ["M9 -20 C-3 -14 -12 -4 -12 7 C-12 17 -5 20 0 20 C7 20 12 15 12 8 C12 0 6 -3 0 -3 C-6 -3 -11 1 -12 6"],
  7: ["M-12 -19 L12 -19 C4 -8 -2 5 -4 20"],
  8: ["M1 -1 C-9 -4 -10 -9 -10 -12 C-10 -18 -5 -20 0 -20 C5 -20 10 -18 10 -12 C10 -6 4 -3 0 -1 C-7 2 -12 6 -12 11 C-12 17 -6 20 0 20 C6 20 12 17 12 11 C12 5 6 1 1 -1"],
  9: ["M11 -7 C10 -1 5 2 -1 2 C-7 2 -12 -3 -12 -9 C-12 -16 -6 -20 0 -20 C7 -20 12 -15 11 -6 C10 6 3 15 -9 20"],
};
const GLYPH = 64; // the mask's side, room for the bristles beyond the skeleton
const STEM = 8.6; // the brush's full breadth

// Points along a path of M, L, Q and C commands, with the normal and the
// share of the stroke written so far.
function along(d) {
  const numbers = d.match(/-?[\d.]+/g).map(Number);
  const commands = d.match(/[MLQC]/g);
  const points = [];
  let at = [numbers[0], numbers[1]], i = 2;
  points.push(at);
  for (const command of commands.slice(1)) {
    const take = { C: 6, Q: 4 }[command] ?? 2;
    const v = numbers.slice(i, i + take);
    i += take;
    const third = (a, b) => [a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3];
    const [p1, p2, p3] = command === "C" ? [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]]]
      : command === "Q" ? [third(at, [v[0], v[1]]), third([v[2], v[3]], [v[0], v[1]]), [v[2], v[3]]]
      : [at, [v[0], v[1]], [v[0], v[1]]];
    const steps = Math.ceil(Math.hypot(p3[0] - at[0], p3[1] - at[1]) * 2) + 4;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      points.push([0, 1].map(j => w[0] * at[j] + w[1] * p1[j] + w[2] * p2[j] + w[3] * p3[j]));
    }
    at = p3;
  }
  const n = points.length - 1;
  return points.map(([x, y], k) => {
    const a = points[Math.max(0, k - 2)], b = points[Math.min(n, k + 2)];
    const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
    return { x, y, nx: -dy / m, ny: dx / m, t: k / n };
  });
}

// Hairs side by side along a stroke's points, `press(t)` wide, lifting
// unevenly at the edges, a few running dry for a moment.
function bristles(ctx, points, press, random) {
  const hairs = 34;
  for (let hair = 0; hair < hairs; hair++) {
    const o = (hair + random()) / hairs * 2 - 1;
    const edge = Math.abs(o);
    const lift = edge > .6 ? 1 - random() * .16 * edge : 1;
    const start = edge > .75 ? random() * .05 : 0;
    ctx.lineWidth = .5 + .45 * random();
    ctx.globalAlpha = (edge > .85 ? .35 : .55) + .25 * random();
    ctx.beginPath();
    let down = false;
    for (const q of points) {
      if (q.t < start || q.t > lift || random() < .012 * (1 + 3 * edge) * (.5 + q.t)) { down = false; continue; }
      const w = press(q.t) / 2 * o;
      if (down) ctx.lineTo(q.x + q.nx * w, q.y + q.ny * w);
      else { ctx.moveTo(q.x + q.nx * w, q.y + q.ny * w); down = true; }
    }
    ctx.stroke();
  }
}

const ramp = (a, b, t) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const seeded = seed => () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;

// A canvas `width` by `height` units at `scale`, its strokes painted by
// `paint(ctx, random)`, as an alpha mask placed at (x, y).
function mask(id, x, y, width, height, scale, seed, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  ctx.lineCap = ctx.lineJoin = "round";
  paint(ctx, seeded(seed));
  const m = svg("mask", { id, "mask-type": "alpha", maskUnits: "userSpaceOnUse", x, y, width, height });
  m.append(svg("image", { x, y, width, height, href: canvas.toDataURL() }));
  return m;
}

// A digit pressed down at each stroke's start and lifting toward its end.
function numeral(digit) {
  const press = t => STEM * (.62 + .38 * ramp(0, .1, t)) * (1 - .38 * ramp(.6, 1, t)) * (1 + .06 * Math.sin(t * 9));
  const half = GLYPH / 2;
  return mask(`desk-digit-${digit}`, -half, -half, GLYPH, GLYPH, 4, 1000 + digit * 7919, (ctx, random) => {
    for (const stroke of STROKES[digit]) bristles(ctx, along(stroke), press, random);
  });
}

// A contradiction's frame: four quick strokes, top, left, right and bottom,
// each a little past the corners and bowed a little, as a hand rules a box.
const FRAME = 8; // the brush's breadth for a frame
function frame(width, height) {
  const press = t => FRAME * (.7 + .3 * ramp(0, .06, t)) * (1 - .3 * ramp(.75, 1, t));
  const pad = 14;
  return mask(`desk-frame-${width}x${height}`, -pad, -pad, width + 2 * pad, height + 2 * pad, 3, width * 31 + height, (ctx, random) => {
    const wobble = () => (random() - .5) * 6;
    const sides = [
      `M${-5} ${wobble()} C${width / 3} ${wobble()} ${width * 2 / 3} ${wobble()} ${width + 6} ${wobble()}`,
      `M${wobble()} ${-4} C${wobble()} ${height / 3} ${wobble()} ${height * 2 / 3} ${wobble()} ${height + 5}`,
      `M${width + wobble()} ${-5} C${width + wobble()} ${height / 3} ${width + wobble()} ${height * 2 / 3} ${width + wobble()} ${height + 4}`,
      `M${-4} ${height + wobble()} C${width / 3} ${height + wobble()} ${width * 2 / 3} ${height + wobble()} ${width + 5} ${height + wobble()}`,
    ];
    for (const side of sides) bristles(ctx, along(side), press, random);
  });
}

// A link's arrow: its curve in one stroke, then the head drawn barb, tip,
// barb. Each mask covers the arrow's own bounds.
const SHAFT = 4.4;
function arrow(id, d) {
  const n = d.match(/-?[\d.]+/g).map(Number);
  const [x0, y0, cx, cy, x1, y1] = n;
  const length = Math.hypot(x1 - cx, y1 - cy) || 1;
  const ux = (x1 - cx) / length, uy = (y1 - cy) / length;
  const barb = (turn, size = 12) => [x1 - size * (ux * Math.cos(turn) - uy * Math.sin(turn)), y1 - size * (uy * Math.cos(turn) + ux * Math.sin(turn))];
  const [a, b] = [barb(.5), barb(-.5)];
  const pad = 16;
  const xs = [x0, cx, x1], ys = [y0, cy, y1];
  const left = Math.floor(Math.min(...xs) - pad), top = Math.floor(Math.min(...ys) - pad);
  const width = Math.ceil(Math.max(...xs) + pad) - left, height = Math.ceil(Math.max(...ys) + pad) - top;
  const shaft = t => SHAFT * (.75 + .25 * ramp(0, .08, t)) * (1 - .35 * ramp(.8, 1, t));
  const head = t => SHAFT * (.65 + .35 * Math.sin(Math.PI * t));
  return mask(id, left, top, width, height, 3, Math.round(x0 * 7 + y1 * 13), (ctx, random) => {
    bristles(ctx, along(d), shaft, random);
    bristles(ctx, along(`M${a[0]} ${a[1]} L${x1} ${y1} L${b[0]} ${b[1]}`), head, random);
  });
}

// Paint each complete house in one impression. Partial regions keep their
// cell boundaries, including any gaps in a case's evidence.
export function brushLayer() {
  const defs = svg("defs");
  // The stamp's watercolour (seals.js): pigment density varying over the board.
  const wash = svg("filter", { id: "desk-wash-filter", filterUnits: "userSpaceOnUse", x: -50, y: -50, width: 1000, height: 1000, "color-interpolation-filters": "sRGB" });
  const density = svg("feComponentTransfer");
  density.append(svg("feFuncA", { type: "table", tableValues: ".5 .66 .88 1 1" }));
  wash.append(svg("feTurbulence", { type: "fractalNoise", baseFrequency: ".03 .045", numOctaves: 3, seed: 18 }), density);
  const washMask = svg("mask", { id: "desk-wash", "mask-type": "alpha", maskUnits: "userSpaceOnUse", x: -50, y: -50, width: 1000, height: 1000 });
  washMask.append(svg("rect", { x: -50, y: -50, width: 1000, height: 1000, filter: "url(#desk-wash-filter)" }));
  // Where arrows cross, a painted digit keeps a rim of paper, as the printed ones do.
  const halo = svg("filter", { id: "desk-halo", x: "-30%", y: "-30%", width: "160%", height: "160%" });
  const merge = svg("feMerge");
  merge.append(svg("feMergeNode", { in: "rim" }), svg("feMergeNode", { in: "SourceGraphic" }));
  halo.append(svg("feMorphology", { in: "SourceAlpha", operator: "dilate", radius: 3.5, result: "spread" }),
    svg("feFlood", { style: "flood-color: var(--paper)", result: "paper" }),
    svg("feComposite", { in: "paper", in2: "spread", operator: "in", result: "rim" }), merge);
  defs.append(wash, washMask, halo);
  const paint = svg("g", { "pointer-events": "none", "aria-hidden": true });
  const layer = svg("g", { class: "hint-paint" });
  layer.append(defs, paint);
  const over = svg("g", { class: "digit-paint", "pointer-events": "none", "aria-hidden": true });
  function put(cell, kind, role) {
    const shape = kind === "column" ? "row" : kind;
    if (!defs.querySelector(`#desk-${shape}`)) defs.append(impression(shape));
    const [width, height] = sizes[shape];
    const turn = kind === "column" ? " translate(100 0) rotate(90)" : "";
    paint.append(svg("rect", {
      class: role, mask: `url(#desk-${shape})`,
      width, height,
      transform: `translate(${colOf(cell) * 100} ${rowOf(cell) * 100})${turn}`,
    }));
  }
  function paintHouses(view) {
    paint.replaceChildren();
    if (!view.idea) return;
    for (const role of ["cover", "base", "house", "force", "assume", "fail"]) {
      const left = new Set();
      for (const [cell, roles] of view.shade) if (roles.includes(role)) left.add(cell);
      for (const { kind, cells } of houses) {
        if (left.size < 9) break;
        if (!cells.every(cell => left.has(cell))) continue;
        put(cells[0], kind, role);
        for (const cell of cells) left.delete(cell);
      }
      for (const cell of left) put(cell, "cell", role);
    }
  }
  // Over each digit the board printed, its painted twin in the same ink;
  // over a contradiction's ruled frame a painted one; beside each link's ruled
  // arrow and the last forced digit's disc, still under the digits, a painted
  // one. Masks no longer shown go.
  const kept = new Set();
  function use(id, make) {
    kept.add(id);
    if (!defs.querySelector(`#${id}`)) defs.append(make());
    return `url(#${id})`;
  }
  function overBoard(board) {
    over.replaceChildren();
    kept.clear();
    board.querySelectorAll(".links path.stroke").forEach((path, i) => {
      const d = path.getAttribute("d");
      const id = `desk-arrow-${[...d].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7)}`;
      path.before(svg("rect", { class: "arrow-paint", mask: use(id, () => arrow(id, d)), x: -50, y: -50, width: 1000, height: 1000, fill: getComputedStyle(path).stroke }));
    });
    for (const disc of board.querySelectorAll(".contents .latest-disc")) {
      const ink = getComputedStyle(disc).stroke;
      const at = { cx: disc.getAttribute("cx"), cy: disc.getAttribute("cy"), r: disc.getAttribute("r") };
      const g = svg("g", { class: "disc-wash", mask: "url(#desk-wash)" });
      g.append(svg("circle", { ...at, fill: ink, "fill-opacity": .24 }),
        svg("circle", { ...at, r: at.r - 1.5, fill: "none", stroke: ink, "stroke-width": 3, "stroke-opacity": .55 }));
      disc.before(g);
    }
    for (const rect of board.querySelectorAll(".contradiction rect")) {
      const [x, y, width, height] = ["x", "y", "width", "height"].map(name => Math.round(Number(rect.getAttribute(name))));
      const g = svg("g", { transform: `translate(${x} ${y})` });
      g.append(svg("rect", { class: "fail", mask: use(`desk-frame-${width}x${height}`, () => frame(width, height)), x: -14, y: -14, width: width + 28, height: height + 28 }));
      over.append(g);
    }
    for (const text of board.querySelectorAll(".contents .digit")) {
      const digit = Number(text.textContent);
      const half = GLYPH / 2;
      const style = getComputedStyle(text);
      const scale = 1.08 * parseFloat(style.fontSize) / 55;
      const g = svg("g", { transform: `translate(${text.getAttribute("x")} ${Number(text.getAttribute("y")) + scale}) scale(${scale})`, opacity: style.opacity });
      g.append(svg("rect", { fill: style.fill, mask: use(`desk-digit-${digit}`, () => numeral(digit)), x: -half, y: -half, width: GLYPH, height: GLYPH }));
      if (text.dataset.at) g.firstChild.dataset.at = text.dataset.at;
      over.append(g);
    }
    for (const m of defs.querySelectorAll("mask[id^=desk-arrow], mask[id^=desk-frame]")) if (!kept.has(m.id)) m.remove();
  }
  return {
    layer,
    over,
    render(view, board) {
      paintHouses(view);
      overBoard(board);
    },
  };
}
