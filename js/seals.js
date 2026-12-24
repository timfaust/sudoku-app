// The desk's watercolour seals. A wash changes pigment density inside
// the silhouette only. Keep the edges and numerals sharp at tablet size.
import { svg } from "./dom.js";

const INKS = ["#687f3b", "#498651", "#168477", "#287997", "#2e66a0", "#405596", "#67469a", "#8e407f", "#733664", "#49275f"];
const GOLD = "#c68e35";
const PAPER = "var(--paper)";
const path = (d, fill) => svg("path", { d, fill });
const disc = (r, fill, cy = 0) => svg("circle", { r, cy, fill });
const ring = (r, stroke, width) => svg("circle", { r, fill: "none", stroke, "stroke-width": width });

function repeat(group, count, shape, offset = 0) {
  for (let i = 0; i < count; i++) {
    const copy = shape.cloneNode(true);
    copy.setAttribute("transform", `rotate(${offset + i * 360 / count})`);
    group.append(copy);
  }
}

// A group whose pigment density varies over the box like a wash, appended
// to `root` with its mask: the printed wash (art/paper/) at five times its size.
function washed(root, name, x, y, width, height) {
  const mask = svg("mask", { id: `${name}-mask`, "mask-type": "alpha", maskUnits: "userSpaceOnUse", x, y, width, height });
  mask.append(svg("image", { x, y, width: 800, height: 240, href: "css/ink-wash.webp" }));
  const pigment = svg("g", { mask: `url(#${name}-mask)` });
  root.append(mask, pigment);
  return pigment;
}

function impression(name, ink, radius, angle, draw) {
  const root = svg("svg", {
    viewBox: `${-radius} ${-radius} ${2 * radius} ${2 * radius}`,
    "aria-hidden": true,
  });
  const face = svg("g", { fill: ink, transform: `rotate(${angle})` });
  draw(face);
  washed(root, name, -radius, -radius, 2 * radius, 2 * radius).append(face);
  return root;
}

// A brush circle opens into two leaves, then one petal per level.
function petals(face, level) {
  if (level === 1) {
    face.append(path("M28 -46 C-5 -64 -53 -42 -55 -2 C-58 34 -28 60 8 56 C46 52 66 8 49 -24 Q43 -35 29 -41 Q45 -23 44 -1 C45 25 26 44 0 45 C-27 46 -46 23 -46 -2 Q-43 -50 28 -46Z M44 -35 Q57 -17 56 1 Q62 -18 44 -35"));
    return;
  }
  if (level === 2) {
    face.append(ring(50, INKS[1], 6));
    repeat(face, 2, path("M-54 -10 Q-39 -55 25 -63 C-8 -86 -52 -57 -54 -10Z"), -19);
    return;
  }

  if (level >= 5) {
    const bud = level < 7 ? disc(level === 5 ? 5 : 7, GOLD, -65)
      : level === 7 ? path("M0 -77L9 -63 0 -54 -9 -63Z", GOLD)
      : path(`M-13 -59 L0 -${level * 6 + 36} L13 -59 0 -52Z`, GOLD);
    repeat(face, level, bud, 180 / level);
  }
  const h = 70 + 3 * level;
  const w = Math.min(23, 151 / level);
  repeat(face, level, path(level === 3 ? "M-22 -48 Q-12 -75 23 -78 Q16 -49 -8 -48Z"
    : `M-${w} -51 Q-${w + 4} -${h - 10} 0 -${h} Q${w + 4} -${h - 10} ${w} -51 L0 -47Z`));
  if (level === 8) repeat(face, level, disc(5, PAPER, -67));
  if (level >= 9) repeat(face, level, path("M0 -83L6 -69 0 -61 -6 -69Z", GOLD));
  face.append(disc(55), level === 10 ? ring(49, GOLD, 5) : disc(47, PAPER));
}

export function levelSeal(level) {
  const i = level - 1;
  const angle = [-3, 2, -2, 3, -3, 1, -2, 2, -3, 1][i];
  const radius = Math.max(75, 74 + 3 * level);
  return impression(`level-wash-${level}`, INKS[i], radius, angle, face => {
    petals(face, level);
    // Optical corrections for the serif figures, especially the wider 10.
    const ten = level === 10;
    face.append(svg("text", {
      x: [0, 0, -1, -2.5, 0, 0, 0, 0, 1, -2.5][i], y: ten ? 22 : level === 7 ? 31 : 29,
      "text-anchor": "middle", "font-family": "'Shippori Mincho', Georgia, serif",
      "font-weight": 800, "font-size": ten ? 68 : 88, "letter-spacing": ten ? -3 : 0,
      fill: ten ? "#ffdf95" : INKS[i],
    }, String(level)));
  });
}

// The four ideas. One seed, matching rows of grains, paths that meet,
// and a path barred at the end. Use silhouette as well as pigment.
export function ideaSeal(idea, id) {
  return impression(`idea-wash-${id}`, "currentColor", 56, -4, face => {
    face.append(ring(47, "currentColor", 4));
    if (idea === "single") {
      repeat(face, 5, path("M0 -10Q-25 -26 -4 -39L0 -32 4 -39Q25 -26 0 -10Z"));
      face.append(disc(7));
    } else if (idea === "count") {
      repeat(face, 4, path("M4 -4V-34Q29 -38 33 -19L34 -4Z"));
      repeat(face, 4, path("M10 -10Q8 -26 26 -26Q27 -10 10 -10Z", PAPER));
    } else if (idea === "cases") {
      face.append(path("M-3 40V18Q-35 11 -39 -16Q-12 -15 0 10Q12 -15 39 -16Q35 11 3 18V40Z"));
      face.append(path("M0 -40Q-20 -19 0 1Q20 -19 0 -40Z"));
    } else {
      repeat(face, 4, path("M0 -9Q-25 -22 0 -41Q25 -22 0 -9Z"), 45);
      face.append(path("M-5 -32H5V-5H32V5H5V32H-5V5H-32V-5H-5Z", PAPER));
      face.append(path("M-19 -12L-12 -19 19 12 12 19Z M-19 12L-12 19 19 -12 12 -19Z"));
    }
  });
}

// The numeral sits over the heart of a notched cherry blossom.
export function digitSeal(digit) {
  const root = svg("svg", { class: "digit-seal", viewBox: "-120 -120 240 240", "aria-hidden": true });
  const petals = washed(root, `digit-wash-${digit}`, -120, -120, 240, 240);
  repeat(petals, 5, path("M0 -15 C-20 -25 -55 -70 -35 -95 Q-25 -110 -10 -110 L0 -90 L10 -110 Q30 -110 40 -90 C55 -60 20 -25 0 -15Z"), -12);
  return root;
}

export function completionSeal(name = "completion-wash") {
  return impression(name, "var(--blossom)", 101, -5, face => {
    repeat(face, 5, path("M-19 -61 Q-18 -81 0 -91 Q18 -81 19 -61Z", GOLD), 36);
    repeat(face, 5, path("M-32 -42 Q-46 -79 -12 -94 L0 -80 12 -94 Q46 -79 32 -42Z"));
    face.append(disc(61), ring(52, PAPER, 5), path("M-33 -3 Q-19 0 -11 10 Q10 -16 33 -23 Q8 0 -9 31 Q-21 12 -33 -3Z", PAPER));
  });
}

// The title plate the crest and name are printed on, `width` by `height` px:
// a pasted slip with a double rule in the level's ink, notched at the corners,
// a dot in each notch, gold from level 5 as on the crests. Unrated, the rule
// is warm grey.
export function titlePlate(width, height, level = null) {
  const ink = level ? INKS[level - 1] : "#7c7464";
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, width, height, "aria-hidden": true });
  const shadow = svg("filter", { id: "plate-shadow", x: "-5%", y: "-20%", width: "110%", height: "150%" });
  shadow.append(svg("feDropShadow", { dx: 0, dy: 1.2, stdDeviation: 1.1, "flood-color": "#6b4a1e", "flood-opacity": .28 }));
  root.append(shadow, svg("rect", { width, height, rx: 1.5, style: "fill: var(--paper)", filter: "url(#plate-shadow)" }));
  const rule = (inset, r, stroke) => notched(width, height, ink, inset, r, stroke);
  washed(root, "plate-wash", 0, 0, width, height).append(rule(4, 10, 1.8), rule(8.5, 6, .8));
  const dot = level >= 5 ? GOLD : ink;
  for (const [x, y] of [[6.2, 6.2], [width - 6.2, 6.2], [6.2, height - 6.2], [width - 6.2, height - 6.2]]) {
    root.append(svg("circle", { cx: x, cy: y, r: 2.1, fill: dot }));
  }
  return root;
}

function notched(width, height, ink, inset, r, stroke) {
  const [x0, y0, x1, y1] = [inset, inset, width - inset, height - inset];
  return svg("path", {
    fill: "none", stroke: ink, "stroke-width": stroke,
    d: `M${x0 + r} ${y0}H${x1 - r}A${r} ${r} 0 0 0 ${x1} ${y0 + r}V${y1 - r}A${r} ${r} 0 0 0 ${x1 - r} ${y1}` +
      `H${x0 + r}A${r} ${r} 0 0 0 ${x0} ${y1 - r}V${y0 + r}A${r} ${r} 0 0 0 ${x0 + r} ${y0}Z`,
  });
}

// Crisp rules over a pigment wash. Measure after the label has wrapped.
export function stamp(width, height, solid) {
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, "aria-hidden": true });
  const ink = "var(--tone)";
  const line = solid ? PAPER : ink;
  const face = { x: 1, y: 1, width: width - 2, height: height - 2, rx: 3 };
  root.append(svg("rect", { ...face, fill: PAPER }));
  if (solid) washed(root, "stamp-wash", 0, 0, width, height).append(svg("rect", { ...face, fill: ink }));
  root.append(svg("rect", { ...face, fill: "none", stroke: ink, "stroke-width": 2 }),
    notched(width, height, line, 4.5, 6, 1.1));
  for (const cx of [4.7, width - 4.7]) for (const cy of [4.7, height - 4.7]) {
    root.append(svg("circle", { cx, cy, r: 1.2, fill: line }));
  }
  return root;
}

// A square nine-part impression for the whole round.
export function roundSeal() {
  return impression("all-wash", "currentColor", 56, -4, face => {
    face.append(svg("rect", { x: -46, y: -46, width: 92, height: 92, rx: 14, fill: "none", stroke: "currentColor", "stroke-width": 5 }));
    repeat(face, 4, path("M-35 -35H-23Q-13 -34 -13 -14Q-34 -12 -35 -24Z"));
    repeat(face, 4, path("M0 -39Q16 -28 0 -12Q-16 -28 0 -39Z"));
    face.append(disc(8));
  });
}
