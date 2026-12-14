import { APP } from "./text.js";

// A touch screen: no hover and a finger (the tablet build, D78). Its words drop
// the keyboard's keys, and its tips show on a long press (touchTips).
export const touch = globalThis.matchMedia?.("(hover: none) and (pointer: coarse)") ?? { matches: false };

// A phone held upright (APP_CONCEPT.md §7, D133): its pages are laid out for
// one hand. main.js mirrors it on <html data-layout="phone"> for app.css, so
// this query is the layout's one owner.
export const phone = globalThis.matchMedia?.("(max-width: 599px) and (orientation: portrait)") ?? { matches: false, addEventListener() {}, removeEventListener() {} };

// h("button", { class: "button", onclick }, "Text", child, …): build elements
// without HTML strings, so no text is ever parsed as markup.
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

// A column's head (docs/DESIGN.md §4): its one title, with a figure or a
// control beside it (`aside`) and a line of facts under it (`facts`, text or
// nodes); `tone`, an idea, puts that idea's dot before the title.
export function columnHead(title, { aside = null, facts = null, tone = null } = {}) {
  return h("div", { class: "head" },
    h("div", { class: "head-line" }, h("p", { class: tone ? `title title-idea tone-${tone}` : "title" }, title), aside),
    facts === null || facts === "" ? null : h("p", { class: "meta" }, facts));
}

// A column's foot (docs/DESIGN.md §4), at the bottom of its column whatever
// stands above: what the main button will do, is doing or did (`lines`), the
// other ways on as rows (D138), and last the one wide button. `links`, each
// { icon, word, href or onclick, …attrs }: a row is its icon, its words and an arrow.
export const columnFoot = (lines, button, links = []) => {
  const rows = links.filter(Boolean).map(({ icon: name, word, href, ...attrs }) => h(href ? "a" : "button",
    { class: "foot-row", ...(href ? { href } : { type: "button" }), ...attrs },
    icon(name), h("span", { class: "foot-word" }, word), icon("go")));
  return h("div", { class: "foot" }, lines.length ? h("div", { class: "foot-status" }, ...lines) : null,
    rows.length ? h("div", { class: "foot-rows" }, ...rows) : null, button);
};

// A word switch (docs/DESIGN.md §4): two or more choices that read as words,
// the chosen one underlined (.choice). `choices`, each { chosen, content,
// …attrs }, the attrs set on its button; `attrs` on the group.
export function wordSwitch(label, choices, attrs = {}) {
  return h("div", { class: "switch", role: "group", "aria-label": label, ...attrs },
    choices.map(({ chosen, content, ...rest }) => h("button", { type: "button", class: "choice", "aria-pressed": chosen ? "true" : "false", ...rest }, content)));
}

// A bar of how much of a whole is done (docs/DESIGN.md §4): `parts` in
// order, each { share, kind }, the kind "begun" drawn lighter.
export const progress = parts => h("span", { class: "progress", "aria-hidden": "true" },
  parts.map(({ share, kind = null }) => h("i", { class: kind, style: `--share: ${share}` })));

// svg("rect", { x: 0 }, "text"): the same for SVG elements.
export function svg(name, attrs = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

// A key as a key cap shows it ("↵") by its name for aria-keyshortcuts ("Enter").
export const ariaKey = cap => ({ "↵": "Enter", Esc: "Escape", "⌫": "Backspace" })[cap] ?? cap;

// The digit 1–9 a key event types, or null: by its code on the digit row (so
// Shift and Ctrl keep it, whatever the layout's shifted signs), else by its key
// (the keypad, AZERTY's unshifted digits). Keypad codes are not read: with
// NumLock off they carry the arrows.
export function keyDigit({ code = "", key = "" }) {
  const digit = /^Digit([1-9])$/.exec(code)?.[1] ?? (/^[1-9]$/.test(key) ? key : null);
  return digit === null ? null : Number(digit);
}

// The keyboard shortcuts of the screen shown, [[keys, what they do], …], in
// the sheet the app bar's key icon opens (index.html).
export function shortcuts(list) {
  const sheet = document.querySelector("#keys");
  const button = document.querySelector("#keys-button");
  if (button) button.hidden = !list.length;
  if (!list.length && sheet?.matches(":popover-open")) sheet.hidePopover();
  sheet?.replaceChildren(h("dl", {}, list.map(([keys, does]) => [
    h("dt", {}, keys.map(k => h("kbd", {}, k))), h("dd", {}, does)])));
}

// Render without losing the keyboard's place. A control names itself and its
// fallbacks in data-focus ("next back walk"): after `draw`, focus returns to the
// first of those names that is still there, visible and enabled.
export function keepFocus(draw) {
  const names = document.activeElement?.dataset?.focus?.split(" ") ?? [];
  draw();
  for (const name of names) {
    const target = [...document.querySelectorAll("[data-focus]")]
      .find(e => e.dataset.focus.split(" ")[0] === name && !e.disabled && !e.closest("[hidden], [popover]:not(:popover-open)"));
    if (target) return target.focus();
  }
}

// Debounced window resize listener (for reflowing paginated columns); returns cleanup.
export function onResize(act, delay = 120) {
  let timer = null;
  const listen = () => { clearTimeout(timer); timer = setTimeout(act, delay); };
  addEventListener("resize", listen);
  return () => { clearTimeout(timer); removeEventListener("resize", listen); };
}

// A press on the page's bare background, not on a control or any content: the
// screen's layout boxes, the app bar's free space. `act` runs on each; the
// returned function stops listening (D99).
const BACKGROUND = "body, .app, .bar, .bar-spacer, .view, .stage, .side, .side > section, .board-host, .legend";
export function onBackground(act) {
  const listen = event => { if (event.target instanceof Element && event.target.matches(BACKGROUND)) act(); };
  document.addEventListener("pointerdown", listen);
  return () => document.removeEventListener("pointerdown", listen);
}

// The app never scrolls (DESIGN.md §3): a list that makes its column
// overflow shows a page at a time, whole items only, with
// ‹ Page n of m › beneath. `items` are the blocks a page holds (the list's
// children unless given, in order down the page); `at` is the page asked for
// and `pick(i)` asks for another; `keep`, an item, picks the page that holds
// it. Call it once the list is in the page, after every redraw. Returns the
// page shown.
// `frame` is what must not overflow: the list's column unless given; `into`,
// a row the page arrows open instead of standing under the list (the phone's
// help, beside its button, D133).
export function fitPages(list, { items = [...list.children], at = 0, keep = null, pick, frame = list.closest(".side"), into = null, name = "page" }) {
  const old = into ? into.querySelector(":scope > .pages") : list.nextElementSibling;
  if (old?.classList.contains("pages")) old.remove();
  items.forEach(item => { item.hidden = false; });
  if (!frame || !items.length) return 0;
  const over = () => frame.scrollHeight - frame.clientHeight;
  if (over() <= 0) return 0;
  const bar = h("div", { class: "pages" },
    h("button", { class: "button text", type: "button", "aria-label": APP.pagePrevious, "data-focus": `${name}-back ${name}-next` }, "‹"),
    h("span", { class: "count" }),
    h("button", { class: "button text", type: "button", "aria-label": APP.pageNext, "data-focus": `${name}-next ${name}-back` }, "›"));
  if (into) into.prepend(bar);
  else list.after(bar);
  // The room the items have: what they take now, less what overflows. A page
  // shown alone sits a little differently (margins, gaps), so what still
  // overflows then is taken off the room, until the page fits.
  const boxes = items.map(item => item.getBoundingClientRect());
  let room = Math.max(...boxes.map(box => box.bottom)) - boxes[0].top - over();
  let pages, page;
  for (let tries = 1; ; tries++) {
    pages = [[]];
    let start = boxes[0].top;
    items.forEach((item, i) => {
      if (boxes[i].bottom - start > room && pages.at(-1).length) {
        pages.push([]);
        start = boxes[i].top;
      }
      pages.at(-1).push(item);
    });
    const held = keep ? pages.findIndex(p => p.includes(keep)) : -1;
    page = held >= 0 ? held : Math.max(0, Math.min(pages.length - 1, at));
    items.forEach(item => { item.hidden = !pages[page].includes(item); });
    if (over() <= 0 || tries === 4) break;
    room -= over();
    items.forEach(item => { item.hidden = false; });
  }
  const [back, count, next] = bar.children;
  count.textContent = APP.pages(page + 1, pages.length);
  back.disabled = page === 0;
  next.disabled = page === pages.length - 1;
  back.onclick = () => pick(page - 1);
  next.onclick = () => pick(page + 1);
  return page;
}

// A list with one row in focus (D85, D89), the Puzzles', Learn's overview's
// and Compare's: the row in focus (`current()`) carries aria-current; a click
// or tap puts a row in focus (`select`), and Enter, a click without a pointer,
// opens it: a link by its href, else by `open`. ↑ ↓ step from the row in focus,
// wherever the keyboard focus is, to the first row when none is; a list too
// tall for its column shows a page at a time (fitPages), the one holding the
// row in focus, and a turned page puts its first row in focus. `rows` selects
// the rows within `host`, each a list item's child with its id in `data-row`.
// A `grid` (Puzzles' shelf, owner 2026-11-09) scrolls instead, alone on its
// page, keeping its place across redraws and the row in focus in view; ← →
// step to the next row and ↑ ↓ a line of the grid. `tap` follows a click or
// tap's `select`, never the keyboard's (the phone's Puzzles opens its sheet, D135).
export function focusList({ host, rows, current, select, render, open = null, tap = null, grid = false }) {
  let page = 0;
  let scrolled = 0; // a grid's place, kept across redraws
  const all = (within = host) => [...within.querySelectorAll(rows)];
  // A grid back at its place, scrolled only as far as shows the row in focus.
  const reveal = (list, row) => {
    list.scrollTop = scrolled;
    if (row) {
      const box = list.getBoundingClientRect();
      const at = row.getBoundingClientRect();
      if (at.top < box.top) list.scrollTop += at.top - box.top;
      else if (at.bottom > box.bottom) list.scrollTop += at.bottom - box.bottom;
    }
    scrolled = list.scrollTop;
    list.onscroll = () => { scrolled = list.scrollTop; };
  };
  return {
    // A row's attributes, beside its own.
    row: id => ({
      "data-row": id, "aria-current": id === current() ? "true" : null,
      onfocus: () => select(id),
      onclick: event => {
        if (!event.detail) return open?.(id);
        if (event.currentTarget.href && (event.ctrlKey || event.metaKey || event.shiftKey)) return;
        event.preventDefault();
        select(id);
        tap?.(id);
      },
    }),
    // In place, never the rows themselves, so a click reaches the row it began on.
    mark() {
      for (const row of all()) {
        if (row.dataset.row === current()) row.setAttribute("aria-current", "true");
        else row.removeAttribute("aria-current");
      }
    },
    // After every redraw: the list's page.
    fit(list) {
      if (!list) return;
      const shown = list.querySelector(`${rows}[aria-current=true]`);
      if (grid) return reveal(list, shown);
      page = fitPages(list, { at: page, keep: shown?.closest("li"), pick: i => {
        page = i;
        fitPages(list, { at: i, pick: () => {} });
        const first = all(list).find(row => !row.closest("li").hidden);
        if (first) select(first.dataset.row);
        render();
      } });
    },
    // ↑ or ↓ (and ← → in a grid), whether `key` was one.
    step(key) {
      const across = { ArrowLeft: -1, ArrowRight: 1 }[key];
      const down = { ArrowUp: -1, ArrowDown: 1 }[key];
      if (!down && !(grid && across)) return false;
      const list = all();
      if (!list.length) return true;
      const shown = list.filter(row => !row.closest("li").hidden);
      const line = grid ? shown.filter(row => row.offsetTop === shown[0].offsetTop).length : 1;
      const i = list.findIndex(row => row.dataset.row === current());
      const to = list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + (across ?? down * line)))];
      const paged = to.closest("li").hidden;
      select(to.dataset.row);
      if (paged) render();
      all().find(row => row.dataset.row === to.dataset.row)?.focus();
      return true;
    },
  };
}

// A finger has no hover, so on a touch screen an element's title shows in a
// bubble (#tip, index.html): after a long press on a control, whose tap acts,
// or after a tap on anything else. The next touch, or a few seconds, hides it.
export function touchTips(coarse = touch) {
  const bubble = document.querySelector("#tip");
  const ACTS = "button, a, input, select, textarea, summary, [role=button]";
  let press = null;
  let hide = null;
  let shown = false;
  const close = () => { clearTimeout(hide); if (shown) bubble.hidePopover(); shown = false; };
  const show = element => {
    bubble.textContent = element.title;
    bubble.showPopover();
    shown = true;
    const box = element.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.left + box.width / 2 - bubble.offsetWidth / 2, innerWidth - bubble.offsetWidth - 8));
    const above = box.top - bubble.offsetHeight - 8;
    Object.assign(bubble.style, { left: `${left}px`, top: `${above > 8 ? above : box.bottom + 8}px` });
    hide = setTimeout(close, 4000);
  };
  // Every touch starts afresh: a long press whose click never came (the
  // browser sends none after it) must not swallow the next tap.
  addEventListener("pointerdown", event => {
    close();
    if (press) clearTimeout(press.timer);
    press = null;
    const element = event.target instanceof Element && event.target.closest("[title]");
    if (!coarse.matches || event.pointerType !== "touch" || !element?.title) return;
    const acts = Boolean(element.closest(ACTS));
    const pressed = { element, timer: null, acts, fired: false };
    if (acts) pressed.timer = setTimeout(() => { pressed.fired = true; show(element); }, 500);
    press = pressed;
  }, true);
  const cancel = () => { if (press) clearTimeout(press.timer); };
  addEventListener("pointercancel", () => { cancel(); press = null; }, true);
  addEventListener("pointerup", cancel, true);
  // A long press that showed a tip does not also act; a tap on a label shows it.
  addEventListener("click", event => {
    if (!press) return;
    const { element, acts, fired } = press;
    press = null;
    if (fired) { event.preventDefault(); event.stopPropagation(); }
    else if (!acts && element.contains(event.target)) show(element);
  }, true);
  addEventListener("contextmenu", event => { if (press?.acts) event.preventDefault(); }, true);
}

// The phone's icons (D133), each drawn on a 24 unit square in the ink of its
// control; the word under it names it.
const ICONS = {
  menu: "M4 7h16M4 12h16M4 17h16",
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  erase: "M20 20H8l-5-5 10-10 8 8-6 7M7 9l8 8",
  candidates: "M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16",
  hint: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  close: "M6 6l12 12M18 6 6 18",
  check: "M5 12.5l4.5 4.5L19 7",
  legend: "M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10",
  strict: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z",
  time: "M12 8v4.5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  restart: "M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5",
  puzzles: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  solve: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  learn: "M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14",
  analyse: "M5 20V11M12 20V4M19 20v-6",
  open: "M3 7h7l2 2h9v10H3zM3 7V5h7",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  go: "M9 6l6 6-6 6",
};
export function icon(name) {
  const drawing = svg("svg", { class: `icon icon-${name}`, viewBox: "0 0 24 24", "aria-hidden": "true" });
  drawing.append(svg("path", { d: ICONS[name] }));
  return drawing;
}

// The phone's bottom bar (docs/DESIGN.md §4): equal slots, an icon over its
// word. `items`, each { icon, word, …attrs } set on its button; a pressed
// item (aria-pressed) is tinted like a toggle.
export const tabBar = (label, items) => h("nav", { class: "tab-bar", "aria-label": label },
  items.map(({ icon: name, word, ...rest }) => h("button", { type: "button", class: "tab", ...rest }, icon(name), h("span", {}, word))));

// A sheet's top (docs/DESIGN.md §4): the grip a finger pulls it by, and its title.
export const sheetHead = title => [h("div", { class: "sheet-grip", "aria-hidden": "true" }), h("p", { class: "sheet-title" }, title)];

// A sheet's row: a line icon, its word, and for a setting (`toggle`) a switch
// showing whether it is on; `group` starts a group under a hairline.
export const sheetRow = (name, word, { toggle = false, group = false, ...attrs } = {}) => h("button",
  { type: "button", ...attrs, class: `${attrs.class ?? "menu-item"}${group ? " group" : ""}` },
  icon(name), h("span", { class: "menu-word" }, word), toggle ? h("span", { class: "switch-mark", "aria-hidden": "true" }) : null);

// The phone's menu button: the other pages, Open and Settings, in the app's
// menu (index.html's #menu).
export const menuButton = () => h("button", { class: "button text icon menu-button", type: "button", popovertarget: "menu", "aria-label": APP.menu, title: APP.menu }, icon("menu"));
