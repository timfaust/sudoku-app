// The puzzle book's paper in motion. Transforms and opacity carry every
// movement, one property to an animation where another is needed, so that the
// graphics chip moves painted paper and nothing is painted again on the way.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const glide = "cubic-bezier(.36,.02,.22,1)";
const settle = "cubic-bezier(.2,.72,.24,1)";

// The mode bar can reopen a different puzzle. Leave the bookmark alone.
function matchingPreview(page, puzzle) {
  if (page?.querySelector("a.book-action")?.hash.endsWith(`/${puzzle}`))
    return page.querySelector(".face.large");
}

// Keep the book beside the new view in the DOM. Nesting it inside Analyse
// lets the scroll's button styles reflow the printed index during the lift.
export function takeSheet(still, { mode, puzzle }, previous) {
  if (reduced.matches) return;
  if (still.querySelector(".calendar"))
    return mode === "desk" ? (_, done) => tearOff(still, done) : undefined;
  if (still.querySelector(".folio .contents")) {
    if (mode === "puzzles") return (host, done) => bookTrip(host, still, previous, true, done);
    if (previous === puzzle && mode !== still.dataset.mode && ["desk", "analyse"].includes(mode))
      return (host, done) => changeTools(still, host, done);
    return;
  }
  if (mode !== "desk" && mode !== "analyse") return;
  const page = still.querySelector(".facing-page:not(.turn-leaf)");
  if (!page) return;
  still.querySelectorAll(".turn-leaf").forEach(leaf => leaf.remove());
  // Give the tap an immediate answer, even while the engine starts.
  const preview = matchingPreview(page, puzzle);
  const lift = preview ? [
    { transform: ["none", "translateY(-5px) scale(1.025)"] },
    { boxShadow: ["0 0 0 #58310d00", "-2px 6px 12px #58310d30"] },
  ].map(frames => preview.animate(frames, { duration: 220, easing: settle, fill: "forwards" })) : [];
  return (host, done) => {
    for (const animation of lift) {
      animation.commitStyles();
      animation.cancel();
    }
    return bookTrip(still, host, puzzle, false, done);
  };
}

// The gesture that ends last is the trip's clock, so even a short, finished one
// waits its turn when the player reverses course partway. An endDelay or an
// extra clock would keep Chrome painting every frame on the page's own thread.
// will-change keeps what was painted at one scale, instead of again at each.
function animateSheet(done, draw) {
  const animations = [];
  const moving = new Set();
  function move(node, frames, start, length, easing = "ease-out", pseudoElement) {
    if (pseudoElement && !("pseudoElement" in KeyframeEffect.prototype)) return;
    if (!pseudoElement) {
      node.style.willChange = "transform, opacity";
      moving.add(node);
    }
    animations.push(node.animate(frames, {
      delay: start, duration: length, easing, fill: "both", pseudoElement,
    }));
  }
  draw(move);
  const end = animation => animation.effect.getComputedTiming().endTime;
  const clock = animations.reduce((last, next) => (end(next) > end(last) ? next : last));
  clock.onfinish = done;
  addEventListener("resize", done);
  reduced.addEventListener("change", done);
  return {
    reverse() {
      // At time zero reverse() alone seeks to the far end of the trip.
      const time = clock.currentTime;
      for (const animation of animations) {
        animation.reverse();
        animation.currentTime = time;
      }
    },
    cancel() {
      removeEventListener("resize", done);
      reduced.removeEventListener("change", done);
      clock.onfinish = null;
      for (const animation of animations) animation.cancel();
      for (const node of moving) node.style.willChange = "";
    },
  };
}

// Match the printed rules inside the board's labels, or the whole cover
// including its footer. The cover can get taller as the grid shrinks.
function alignment(node, grid, other) {
  const box = node.getBoundingClientRect();
  const x = grid.left + grid.width / 2;
  const y = grid.top + grid.height / 2;
  const dx = other.left + other.width / 2 - x;
  const dy = other.top + other.height / 2 - y;
  const origin = `${x - box.left}px ${y - box.top}px`;
  return [
    { transformOrigin: origin, translate: "0 0", scale: 1 },
    { transformOrigin: origin, translate: `${dx}px ${dy}px`, scale: `${other.width / grid.width} ${other.height / grid.height}` },
  ];
}

function tools(move, host, entering, start, length) {
  const scroll = host.querySelector(":scope > .side");
  const side = scroll ?? host.querySelector(".writing");
  const travel = (node, frames, pseudo) => move(node, entering ? frames : frames.reverse(),
    start, length, entering ? settle : "ease-in-out", pseudo);
  const fade = scroll ? 90 : 140;
  for (const frames of [{ opacity: [0, 1] }, { visibility: ["hidden", "visible"] }]) {
    if (!entering) Object.values(frames)[0].reverse();
    move(side, frames, entering ? start : start + length - fade, fade);
  }
  if (scroll) {
    // Clip at the roller's lower edge so no writing slips past it.
    const drop = scroll.clientHeight;
    travel(scroll, [{ clipPath: `inset(-28px -100px ${drop - 19}px -32px)` },
      { clipPath: "inset(-28px -100px -19px -32px)" }]);
    travel(scroll, [{ transform: `translateY(-${drop}px)` }, { transform: "none" }], "::after");
  } else {
    travel(side, [
      { transform: "translate(30px, -8px) rotate(1.35deg)" },
      { transform: "translate(-2px, 1px) rotate(-.1deg)", offset: .86 },
      { transform: "none" },
    ]);
    // The tea and its candle's flame, whose own flicker keeps the transform.
    for (const part of ["::before", "::after"]) travel(host, [{ opacity: 0, translate: "0 15px" }, { opacity: 1, translate: "0 0" }], part);
  }
}

// The stitching belongs to one cover. Its height follows the whole
// notebook, independently of the square grid and the changing footer.
function changeTools(still, host, done) {
  const from = still.querySelector(".folio");
  const to = host.querySelector(".folio");
  const a = from.querySelector(".grid .frame")?.getBoundingClientRect();
  const b = to?.querySelector(".grid .frame")?.getBoundingClientRect();
  if (!a?.width || !b?.width || reduced.matches) return;
  const oldCover = from.querySelector(".folio-cover");
  const cover = to.querySelector(".folio-cover");
  const paper = alignment(cover, cover.getBoundingClientRect(), oldCover.getBoundingClientRect());
  const ink = from.querySelector(".board-host");
  const next = to.querySelector(".board-host");
  const outgoing = alignment(ink, a, b);
  const incoming = alignment(next, b, a);
  still.classList.add("leaving");
  oldCover.style.visibility = "hidden";
  return animateSheet(done, move => {
    move(cover, paper.reverse(), 0, 380, glide);
    move(ink, outgoing, 0, 380, glide);
    move(next, incoming.reverse(), 0, 380, glide);
    move(from.querySelector("footer, .legend"), { opacity: [1, 0] }, 0, 100);
    move(ink, { opacity: [1, 0] }, 108, 182, "ease-in-out");
    move(to.querySelector("footer, .legend"), { opacity: [0, 1] }, 230, 160);
    tools(move, still, false, 0, 188);
    tools(move, host, true, 144, 316);
  });
}

// The day's leaf is pulled down, tears along its binding from the right corner
// and falls off the desk, and the binding follows it. The tools lie ready
// underneath while the chosen puzzle is printed on the page.
function tearOff(still, done) {
  still.classList.add("tearing");
  const leaf = still.querySelector(".calendar .leaf");
  const box = leaf.getBoundingClientRect();
  // Its upper edge is torn. The clip leaves room for the shadow elsewhere.
  const torn = Array.from({ length: 70 }, (_, i) => `${i / .69}% ${(4 + 1.6 * Math.sin(i * 1.7) + 1.2 * Math.sin(i * .61)).toFixed(1)}px`);
  leaf.style.clipPath = `polygon(-40px 6px, ${torn}, calc(100% + 40px) 6px, calc(100% + 40px) calc(100% + 40px), -40px calc(100% + 40px))`;
  const fall = innerHeight - box.top + 60;
  return animateSheet(done, move => {
    move(leaf, [
      { transform: "none", easing: "cubic-bezier(.3,0,.6,1)" },
      { transform: "translateY(3px) skewX(-.6deg)", offset: .16, easing: "cubic-bezier(.5,0,.9,.6)" },
      { transform: "translateY(5px) rotate(5deg)", offset: .42, easing: "cubic-bezier(.45,.05,.85,.6)" },
      { transform: `translate(-34px, ${fall}px) rotate(17deg)` },
    ], 0, 700, "linear");
    move(still.querySelector(".calendar .binding"), [
      { transform: "none", opacity: 1 }, { transform: "translateY(-14px)", opacity: 0 },
    ], 430, 240, "ease-in");
    move(still.querySelector(".folio"), { opacity: [1, 0] }, 150, 330, "ease-in-out");
  });
}

// The bound notebook always goes back to the left. Only a matching
// square of loose paper can travel between the desk and the right page.
function bookTrip(book, sheet, puzzle, returning, done) {
  const spread = book.querySelector(".spread");
  const page = spread?.querySelector(".facing-page");
  const folio = sheet.querySelector(".folio");
  const board = folio?.querySelector(".board-host");
  const grid = board?.querySelector(".grid .frame")?.getBoundingClientRect();
  if (!grid?.width || !spread || reduced.matches) return;
  const preview = matchingPreview(page, puzzle)?.querySelector(".face-frame")?.getBoundingClientRect();
  const match = !!preview?.width;
  const notebook = match ? folio.querySelector(".folio-cover") : folio;
  const away = -Math.ceil(notebook.getBoundingClientRect().right + 80);
  const duration = returning ? 560 : 640;
  if (returning) sheet.classList.add("leaving");
  else {
    book.classList.add("leaving");
    sheet.classList.add("opening");
  }
  return animateSheet(done, move => {
    const travel = (node, frames, start, length, easing, pseudo) =>
      move(node, returning ? frames.reverse() : frames, start, length, easing, pseudo);
    travel(spread, [{ opacity: 1, transform: "none" },
      { opacity: 0, transform: "translate(3vw, 12px) scale(.91)" }],
      returning ? 52 : 36, returning ? 408 : 340, "ease-in-out");
    travel(notebook, [
      { transform: `translate(${away}px, 5vh) rotate(-5deg)`, easing: "cubic-bezier(.16,.55,.3,1)" },
      { transform: "translate(5px, -2px) rotate(.3deg)", offset: returning ? .12 : .8,
        easing: returning ? "cubic-bezier(.38,0,.7,.9)" : "ease-out" },
      { transform: "none" },
    ], returning ? 0 : 150, match ? 360 : 414, "linear");
    if (match) {
      // The book can reprint the SVG while saved ink arrives.
      travel(page, [{ "--preview-opacity": "1" }, { "--preview-opacity": "0" }], returning ? 470 : 34, 48, "linear");
      travel(board, [{ opacity: 0 }, { opacity: 1 }], returning ? 494 : 0, 62);
      const start = returning ? 0 : 38;
      const length = returning ? 496 : 560;
      travel(board, alignment(board, grid, preview).reverse(), start, length, glide);
      move(board, [
        { transform: "none", easing: "ease-in-out" },
        { transform: `translateY(max(-4vh, -38px)) rotate(${returning ? 2 : -2}deg)`, offset: .4, easing: "ease-in-out" },
        { transform: "none" },
      ], start, length, "linear");
      move(board, [{ opacity: 0 }, { opacity: 1, offset: .22 }, { opacity: 1, offset: .66 }, { opacity: 0 }],
        start, length, "ease-in-out", "::before");
      for (const part of folio.querySelectorAll("footer, .legend, .labels")) {
        travel(part, [{ opacity: 0 }, { opacity: 1 }], returning ? 0 : 420, returning ? 88 : 168);
      }
    }
    tools(move, sheet, !returning, returning ? 0 : duration - 350, returning ? 205 : 350);
  });
}


function leafPart(name) {
  const part = document.createElement("div");
  part.className = name;
  return part;
}

// A turn has two printed sides and one stationary page underneath.
// During a drag the real spread stays put until the reader lets go.
function impression(page) {
  const copy = page.cloneNode(true);
  const list = page.querySelector(".book-lines");
  if (list?.scrollTop) copy.querySelector(".book-lines").dataset.offset = list.scrollTop;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  copy.querySelectorAll("[data-focus]").forEach(node => node.removeAttribute("data-focus"));
  copy.classList.add("turn-leaf");
  copy.append(leafPart("leaf-light"));
  return copy;
}

export function leafMotion(spread, left, right, preview, turn) {
  let drag;
  let flight;
  let released = 0;

  function clear() {
    flight?.forEach(animation => animation.cancel());
    flight = null;
    spread.querySelectorAll(".turn-leaf").forEach(node => node.remove());
  }

  // At the gutter the front becomes edge-on and the reverse takes over (each
  // hides its own back). The travelling band of light follows the bend,
  // strongest at mid-turn. The pose of every part at a share of the turn:
  function lay(front, back, under, direction) {
    const shadow = leafPart("turn-leaf leaf-shadow");
    spread.append(under, shadow, front, back);
    for (const list of spread.querySelectorAll(".turn-leaf .book-lines[data-offset]")) {
      list.scrollTop = Number(list.dataset.offset);
    }
    const turned = angle => `perspective(14000px) rotateY(${angle}deg) skewY(${angle * .006}deg)`;
    const lights = [front, back].map(side => side.querySelector(".leaf-light"));
    return amount => {
      const lift = Math.sin(Math.PI * amount);
      const light = { opacity: lift, transform: `translateX(${50 * direction * (.5 - amount)}%)` };
      return new Map([
        [front, { transform: turned(-180 * amount * direction) }],
        [back, { transform: turned(180 * (1 - amount) * direction) }],
        [shadow, { opacity: .24 * lift, transform: `translateX(${50 * direction * Math.cos(Math.PI * amount)}%)` }],
        ...lights.map(node => [node, light]),
      ]);
    };
  }

  function hold(pose, amount) {
    for (const [node, style] of pose(amount)) Object.assign(node.style, style);
  }

  function settle(pose, from, to, duration) {
    const poses = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      return pose(from + (to - from) * (from ? 1 - (1 - t) ** 2 : t * t * (3 - 2 * t)));
    });
    flight = [...poses[0].keys()].map(node => node.animate(poses.map(p => p.get(node)), { duration, fill: "both" }));
    flight[0].onfinish = clear;
  }

  // Take the old impressions before redrawing, the reverse afterwards.
  function prepare(delta, jump) {
    clear();
    if (!delta || reduced.matches) return null;
    const direction = Math.sign(delta);
    const outgoing = direction > 0 ? right : left;
    const incoming = direction > 0 ? left : right;
    const front = impression(outgoing);
    const under = impression(incoming);
    return () => {
      const pose = lay(front, impression(incoming), under, direction);
      settle(pose, released, 1, (jump ? 205 : 350) * (1 - released));
    };
  }

  spread.addEventListener("touchstart", event => {
    if (event.touches.length !== 1 || event.target.closest(".leaf-options, .book-tabs")) {
      if (drag?.pose) clear();
      drag = null;
      return;
    }
    const { clientX, clientY } = event.touches[0];
    drag = { x: clientX, y: clientY, amount: 0 };
  }, { passive: true });

  spread.addEventListener("touchmove", event => {
    if (!drag) return;
    const point = event.touches[0];
    const distance = drag.x - point.clientX;
    if (!drag.direction) {
      if (Math.max(Math.abs(distance), Math.abs(drag.y - point.clientY)) < 8) return;
      if (Math.abs(distance) < Math.abs(drag.y - point.clientY)) {
        drag = null;
        return;
      }
      clear();
      drag.direction = Math.sign(distance);
      drag.width = spread.clientWidth;
      if (!reduced.matches) {
        const pages = preview(drag.direction);
        if (!pages) return;
        const forward = distance > 0;
        drag.pose = lay(impression(forward ? right : left), impression(forward ? pages.left : pages.right),
          impression(forward ? pages.right : pages.left), drag.direction);
      }
    }
    // Project the outer edge onto the table at the finger's displacement.
    const fraction = Math.max(0, Math.min(.99, distance * drag.direction / drag.width));
    drag.amount = Math.acos(1 - 2 * fraction) / Math.PI;
    if (drag.pose) hold(drag.pose, drag.amount);
  }, { passive: true });

  function release(event) {
    const held = drag;
    drag = null;
    if (!held?.direction) return;
    if (event.cancelable) event.preventDefault();
    const distance = (held.x - event.changedTouches[0].clientX) * held.direction;
    if (event.type === "touchend" && distance > Math.max(52, held.width * .075)) {
      released = held.amount;
      turn(held.direction);
      released = 0;
    } else if (held.pose) settle(held.pose, held.amount, 0, 180);
  }
  spread.addEventListener("touchend", release, { passive: false });
  spread.addEventListener("touchcancel", release);
  return prepare;
}
