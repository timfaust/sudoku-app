// The app's entry: routing, the app bar, and the puzzle dialog.
// Routes: #daily (calendar), #daily/<grid> (daily leaf), #puzzles/<level|started|loose>,
// #desk/<grid> (also accepts #solve/<grid>), #knackpunkte, #analyse/<grid>/<round>/<move>,
// and #compare/<grid>.

import { dateOf } from "./daily.js";
import { touchTips } from "./dom.js";
import { IN_BROWSER, call } from "./engine.js";
import * as library from "./library.js";
import * as settings from "./settings.js";
import * as store from "./store.js";
import { APP, LOOSE, PUZZLES, STARTED } from "./text.js";
import { mountAnalyse } from "./views/analyse.js";
import { mountBook } from "./views/book.js";
import { mountDaily } from "./views/calendar.js";
import { mountCompare } from "./views/compare.js";
import { mountDesk, recall } from "./views/desk.js";
import { mountKnackpunkte } from "./views/knackpunkte.js";
import { takeSheet } from "./views/leaf.js";

const SAMPLE = "005000000090803000001200536060300000203000801000008090186004900000901040000000600";
const MODES = { daily: mountDaily, puzzles: mountBook, desk: mountDesk, knackpunkte: mountKnackpunkte, analyse: mountAnalyse, compare: mountCompare };
let viewHost = document.querySelector("#view");
const emptyView = viewHost.cloneNode(false);
const dialog = document.querySelector("#puzzle-dialog");
const input = document.querySelector("#puzzle-input");
const count = document.querySelector("#puzzle-count");
const pageModes = document.querySelector(".page-modes");
const tabs = document.querySelectorAll("[data-mode]");
let view = null;
let shown = null;
let puzzle = SAMPLE;
let sheet = SAMPLE;
let routed = false;

const $ = selector => document.querySelector(selector);

function parse() {
  let raw = location.hash.slice(1);
  try { raw = decodeURIComponent(raw); } catch {}
  let [mode, first, second, third] = raw.split("/");
  if (!mode) return { mode: "start" };
  if (mode === "solve") mode = "desk";
  const n = (value, otherwise = 0) => (value && Number.isInteger(Number(value)) && Number(value) >= 0 ? Number(value) : otherwise);
  if (mode === "daily") return first ? { mode: "desk", puzzle: first, daily: true } : { mode };
  if (!(mode in MODES) || mode === "puzzles") return { mode: "puzzles", level: [STARTED, LOOSE].includes(first) ? first : n(first, null) };
  if (mode === "knackpunkte") return { mode };
  if (mode === "compare") return { mode, puzzle: /^[0-9]{81}$/.test(first ?? "") ? first : null };
  if (mode === "analyse") return { mode, puzzle: first || puzzle, round: n(second), move: n(third, null) };
  return { mode, puzzle: first || puzzle };
}

const PLACES = {
  puzzles: () => ({ level }) => history.replaceState(null, "", `#puzzles/${level}`),
  analyse: target => ({ round, move }) => {
    const place = round === 0 && move === null ? "" : `/${round}${move === null ? "" : `/${move}`}`;
    history.replaceState(null, "", `#analyse/${target.puzzle}${place}`);
  },
};

function drawChrome() {
  const name = (element, label) => { element.setAttribute("aria-label", label); element.title = label; };
  document.title = APP.name;
  $(".wordmark").setAttribute("aria-label", APP.home);
  $(".wordmark-name").textContent = APP.name;
  $(".modes").setAttribute("aria-label", APP.modes.label);
  pageModes.setAttribute("aria-label", APP.modes.page);
  for (const tab of tabs) {
    tab.textContent = APP.modes[tab.dataset.mode === "puzzles" ? "book" : tab.dataset.mode];
  }
  name($("#keys-button"), APP.keys);
  name($("#settings-button"), APP.settings);
  $("#keys").setAttribute("aria-label", APP.keys);
  $("#settings").setAttribute("aria-label", APP.settings);
  $("#puzzle-dialog-title").textContent = APP.open;
  $("label[for=puzzle-input]").textContent = APP.openAbout;
  $("#puzzle-dialog [value=cancel]").textContent = APP.cancel;
  $("#puzzle-dialog [value=analyse]").textContent = PUZZLES.analyse;
  $("#puzzle-dialog [value=open]").textContent = APP.openButton;
}

const DESK_TAB = { desk: "puzzles", analyse: "puzzles", compare: "puzzles" };
const PAGE_TAB = { desk: "solve" };

function tabsFor(mode) {
  pageModes.hidden = !["desk", "analyse"].includes(mode);
  for (const tab of tabs) {
    const current = (pageModes.contains(tab) ? PAGE_TAB : DESK_TAB)[mode] ?? mode;
    const destination = tab.dataset.mode === "solve" ? "desk" : tab.dataset.mode;
    tab.href = ["desk", "analyse"].includes(destination) ? `#${destination}/${puzzle}` : `#${destination}`;
    tab.setAttribute("aria-current", tab.dataset.mode === current ? "page" : "false");
  }
  if (mode === "analyse") {
    const active = puzzle;
    library.load().then(stored => {
      if (active === puzzle && stored.entries[active]?.source === "daily") pageModes.firstElementChild.href = `#daily/${active}`;
    }, () => {});
  }
}

let clearStill = () => {};
function freeze(node, box) {
  node.removeAttribute("id");
  node.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
  node.inert = true;
  node.setAttribute("aria-hidden", "true");
  Object.assign(node.style, { position: "absolute", top: `${box.top + scrollY}px`, left: `${box.left + scrollX}px`, width: `${box.width}px`, height: `${box.height}px` });
}

function holdStill(target, previousPuzzle) {
  if (clearStill(target) || !viewHost.firstChild) return () => {};
  const still = viewHost.cloneNode(true);
  still.classList.add("still");
  const box = viewHost.getBoundingClientRect();
  freeze(still, box);
  document.body.append(still);
  const list = viewHost.querySelector(".book-lines");
  if (list) still.querySelector(".book-lines").scrollTop = list.scrollTop;
  const open = takeSheet(still, target, previousPuzzle);
  const drawn = () => viewHost.querySelector(".board .contents, .face.large > *, .error");
  let motion, held;
  const done = () => {
    watch.disconnect();
    clearTimeout(timer);
    motion?.cancel();
    held?.remove();
    viewHost.classList.remove("opening");
    still.remove();
    clearStill = () => {};
  };
  const reveal = () => {
    if (!open) return done();
    watch.disconnect();
    clearTimeout(timer);
    motion = open(viewHost, done);
    if (!motion) done();
  };
  const watch = new MutationObserver(() => { if (drawn()) reveal(); });
  const timer = setTimeout(done, 1000);
  clearStill = next => {
    if (motion && !held && next.mode === still.dataset.mode &&
        (next.mode === "puzzles" || next.puzzle === previousPuzzle)) {
      held = viewHost;
      freeze(held, box);
      held.classList.add("held");
      motion.reverse();
      return true;
    }
    done();
  };
  return () => {
    if (drawn()) return reveal();
    watch.observe(viewHost, { childList: true, subtree: true });
  };
}

const routeId = target => (target.mode === "compare" ? "compare" : `${target.mode}/${target.puzzle ?? ""}`);

function open() {
  const from = location.hash;
  start().catch(() => "#puzzles").then(to => {
    if (location.hash !== from) return;
    history.replaceState(null, "", to);
    route();
  });
}

async function start() {
  const [stored] = await Promise.all([library.load(), recall()]);
  const left = library.unfinished(library.entries(stored), dateOf());
  if (left) return `#${left.source === "daily" ? "daily" : "desk"}/${left.puzzle}`;
  return "#daily";
}

function route(remount = false) {
  const target = parse();
  if (target.mode === "start") {
    tabsFor(target.mode);
    return open();
  }
  const previousPuzzle = sheet;
  if (target.puzzle) sheet = target.puzzle;
  if (!remount && view) routed = true;
  const back = routed ? () => history.back() : () => { location.hash = "#puzzles"; };
  if (target.mode === "desk" && !target.daily && !location.hash.startsWith("#desk")) {
    history.replaceState(null, "", `#desk/${target.puzzle}`);
  }
  if (target.puzzle && !target.daily && target.puzzle !== puzzle) {
    puzzle = target.puzzle;
    store.set("last", puzzle);
  }
  tabsFor(target.daily ? "daily" : target.mode);
  const id = routeId(target);
  if (view && shown === id) return view.show(target);
  const mounted = holdStill(target, previousPuzzle);
  view?.destroy();
  settings.atDusk(target.mode === "knackpunkte");
  shown = id;
  const host = emptyView.cloneNode(false);
  if (viewHost.inert) viewHost.before(host);
  else viewHost.replaceWith(host);
  viewHost = host;
  const place = PLACES[target.mode]?.(target) ?? (() => {});
  host.dataset.mode = target.mode;
  view = MODES[target.mode](host, {
    puzzle: target.puzzle,
    daily: target.daily,
    engine: call,
    position: target,
    onPosition: at => { if (host.isConnected && routeId(parse()) === id) place(at); },
    openPuzzle,
    back,
    onRefused: refused,
    sample: `#${target.mode}/${SAMPLE}`,
  });
  mounted();
}

function refused(bad) {
  if (puzzle !== bad) return;
  puzzle = SAMPLE;
  store.set("last", SAMPLE);
  tabsFor(parse().mode);
}

const normalise = text => text.replace(/\s+/g, "").replace(/\./g, "0");

function openPuzzle() {
  input.value = "";
  counted();
  $("#puzzle-dialog [value=analyse]").hidden = ["analyse", "compare"].includes(parse().mode);
  dialog.showModal();
}

function counted() {
  const n = normalise(input.value).length;
  count.textContent = n ? APP.cells(n) : "";
}

document.documentElement.dataset.layout = "desk";
drawChrome();
touchTips();
input.addEventListener("input", counted);
input.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); dialog.close("open"); }
});
dialog.addEventListener("close", () => {
  const current = parse().mode;
  const mode = ["analyse", "compare"].includes(current) ? current : dialog.returnValue === "analyse" ? "analyse" : "desk";
  if (["open", "analyse"].includes(dialog.returnValue) && normalise(input.value)) location.hash = `#${mode}/${normalise(input.value)}`;
});
addEventListener("pointerdown", () => { document.documentElement.dataset.input = "pointer"; }, true);
addEventListener("keydown", event => { if (event.key === "Tab") delete document.documentElement.dataset.input; }, true);
window.addEventListener("hashchange", () => route());

let day = dateOf();
document.addEventListener("visibilitychange", () => {
  if (document.hidden || day === dateOf()) return;
  day = dateOf();
  if (view && ["desk", "daily"].includes(parse().mode)) {
    history.replaceState(null, "", "#");
    route();
  }
});

Promise.all([store.get("last"), settings.ready]).then(([last]) => {
  if (/^[0-9]{81}$/.test(last ?? "")) puzzle = sheet = last;
  drawChrome();
  settings.drawSheet();
  route();
});

settings.onChange(() => {
  drawChrome();
  shown = null;
  route(true);
});

if (IN_BROWSER && "serviceWorker" in navigator) {
  const sw = navigator.serviceWorker;
  const updating = Boolean(sw.controller);
  let fresh = true;
  let takingOver = false;
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => { fresh = false; }, { capture: true, once: true });
  const takeOver = worker => { if (worker && updating && fresh) { takingOver = true; worker.postMessage("take-over"); } };
  sw.addEventListener("controllerchange", () => { if (updating && (fresh || takingOver)) location.reload(); });
  sw.register("sw.js").then(registration => {
    takeOver(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => { if (worker.state === "installed") takeOver(worker); });
    });
  }, () => {});
}
