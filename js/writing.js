// Feedback belongs to the hand that writes, independent of the engine's verdict.
import { writingSound } from "./settings.js";
import { colOf, key, rowOf } from "./geometry.js";
import { slot } from "./board.js";
import { svg } from "./dom.js";

// A short sweep of filtered noise. A little more pressure at contact, then
// the quieter drag of the brush lifting from the paper.
function brushSound(context) {
  const buffer = context.createBuffer(1, Math.round(.145 * context.sampleRate), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let low = 0, high = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length;
    const noise = Math.random() * 2 - 1;
    high += (.35 - .2 * t) * (noise - high);
    low += .07 * (noise - low);
    const pressure = Math.min(1, t * 38) * (1 - t) ** 2 * (.18 + .16 * Math.exp(-25 * t));
    samples[i] = (high - low) * pressure;
  }
  return buffer;
}

// A completed house's wave in one cell: its colour and its digit's size
// rise sharply together and peak together in a 0.3 s pulse, short beside the
// 40 ms between cells, so the wave has a front. The colour leaves a pale
// residue that stays 1 s and fades over 0.5 s into whatever the cell shows.
const PULSE = 300, STAY = 1000, FADE = 500;
const RISE = "cubic-bezier(.4,.4,.5,1)", FALL = "cubic-bezier(.35,0,.55,1)";
const pulse = (property, rest, peak) => [
  { [property]: rest, easing: RISE },
  { [property]: peak, offset: .25, easing: FALL },
  { [property]: rest },
];
const at = ms => ms / (PULSE + STAY + FADE);
const stain = (rest, peak, pale) => [
  { fill: rest, easing: RISE },
  { fill: peak, offset: at(.25 * PULSE), easing: FALL },
  { fill: pale, offset: at(PULSE) },
  { fill: pale, offset: at(PULSE + STAY), easing: "ease-in-out" },
];

// The last digit falls into the finished page like a drop into still water.
// One ring runs out over all 81 cells, 60 ms from cell to cell. It lifts each
// digit and carries it a little outwards, and the digit sinks back past its
// place before it rests. The page stays pale until the ring has crossed it and
// clears everywhere at once. RIPPLE is how long the ring needs for a full
// page; what follows the finish waits for it (desk.js settle).
const PACE = 60, SWELL = 620, CLEAR = 700;
export const RIPPLE = 700;
const swell = (x, y) => {
  const pose = (size, reach) => ({ scale: size, translate: `${x * reach}px ${y * reach}px` });
  return [
    { ...pose(1, 0), easing: RISE },
    { ...pose(1.55, 11), offset: .2, easing: "ease-in-out" },
    { ...pose(.88, -5), offset: .52, easing: "ease-in-out" },
    { ...pose(1.06, 1), offset: .78, easing: "ease-in-out" },
    pose(1, 0),
  ];
};
const flood = (rest, peak, pale, delay) => {
  const duration = RIPPLE + SWELL + CLEAR - delay;
  return [[
    { fill: rest, easing: RISE },
    { fill: peak, offset: .2 * SWELL / duration, easing: FALL },
    { fill: pale, offset: SWELL / duration },
    { fill: pale, offset: 1 - CLEAR / duration, easing: "ease-in-out" },
  ], { delay, duration }];
};

export function writingFeedback() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const wet = new Map();
  const strikes = new Map();
  const washes = new Set();
  const pops = new Map();
  const lifts = new Set();
  let drop = null; // the last digit, while its ripple may still run
  let context, sound;

  function playSound(milestones) {
    if (!writingSound() || !globalThis.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state === "suspended") context.resume().catch(() => {});
      sound ??= brushSound(context);
      const stroke = context.createBufferSource();
      stroke.buffer = sound;
      stroke.playbackRate.value = .95 + Math.random() * .1;
      stroke.connect(context.destination);
      stroke.start();
      // One soft chord for the whole gesture, even at the last square.
      const start = context.currentTime + .065;
      for (const frequency of [392, 587.33, 783.99].slice(0, milestones)) {
        const note = context.createOscillator();
        const level = context.createGain();
        note.frequency.value = frequency;
        level.gain.setValueAtTime(0, start);
        level.gain.linearRampToValueAtTime(.026 / Math.sqrt(milestones), start + .018);
        level.gain.exponentialRampToValueAtTime(.0001, start + .55);
        note.connect(level).connect(context.destination);
        note.start(start);
        note.stop(start + .56);
      }
    } catch { /* Audio may be unavailable. The edit is already on the page. */ }
  }

  // The digit standing in a cell, given or written: its optional brush twin
  // where the desk paints digits, else the printed numeral.
  function printed(board, cell) {
    return board.querySelector(`.digit-paint [data-at="${cell}"]`) ??
      board.querySelector(`.contents .digit[data-at="${cell}"]`);
  }

  function track(animation) {
    washes.add(animation);
    animation.onfinish = animation.oncancel = () => washes.delete(animation);
  }

  // A finished row, column or box answers the stroke: a wash of blossom pink
  // sweeps out from the new digit along it, the new digit's cell first, and
  // each digit springs up as the wash reaches it. A cell shared by two
  // finished houses answers once, when the nearest stroke reaches it.
  function sweep(board, houses, facts) {
    const distances = new Map();
    for (const house of houses) {
      for (const { cell } of facts) {
        if (!house.includes(cell)) continue;
        for (const other of house) {
          const distance = Math.hypot(rowOf(other) - rowOf(cell), colOf(other) - colOf(cell));
          distances.set(other, Math.min(distance, distances.get(other) ?? Infinity));
        }
      }
    }
    const wash = washer(board);
    for (const [cell, distance] of distances) {
      const delay = 40 * distance;
      wash(cell, (...colours) => [stain(...colours), { delay, duration: PULSE + STAY + FADE }]);
      spring(board, cell, pulse("scale", 1, 1.3), { delay, duration: PULSE });
    }
  }

  function ripple(board, from) {
    const wash = washer(board);
    for (let cell = 0; cell < 81; cell++) {
      const x = colOf(cell) - colOf(from), y = rowOf(cell) - rowOf(from);
      const distance = Math.hypot(x, y);
      const delay = PACE * distance;
      wash(cell, (...colours) => flood(...colours, delay));
      spring(board, cell, swell(x / (distance || 1), y / (distance || 1)), { delay, duration: SWELL });
    }
  }

  // Colours a cell by keyframes and timing made from its own colour now, not
  // an earlier residue, and the completion's two pinks.
  function washer(board) {
    const cells = board.querySelector(".cells").children;
    const style = getComputedStyle(board);
    const pinks = ["--completion-wash", "--completion-residue"].map(name => style.getPropertyValue(name));
    return (cell, colouring) => {
      cells[cell].getAnimations().filter(a => washes.has(a)).forEach(a => a.cancel());
      track(cells[cell].animate(...colouring(getComputedStyle(cells[cell]).fill, ...pinks)));
    };
  }

  function spring(board, cell, frames, timing) {
    const digit = printed(board, cell);
    if (!digit) return;
    pops.get(cell)?.cancel();
    const animation = digit.animate(frames, timing);
    pops.set(cell, animation);
    animation.onfinish = () => pops.delete(cell);
  }

  function clearWashes() {
    for (const animation of [...washes]) animation.cancel();
    for (const pop of pops.values()) pop.cancel();
    pops.clear();
  }

  function line(board, fact, ink) {
    const path = board.querySelector(`[data-strike="${key(fact)}"]`);
    return path?.classList.contains("ink") === ink ? path : null;
  }

  function stopStrike(fact) {
    const { animation, trace } = strikes.get(fact);
    animation.cancel();
    trace?.remove();
    strikes.delete(fact);
  }

  function strike(board, fact, ink, candidates) {
    // In Candidates the number disappears. Leave a fleeting stroke in
    // its slot, independent of when the replacement position arrives.
    let trace;
    if (candidates) {
      const { x, y } = slot(fact.cell, fact.digit);
      trace = svg("path", {
        d: `M${x + 11} ${y + 11} l-22 -22`, pathLength: 1, fill: "none",
        stroke: "var(--accent)", "stroke-linecap": "round", "pointer-events": "none",
      });
      board.append(trace);
    }
    const path = trace ?? line(board, fact, ink);
    if (!path) return;
    const animation = path.animate([
      { strokeDasharray: "1 1", strokeDashoffset: "-0.8", strokeWidth: 3.6 },
      { strokeDasharray: "1 1", strokeDashoffset: "0", strokeWidth: 3.6, offset: .48 },
      { strokeDasharray: "1 1", strokeDashoffset: "0", strokeWidth: 1.8, opacity: trace ? 0 : 1 },
    ], { duration: trace ? 300 : 200, easing: "ease-out" });
    strikes.set(fact, { animation, trace, ink });
    animation.onfinish = () => {
      trace?.remove();
      strikes.delete(fact);
    };
  }

  return {
    strike(board, crosses, removals, candidates) {
      if (reduced.matches) return;
      for (const fact of crosses) strike(board, fact, false, false);
      for (const fact of removals) strike(board, fact, true, candidates);
    },
    place(board, facts, progress, tiles) {
      if (!facts.length) return;
      const houses = progress.houses.filter(house => facts.some(f => house.includes(f.cell)));
      const digits = new Set(facts.filter(f => progress.digits.has(f.digit)).map(f => f.digit));
      playSound(houses.length + digits.size);
      if (reduced.matches) return;
      if (progress.digits.size === 9) {
        drop = facts.at(-1);
        ripple(board, drop.cell);
      } else if (houses.length) sweep(board, houses, facts);
      // The tile's blossom opens as it fades in.
      for (const digit of digits) {
        const seal = tiles[digit - 1].querySelector(".digit-seal");
        track(seal.animate([{ opacity: 0, transform: "scale(.55) rotate(-36deg)" }, {}], { duration: 560, easing: "cubic-bezier(.2,.7,.2,1)" }));
      }
      for (const fact of facts) {
        const digit = printed(board, fact.cell);
        if (!digit) continue;
        const animation = digit.animate([
          { fill: "#143c60", filter: "drop-shadow(0 0 1.6px #234e7390)" },
          { fill: "var(--accent)", filter: "none" },
        ], { duration: 280, easing: "ease-out" });
        wet.set(fact, animation);
        animation.onfinish = () => wet.delete(fact);
      }
    },
    // Ink taken off the page, erased or lifted or written over, fades where it
    // stood as a soft eraser lifts it. Call before the page is redrawn; the
    // returned function lets the copies fade once it has been.
    lift(board, before, after) {
      if (reduced.matches) return () => {};
      const kept = f => after.some(o => o.value && o.cell === f.cell && o.digit === f.digit);
      const copies = before.filter(f => f.value && !kept(f)).map(f => printed(board, f.cell)?.cloneNode(true)).filter(Boolean);
      return () => {
        for (const copy of copies) {
          copy.removeAttribute("data-at");
          copy.classList.replace("solved", "lifted");
          copy.setAttribute("aria-hidden", "true");
          board.append(copy);
          const fade = copy.animate([{ opacity: .9 }, { opacity: 0, filter: "blur(1.2px)", translate: "0 -3px" }],
            { duration: 240, easing: "ease-out" });
          lifts.add(fade);
          fade.onfinish = fade.oncancel = () => {
            lifts.delete(fade);
            copy.remove();
          };
        }
      };
    },
    // The red pencil circles the wrong entries one after another.
    circle(board) {
      if (reduced.matches) return;
      board.querySelectorAll(".ring").forEach((path, i) => path.animate(
        [{ strokeDasharray: "1 1", strokeDashoffset: 1 }, { strokeDasharray: "1 1", strokeDashoffset: 0 }],
        { duration: 320, delay: 120 * i, easing: "cubic-bezier(.45,.05,.3,1)", fill: "backwards" }));
    },
    render(board, facts, inspecting, candidates) {
      const undone = drop && !facts.includes(drop);
      if (undone) drop = null;
      if (undone || inspecting || reduced.matches) clearWashes();
      // The board rebuilds SVG text even on a selection or engine reply.
      // Transfer the running effect without restarting its clock.
      for (const [fact, { animation, trace, ink }] of strikes) {
        if (reduced.matches || inspecting || candidates !== Boolean(trace)) stopStrike(fact);
        else if (trace) {
          if (!facts.includes(fact) || facts.some(f => f.value && f.cell === fact.cell)) stopStrike(fact);
        } else {
          const path = line(board, fact, ink);
          if (path) animation.effect.target = path;
          else stopStrike(fact);
        }
      }
      for (const [cell, pop] of pops) {
        const digit = printed(board, cell);
        if (digit) pop.effect.target = digit;
        else {
          pop.cancel();
          pops.delete(cell);
        }
      }
      for (const [fact, animation] of wet) {
        const digit = facts.includes(fact) && printed(board, fact.cell);
        if (digit && !reduced.matches) animation.effect.target = digit;
        else {
          animation.cancel();
          wet.delete(fact);
        }
      }
    },
    destroy() {
      clearWashes();
      for (const fade of [...lifts]) fade.cancel();
      for (const fact of strikes.keys()) stopStrike(fact);
      for (const animation of wet.values()) animation.cancel();
      context?.close().catch(() => {});
    },
  };
}
