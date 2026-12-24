import { APP } from "./text.js";

// A touch screen: no hover and a finger (the tablet build, D78).
export const touch = globalThis.matchMedia?.("(hover: none) and (pointer: coarse)") ?? { matches: false };

// h("button", { class: "button", onclick }, "Text", child, ...): build elements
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

// A column's head (Compare and failure screens).
export function columnHead(title, { aside = null, facts = null } = {}) {
  return h("div", { class: "head" },
    h("div", { class: "head-line" }, h("p", { class: "title" }, title), aside),
    facts === null || facts === "" ? null : h("p", { class: "meta" }, facts));
}

// A word switch: two or more choices that read as words, the chosen one underlined.
export function wordSwitch(label, choices, attrs = {}) {
  return h("div", { class: "switch", role: "group", "aria-label": label, ...attrs },
    choices.map(({ chosen, content, ...rest }) => h("button", { type: "button", class: "choice", "aria-pressed": chosen ? "true" : "false", ...rest }, content)));
}

// svg("rect", { x: 0 }, "text"): the same for SVG elements.
export function svg(name, attrs = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

// The digit 1-9 a key event types, or null: by its code on the digit row (so
// Shift and Ctrl keep it, whatever the layout's shifted signs), else by its key.
export function keyDigit({ code = "", key = "" }) {
  const digit = /^Digit([1-9])$/.exec(code)?.[1] ?? (/^[1-9]$/.test(key) ? key : null);
  return digit === null ? null : Number(digit);
}

// The keyboard shortcuts of the screen shown, [[keys, what they do], ...].
export function shortcuts(list) {
  const sheet = document.querySelector("#keys");
  const button = document.querySelector("#keys-button");
  if (button) button.hidden = !list.length;
  if (!list.length && sheet?.matches(":popover-open")) sheet.hidePopover();
  sheet?.replaceChildren(h("dl", {}, list.map(([keys, does]) => [
    h("dt", {}, keys.map(k => h("kbd", {}, k))), h("dd", {}, does)])));
}

// Render without losing the keyboard's place.
export function keepFocus(draw) {
  const names = document.activeElement?.dataset?.focus?.split(" ") ?? [];
  draw();
  for (const name of names) {
    const target = [...document.querySelectorAll("[data-focus]")]
      .find(e => e.dataset.focus.split(" ")[0] === name && !e.disabled && !e.closest("[hidden], [popover]:not(:popover-open)"));
    if (target) return target.focus();
  }
}

// Debounced window resize listener; returns cleanup.
export function onResize(act, delay = 120) {
  let timer = null;
  const listen = () => { clearTimeout(timer); timer = setTimeout(act, delay); };
  addEventListener("resize", listen);
  return () => { clearTimeout(timer); removeEventListener("resize", listen); };
}

// Keep the screen on while a page is open for long thinking.
export function keepAwake() {
  let lock = null, open = true;
  const ask = () => {
    if (document.hidden) return;
    navigator.wakeLock?.request("screen").then(got => {
      if (open) lock = got;
      else got.release();
    }, () => {});
  };
  ask();
  document.addEventListener("visibilitychange", ask);
  return () => {
    open = false;
    lock?.release();
    document.removeEventListener("visibilitychange", ask);
  };
}

// A press on the page's bare background, not on a control or any content.
const BACKGROUND = "body, .app, .bar, .bar-spacer, .view, .stage, .side, .side > section, .board-host, .legend";
export function onBackground(act) {
  const listen = event => { if (event.target instanceof Element && event.target.matches(BACKGROUND)) act(); };
  document.addEventListener("pointerdown", listen);
  return () => document.removeEventListener("pointerdown", listen);
}

// Paginate a list that overflows its frame (used by Compare and Desk scroll).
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

// A list with one row in focus (Compare).
export function focusList({ host, rows, current, select, render, open = null }) {
  let page = 0;
  const all = (within = host) => [...within.querySelectorAll(rows)];
  return {
    row: id => ({
      "data-row": id, "aria-current": id === current() ? "true" : null,
      onfocus: () => select(id),
      onclick: event => {
        if (!event.detail) return open?.(id);
        if (event.currentTarget.href && (event.ctrlKey || event.metaKey || event.shiftKey)) return;
        event.preventDefault();
        select(id);
      },
    }),
    mark() {
      for (const row of all()) {
        if (row.dataset.row === current()) row.setAttribute("aria-current", "true");
        else row.removeAttribute("aria-current");
      }
    },
    fit(list) {
      if (!list) return;
      const shown = list.querySelector(`${rows}[aria-current=true]`);
      page = fitPages(list, { at: page, keep: shown?.closest("li"), pick: i => {
        page = i;
        fitPages(list, { at: i, pick: () => {} });
        const first = all(list).find(row => !row.closest("li").hidden);
        if (first) select(first.dataset.row);
        render();
      } });
    },
    step(key) {
      const down = { ArrowUp: -1, ArrowDown: 1 }[key];
      if (!down) return false;
      const list = all();
      if (!list.length) return true;
      const i = list.findIndex(row => row.dataset.row === current());
      const to = list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + down))];
      const paged = to.closest("li").hidden;
      select(to.dataset.row);
      if (paged) render();
      all().find(row => row.dataset.row === to.dataset.row)?.focus();
      return true;
    },
  };
}

// A finger has no hover, so on a touch screen an element's title shows in a bubble (#tip).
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
  addEventListener("click", event => {
    if (!press) return;
    const { element, acts, fired } = press;
    press = null;
    if (fired) { event.preventDefault(); event.stopPropagation(); }
    else if (!acts && element.contains(event.target)) show(element);
  }, true);
  addEventListener("contextmenu", event => { if (press?.acts) event.preventDefault(); }, true);
}

const ICONS = {
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  candidates: "M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16",
  pencil: "M3 21l1.5-6L17 2.5 21.5 7 9 19.5Z M4.5 15L9 19.5 M14.5 5L19 9.5 M13 21H22",
};
export function icon(name) {
  const drawing = svg("svg", { class: `icon icon-${name}`, viewBox: "0 0 24 24", "aria-hidden": "true" });
  drawing.append(svg("path", { d: ICONS[name] }));
  return drawing;
}
