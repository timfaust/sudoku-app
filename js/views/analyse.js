// Analyse: the rating's glass box on the writing desk.
// The puzzle's rounds stream in from the engine; every round lists its steps
// ordered by structural role (breakthrough, setup, side), and each step
// explains itself on the board. Everything shown comes from the engine's events.

import { createBoard } from "../board.js";
import { h, icon, keepFocus, shortcuts, svg } from "../dom.js";
import { cellName, digitsOf } from "../geometry.js";
import * as library from "../library.js";
import * as play from "../play.js";
import { factLine, headlineGroups } from "../reading.js";
import { ideaSeal, levelSeal, roundSeal, titlePlate } from "../seals.js";
import { sketch } from "../sketch.js";
import { boardView, focusMarks, legend, markRound, markStep, markText, proofContent, walkKey, walkStepper } from "../step.js";
import { CEILING, renderStrip } from "../strip.js";
import {
  ANALYSE as A, IDEAS, NO_STEP, REGIONS, SEARCH, SOLVE, STEP,
  aboveCeiling, argumentKey, essential, headline, looks, puzzleName, shapeName,
} from "../text.js";
import { failure } from "./failure.js";

const SHORTCUTS = () => [[["←", "→"], A.shortcuts.rounds], [["↑", "↓"], A.shortcuts.steps], [["Esc"], A.shortcuts.close]];
const ROLE_RANK = { breakthrough: 0, setup: 1, side: 2 };

const key = (focus, onclick, label, attrs = {}) =>
  h("button", { type: "button", "data-focus": focus, onclick, ...attrs }, label);
const arrow = (forward, name, action, disabled, focus) =>
  key(focus, action, forward ? "›" : "‹", { class: "turn", "aria-label": name, disabled });
const text = words => h("p", {}, words);
const heading = words => h("h2", {}, words);
const groupName = group => group.shape ?? IDEAS[group.idea].name;

// Dragging the strip only previews a round. Releasing inside commits it.
function scrub(strip, go) {
  const bars = strip.querySelector(".strip-bars");
  if (!bars) return;
  let start, target;
  function clear() {
    target?.classList.remove("preview");
    start = target = null;
  }
  bars.onpointerdown = e => {
    if (e.isPrimary) start = e;
  };
  bars.onpointermove = e => {
    if (start?.pointerId !== e.pointerId || (!target && Math.abs(e.clientX - start.clientX) < 6)) return;
    bars.setPointerCapture(e.pointerId);
    target?.classList.remove("preview");
    target = document.elementFromPoint(e.clientX, e.clientY)?.closest(".strip-bar");
    if (!target || !bars.contains(target)) { target = null; return; }
    const i = [...bars.children].indexOf(target);
    bars.dataset.preview = target.classList.contains("beyond") ? A.theEnd : A.round(i);
    bars.style.setProperty("--at", `${target.offsetLeft + target.offsetWidth / 2}px`);
    target.classList.add("preview");
  };
  bars.onpointerup = e => {
    if (e.pointerId !== start?.pointerId) return;
    const i = [...bars.children].indexOf(target);
    clear();
    if (i >= 0) go(i);
  };
  bars.onpointercancel = clear;
}

function revealChoice(list) {
  const item = list.querySelector("[aria-current]");
  if (!item) return;
  const box = list.getBoundingClientRect();
  const choice = item.getBoundingClientRect();
  if (choice.top < box.top || choice.height > box.height) list.scrollTop += choice.top - box.top;
  else if (choice.bottom > box.bottom) list.scrollTop += choice.bottom - box.bottom;
}

function circled(label) {
  const oval = svg("svg", { viewBox: "0 0 170 52", preserveAspectRatio: "none", "aria-hidden": true });
  oval.append(svg("path", {
    fill: "currentColor", stroke: "currentColor", "stroke-width": .7,
    d: "M117 6 C65 -2 6 8 5 27 C4 45 60 53 119 46 C183 38 181 12 116 6 Q92 4 58 8 C87 2 154 1 165 22 C179 47 64 62 15 42 C-24 25 24 -6 117 6Z",
  }));
  return h("span", {}, label, oval);
}

export function mountAnalyse(root, { puzzle, engine, position = {}, onPosition = () => {}, openPuzzle, onRefused, sample }) {
  const state = {
    error: null, refused: false, givens: null, start: null, ceiling: null, verified: null,
    page: null, // the player's own page, { facts, crossed }, while it is unfinished
    own: false,
    wanted: false,
    rating: null,
    name: null,
    candidates: false, panel: null,
    rounds: [], end: null, round: position.round ?? 0, move: position.move ?? null,
    ui: { raw: false, walk: null },
    beyond: { rounds: [], search: null, stop: null, error: null, board: null },
  };
  let controller = null;
  let gone = false;
  let recent;
  let previous;
  let lastPage;

  const boardHost = h("div", { class: "board-host" });
  const legendHost = h("div", { class: "legend", "aria-live": "polite" });
  const profileHost = h("section", { class: "verdict", "aria-label": REGIONS.difficulty });
  const roundHost = h("section", { class: "round", "aria-label": REGIONS.round });
  const stepHost = h("section", { class: "answer", "aria-live": "polite" });

  root.replaceChildren(
    h("div", { class: "stage folio", role: "region", "aria-label": REGIONS.board },
      h("div", { class: "folio-cover" }), boardHost, legendHost),
    h("div", { class: "side" }, profileHost, roundHost, stepHost),
  );
  shortcuts(SHORTCUTS());
  const board = createBoard(boardHost, {
    onCandidate: selectByFact,
    onCell: (cell, digit) => selectByFact(cell, digit, true),
  });

  // ---------- state ----------

  const last = () => state.rounds.length;
  const end = () => last() + state.beyond.rounds.length;
  const current = () => (state.round < last() ? state.rounds[state.round] : state.beyond.rounds[state.round - last()] ?? null);
  const move = () => (state.move === null ? null : current()?.moves[state.move] ?? null);
  const level = () => state.end?.profile.level ?? Math.max(0, ...state.rounds.map(r => r.burden));
  const roleOf = (roundIdx, moveIdx) => (roundIdx < last() ? state.end?.roles?.[roundIdx]?.[moveIdx] ?? null : null);
  const page = () => state.panel ?? (state.ui.walk ? "walk" : state.ui.raw ? "raw"
    : !current() ? "end" : move() ? "proof" : "list");

  function setPanel(name) {
    state.panel = name;
    render();
  }

  function go(round) {
    const limit = state.end ? end() : Math.max(state.rounds.length - 1, 0);
    if (round < 0 || round > limit) return;
    state.panel = null;
    state.round = round;
    state.move = null;
    state.ui = { raw: false, walk: null };
    render();
  }

  function factsBefore(round) {
    return [...new Map([...state.rounds, ...state.beyond.rounds].slice(0, round).flatMap(r => r.moves.flatMap(m => m.conclusions))
      .map(f => [play.factKey(f), f])).values()];
  }

  function pick(index) {
    state.panel = null;
    state.move = index;
    state.ui = { raw: false, walk: null };
    render();
  }

  function close() {
    if (state.panel) setPanel(state.panel === "guide" ? null : "guide");
    else if (state.ui.walk) { state.ui.walk = null; render(); }
    else if (state.ui.raw || state.ui.row != null) { state.ui.raw = false; state.ui.row = null; render(); }
    else if (move() && current().moves.length > 1) pick(null);
    else return false;
    return true;
  }

  function selectByFact(cell, digit, whole = false) {
    if (page() === "proof" && current().moves.length > 1 &&
        essential(move().conclusions).some(f => f.cell === cell && (whole || f.digit === digit))) {
      pick(null);
      return;
    }
    if (page() !== "list") return;
    const matches = current().moves.flatMap((m, i) => essential(m.conclusions)
      .filter(f => f.cell === cell).map(f => ({ digit: f.digit, i })));
    const chosen = matches.find(f => f.digit === digit) ?? (whole && matches.length === 1 ? matches[0] : null);
    if (chosen) pick(chosen.i);
  }

  // ---------- grouping & roles ----------

  function argumentsIn(moves) {
    return new Set(moves.map((m, i) => argumentKey(m) ?? `own:${i}`)).size;
  }

  function grouped(moves, roundIdx = state.round) {
    const groups = new Map();
    for (const idea of Object.keys(IDEAS)) {
      moves.forEach((m, i) => {
        if (m.idea !== idea) return;
        const id = `${idea}:${shapeName(m) ?? ""}`;
        if (!groups.has(id)) groups.set(id, { idea, shape: shapeName(m), items: [] });
        groups.get(id).items.push([m, i, roleOf(roundIdx, i)]);
      });
    }
    const list = [...groups.values()];
    for (const g of list) {
      g.items.sort((a, b) => (ROLE_RANK[a[2]] ?? 1) - (ROLE_RANK[b[2]] ?? 1) || a[1] - b[1]);
    }
    return list;
  }

  function stepBy(by) {
    const order = grouped(current()?.moves ?? []).flatMap(g => g.items.map(([, i]) => i));
    const next = order[order.indexOf(state.move) + by];
    if (next === undefined) return false;
    pick(next);
    return true;
  }

  // ---------- board ----------

  function view() {
    const shown = current() ?? (state.end ? { board: state.beyond.board ?? state.end.board } : null);
    const out = boardView(shown?.board ?? state.start, state.givens,
      A.board(current()?.beyond, current() ? state.round : null));
    if (!current()) {
      if (!state.candidates) out.candidates.fill(null);
      return out;
    }
    if (move()) markStep(out, move(), { ui: state.ui, proof: !state.panel, blockers: true });
    else markRound(out, current().moves, { strikeRemovals: true });
    if (!state.candidates) focusMarks(out);
    return out;
  }

  // ---------- beyond ceiling / depth 2 ----------

  const elapsed = search => A.seconds(Math.round((Date.now() - search.started) / 1000));

  function beyond() {
    const { search, stop, error } = state.beyond;
    if (error) return h("p", { class: "meta bad" }, error);
    if (search?.unbounded || search?.nested) {
      return h("div", { class: "past-ceiling" },
        h("p", { class: "meta", "aria-live": "polite" },
          search.nested ? A.searchingNested : A.searching(search.at_least),
          h("span", { class: "elapsed" }, elapsed(search))),
        h("button", { class: "button", type: "button", "data-focus": "stop-beyond beyond", onclick: stopBeyond }, A.stop));
    }
    if (search) return h("div", { class: "past-ceiling" },
      h("p", { class: "meta", "aria-live": "polite" }, A.continuing),
      h("button", { class: "button", type: "button", "data-focus": "stop-beyond", onclick: stopBeyond }, A.stop));
    if (stop?.solved || (stop?.nested && !stop.limited)) return null;
    const atCeiling = stop ? stop.limited : Boolean(state.end?.profile.limited);
    if (atCeiling) {
      return h("div", { class: "past-ceiling" },
        h("p", { class: "faint" }, A.canStill),
        h("button", { class: "button", type: "button", "data-focus": "beyond", onclick: () => continuePast({ unbounded: true }) }, A.workOut));
    }
    return h("div", { class: "past-ceiling" },
      h("p", { class: "faint" }, A.canNested),
      h("button", { class: "button", type: "button", "data-focus": "beyond", onclick: () => continuePast({ nested: true }) }, A.workOutNested));
  }

  function finishContent() {
    const p = state.end?.profile;
    const { rounds: past, stop } = state.beyond;
    const canGoBeyond = Boolean(p && !p.solved && state.verified?.unique !== null);
    const body = !p ? A.stillAnalysing
      : p.solved ? A.solvedEnd
      : stop?.solved ? (p.limited ? A.solvedPast : A.solvedOutside)
      : stop && !stop.limited ? (stop.nested ? A.noNested : NO_STEP)
      : stop ? A.again(state.ceiling)
      : past.length ? A.goesOn
      : p.limited ? A.stops(state.ceiling)
      : NO_STEP;
    const quietStart = Boolean(p && !p.solved && !p.limited && !state.rounds.length && !past.length && !stop);
    return [quietStart ? null : h("p", { class: "meta" }, body), canGoBeyond ? beyond() : null].filter(Boolean);
  }

  function continuePast({ unbounded = false, nested = false } = {}) {
    const b = state.beyond;
    const { facts: written = [], crossed } = state.own ? state.page : {};
    const facts = [...written, ...factsBefore(end())];
    const search = b.search = { controller: new AbortController(), started: Date.now(), at_least: null, unbounded, nested };
    if (unbounded || nested) {
      search.timer = setInterval(() => {
        const shown = root.querySelector(".elapsed");
        if (shown) shown.textContent = elapsed(search);
      }, 1000);
    }
    b.stop = null;
    let boardState = null;
    let solved = false;
    const args = { puzzle, facts, ...(crossed ? { crossed } : {}), max_effort: unbounded ? null : state.ceiling };
    if (nested) args.max_depth = 2;
    engine("position", args, {
      signal: search.controller.signal,
      onEvent(event) {
        if (event.type === "position") {
          ({ board: boardState, solved } = event);
          b.board = boardState;
          if (!current()) render();
        } else if (event.type === "searching") {
          search.at_least = event.at_least;
          if (!current()) render();
        } else if (event.type === "round") {
          const onEnd = state.round === end();
          b.rounds.push({ ...event, board: boardState, beyond: true, requested: unbounded });
          if ((unbounded || nested) && onEnd) {
            state.move = grouped(event.moves)[0]?.items[0][1] ?? 0;
            state.ui = { raw: false, walk: null };
          } else if (onEnd) {
            state.round = end();
          }
          render();
        } else if (event.type === "stop") {
          b.stop = { limited: event.limited, solved, nested };
          render();
        }
      },
    }).then(() => {
      clearInterval(search.timer);
      b.search = null;
      if (gone) return;
      if (!b.stop) continuePast({ nested });
      else render();
    }, error => {
      clearInterval(search.timer);
      if (error.cancelled || gone) return;
      b.search = null;
      b.error = error.message;
      render();
    });
    render();
  }

  function stopBeyond() {
    const { search } = state.beyond;
    search?.controller.abort();
    clearInterval(search?.timer);
    state.beyond.search = null;
    render();
  }

  // ---------- study scroll presentation ----------

  function profileSummary() {
    const n = state.rounds.length;
    let title;
    let line;
    if (!state.end) {
      title = A.analysing;
      line = A.soFar(n);
    } else {
      const p = state.end.profile;
      const unique = A.unique[state.verified?.unique] ?? "";
      if (p.solved) {
        title = A.level(p.level);
        line = factLine([state.name ? title : null, A.solved(n), A.uniqueFact[state.verified?.unique]]);
      } else if (p.limited) {
        title = aboveCeiling(state.ceiling, "title");
        line = A.limited(n, state.ceiling, unique);
      } else if (state.verified?.unique === null) {
        title = A.noSolution;
        line = A.noSolutionLine;
      } else {
        title = A.stalled(n, p.level);
        line = A.stalledLine(n, unique);
      }
    }
    const allRounds = [...state.rounds, ...state.beyond.rounds];
    const strip = h("div", { class: "strip-host" });
    if (allRounds.length) renderStrip(strip, {
      rounds: allRounds.map(r => ({
        burden: r.burden, looks: r.looks, ideas: r.moves.map(m => m.idea),
        beyond: Boolean(r.beyond), witness: r.exact === false,
      })),
      ceiling: state.ceiling,
      level: level(), final: Boolean(state.end),
      limited: Boolean(state.end?.profile.limited && !state.beyond.stop?.solved),
      stalled: Boolean(state.end && !state.end.profile.solved && !state.end.profile.limited
        && state.verified?.unique !== null && !state.beyond.stop?.solved && !state.beyond.search),
      current: Math.min(state.round, allRounds.length), onSelect: go,
    });
    if (state.beyond.rounds.length) {
      line = state.beyond.stop?.solved ? A.continuedSolved(allRounds.length) : A.continuedSoFar(allRounds.length);
    }
    if (state.name && state.end && !state.end.profile.solved) line = `${title}. ${line}`;
    return { title, line, strip };
  }

  function bookmarks(groups, selected) {
    const tabs = h("div", { class: "sealTabs", role: "group", "aria-label": A.tabs });
    if (!groups.length) return tabs;
    tabs.append(key("all-steps", () => { if (selected) pick(null); }, [roundSeal(), h("span", {}, A.all)], {
      class: "allSteps", title: A.allSteps, "aria-label": A.allSteps, "aria-current": selected ? null : "true",
    }));
    for (const group of groups) {
      const first = group.items[0][1];
      const label = groupName(group);
      const active = selected === group;
      tabs.append(key("group-" + first, () => {
        if (!active) pick(group.items.find(([, i]) => recent?.round === state.round && recent.move === i)?.[1] ?? first);
      }, [ideaSeal(group.idea, "tab-" + first), h("span", {}, group.items.length)], {
        class: "tone-" + group.idea, title: label, "aria-label": label, "aria-current": active ? "true" : null,
      }));
    }
    return tabs;
  }

  function margin(marks) {
    legendHost.replaceChildren(h("div", { class: "symbols" }, marks),
      key("candidates", () => { state.candidates = !state.candidates; render(); },
        [icon("candidates"), SOLVE.candidates], {
          "aria-pressed": String(state.candidates), class: "reveal",
          disabled: (!current() && !state.end),
        }));
  }

  function roundHead(r) {
    const at = state.round;
    const label = r ? A.roundOf(at, end(), !state.end || Boolean(state.beyond.search)) : state.end ? A.theEnd : A.analysing;
    return [
      h("div", { class: "round-turn" },
        arrow(false, A.previous, () => go(at - 1), !at || at > end(), "round-prev round-next"),
        h("h2", {}, label),
        arrow(true, A.next, () => go(at + 1), at >= (state.end ? end() : end() - 1), "round-next round-prev")),
      r && h("div", { class: "round-facts" },
        A.follow(r.exact === false ? A.witnessEffort(r.burden) : r.burden),
        h("span", { title: SEARCH }, A.find(looks(r.looks)))),
      r?.beyond && h("p", { class: "outside" }, r.exact === false ? A.witness : A.beyondRound),
    ];
  }

  function guide() {
    return [heading(A.guide),
      state.end ? h("div", { class: "study-foot" },
        h("a", { href: `#compare/${puzzle}`, "data-focus": "compare" }, A.compare)) : null,
      text(A.guideText), text(A.guideLevel),
      ...Object.entries(IDEAS).map(([id, idea]) => key(`idea-${id}`, () => setPanel(id), [ideaSeal(id, id), idea.name, h("b", {}, "›")],
        { class: `study-idea tone-${id}` })), text(SEARCH)].filter(Boolean);
  }

  const about = id => [h("h2", { class: `tone-${id}` }, IDEAS[id].name), sketch(id), text(IDEAS[id].about)];

  function choices(group, activeIdx = null) {
    const short = group.items.every(([item]) => essential(item.conclusions).length === 1);
    const release = event => event.currentTarget.classList.remove("held");
    return h("div", {
      class: "others tone-" + group.idea + (short ? " short" : ""), role: "group",
      "aria-label": groupName(group),
    }, group.items.map(([item, i, role]) => {
      const label = headlineGroups(item).map(({ cells, digits, value }) =>
        cells.map(cellName).join(", ") + (value ? " = " : " \u2260 ") + digits.join(", ")).join(" / ");
      const roleText = role ? A.roles[role] : null;
      const name = roleText ? `${headline(item)} (${roleText})` : headline(item);
      return key("step-" + i, () => { if (i !== activeIdx) pick(i); }, circled(label), {
        class: role ? `role-${role}` : null,
        "aria-current": i === activeIdx ? "true" : null, "aria-label": name, title: name,
        onpointerdown: event => event.currentTarget.classList.add("held"),
        onpointerup: release, onpointercancel: release, onpointerleave: release,
      });
    }));
  }

  function list(groups) {
    return groups.map((group, i) => {
      const moves = group.items.map(([m]) => m);
      const count = A.stepSummary(moves.length, argumentsIn(moves));
      return h("section", { class: "allGroup tone-" + group.idea },
        h("h2", { class: "study-idea" }, ideaSeal(group.idea, "all-" + i), groupName(group), h("small", {}, count)),
        choices(group));
    });
  }

  function actions(m, follow) {
    const ui = state.ui;
    if (ui.walk) return [walkStepper(m, ui, render), key("finish-walk", close, STEP.done)];
    if (ui.raw) return [key("raw", close, m.kind === "map" ? STEP.rawOn : A.result)];
    if (follow) return [key("raw", follow.run, follow.label, { class: "follow-proof" })];
  }

  function draw() {
    if (state.error) {
      root.replaceChildren(failure(state.error, { openPuzzle, back: state.refused ? sample : null }));
      return;
    }
    if (!state.givens) return;
    const shown = view();
    board.render(shown);
    const { title, line, strip } = profileSummary();
    const r = current(), m = move(), mode = page();
    const p = (state.own ? null : state.end?.profile) ?? state.rating;
    const lvl = p?.solved && p.level > 0 && p.level <= CEILING ? p.level : null;
    if (m) recent = { round: state.round, move: state.move };
    const seal = lvl && h("span", { role: "img", "aria-label": A.level(lvl) }, levelSeal(lvl));

    margin(legend(shown));
    const groups = r && !state.panel ? grouped(r.moves) : [];
    const peers = groups.find(group => group.items.some(([, i]) => i === state.move));
    const name = state.name ?? title;
    const plate = key("guide", () => setPanel(state.panel ? null : "guide"), [
      titlePlate(484, 76, lvl), h("h1", {}, seal, name),
    ], { class: "name", "aria-label": name + ". " + A.guide });
    const rating = p?.solved
      ? [state.name && A.level(p.level), A.roundCount(p.strip?.length ?? state.rounds.length), A.find(looks(p.search))]
      : [line];
    profileHost.replaceChildren(plate, h("div", { class: "rating" }, rating.filter(Boolean).map(value => h("span", {}, value))));
    scrub(strip, go);
    profileHost.append(strip);
    const tabs = bookmarks(groups, peers);
    profileHost.append(tabs);
    if (state.page) profileHost.append(key("own-page", () => begin(!state.wanted), [icon("pencil"), h("span", {}, A.page)], {
      class: "own-page", "aria-pressed": String(state.wanted), title: A.fromPage, "aria-label": A.fromPage,
    }));
    roundHost.replaceChildren(...(state.panel ? [key("back", close, "‹ " + A.back)] : roundHead(r).filter(Boolean)));
    const tone = m?.idea ?? "none";
    const content = h("div", { class: `study-words tone-${tone}`, tabindex: "0", "data-focus": "reading" });
    let body, foot;
    switch (mode) {
      case "guide": body = guide(); break;
      case "single": case "count": case "cases": case "fail": body = about(mode); break;
      case "list": body = list(groups); break;
      case "end": body = state.verified?.unique === null ? [text(line)] : finishContent(); break;
      default: {
        const proof = proofContent(shown, m, state.ui, render, "study");
        const role = roleOf(state.round, state.move);
        body = [
          heading(proof.head),
          h("div", { class: "technique" },
            h("span", {}, shapeName(m) ?? IDEAS[m.idea].name),
            role ? h("span", { class: `role-tag role-${role}` }, A.roles[role]) : null),
          h("div", { class: "reasons" }, proof.body),
        ];
        foot = actions(m, proof.follow);
      }
    }
    if (state.beyond.search && mode !== "end") {
      profileHost.append(key("stop-beyond", stopBeyond, A.stop));
    }

    content.append(h("div", { class: "study-copy" }, body));
    const id = [mode, state.round, state.move, state.ui.walk?.branch, state.ui.walk?.seg, state.ui.walk?.step].join("/");
    const scroll = id === lastPage ? stepHost.firstChild?.scrollTop : 0;
    stepHost.dataset.page = mode;

    const previousOffset = id === lastPage ? stepHost.querySelector(".reasons")?.scrollTop : 0;
    const listOffset = id === lastPage ? stepHost.querySelector(".others")?.scrollTop : 0;
    const sequenceOffset = stepHost.querySelector(".sequence")?.scrollTop ?? 0;
    stepHost.replaceChildren(content);
    if (mode === "proof" && peers?.items.length > 1) {
      const selector = choices(peers, state.move);
      stepHost.append(selector);
      selector.scrollTop = listOffset ?? 0;
      revealChoice(selector);
    }
    revealChoice(tabs);
    if (foot) stepHost.append(h("div", { class: "study-foot" }, foot));

    if (["proof", "walk", "raw"].includes(mode)) markText(content.querySelector(".reasons"), shown);
    if (scroll) content.scrollTop = scroll;

    function edges() {
      content.classList.toggle("more-above", content.scrollTop > 1);
      content.classList.toggle("more-below", content.scrollTop + content.clientHeight < content.scrollHeight - 1);
    }

    const pane = content.querySelector(".reasons");
    if (pane?.querySelector(":scope > .case-row")) {
      pane.classList.add("inlineCases");
      pane.scrollTop = previousOffset ?? 0;
    }
    const sequence = content.querySelector(".sequence");
    if (sequence) {
      sequence.scrollTop = sequenceOffset;
      revealChoice(sequence);
    }
    content.onscroll = edges;
    edges();
    if (previous && state.round === previous.round + 1 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const digit of board.element.querySelectorAll(".digit.solved")) {
        if (!previous.grid[digit.dataset.at]) digit.animate([
          { opacity: .2, transform: "scale(.85)" }, { opacity: 1, transform: "scale(1.09)", offset: .55 },
          { transform: "scale(1)" },
        ], { duration: 340 });
      }
    }
    previous = { round: state.round, grid: shown.grid };
    lastPage = id;
    onPosition({ round: state.round, move: state.move });
  }

  const render = () => keepFocus(draw);

  function onKey(event) {
    if (event.target instanceof Element && event.target.closest("input, textarea, select, dialog")) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") {
      if (close()) event.preventDefault();
      return;
    }
    if (event.key.startsWith("Arrow")) {
      if (event.target.closest?.(".study-words") && ["ArrowUp", "ArrowDown"].includes(event.key)) {
        const words = stepHost.firstChild;
        if (words.scrollHeight > words.clientHeight && (state.panel || event.target === words)) {
          words.scrollBy(0, event.key === "ArrowUp" ? -64 : 64);
          return event.preventDefault();
        }
      }
      if (state.ui.walk && !state.panel && ["ArrowUp", "ArrowDown"].includes(event.key)) return event.preventDefault();
      if (state.panel) return event.preventDefault();
    }
    if (walkKey(event, move(), state.ui)) render();
    else if (event.key === "ArrowRight") go(state.round + 1);
    else if (event.key === "ArrowLeft") go(state.round - 1);
    else if (event.key === "ArrowDown") stepBy(1);
    else if (event.key === "ArrowUp") stepBy(-1);
    else return;
    event.preventDefault();
  }
  document.addEventListener("keydown", onKey);

  // ---------- streaming ----------

  const runs = new Map();
  let pending = null;
  function begin(own) {
    controller?.abort();
    clearTimeout(pending);
    stopBeyond();
    state.wanted = own;
    const kept = runs.get(own);
    if (kept && own === state.own) return render();
    const run = kept ?? {
      own, start: state.start, verified: null, rounds: [], end: null, round: 0, move: null,
      beyond: { rounds: [], search: null, stop: null, error: null, board: null },
    };
    let shown = own === state.own;
    const show = () => {
      clearTimeout(pending);
      if (shown) return;
      shown = true;
      const { round: r, move: m } = state;
      Object.assign(runs.get(state.own) ?? {}, { round: r, move: m });
      Object.assign(state, run, { panel: null, ui: {} });
      render();
    };
    if (kept) return show();
    if (shown) Object.assign(state, run, { round: state.round, move: state.move });
    else pending = setTimeout(show, 600);
    const at = () => (shown ? state : run);
    controller = new AbortController();
    engine("analyse", { puzzle, ...(own ? state.page : {}) }, {
      signal: controller.signal,
      onEvent(event) {
        if (event.type === "puzzle") {
          state.givens = event.givens;
          state.ceiling = event.ceiling;
          at().start = event.board;
        } else if (event.type === "verified") at().verified = event;
        else if (event.type === "round") at().rounds.push(event);
        else if (event.type === "end") {
          at().end = event;
          runs.set(own, Object.fromEntries(Object.keys(run).map(k => [k, at()[k]])));
          show();
          if (state.round > last()) state.round = last();
          if (current() && !move() && state.move !== null) state.move = 0;
          if (event.rating) rated(event.rating);
        }
        if (shown) render();
      },
    }).catch(error => {
      if (error.cancelled || gone) return;
      state.error = error.message;
      if (error.refused && !state.givens) { state.refused = true; onRefused(puzzle); }
      render();
    });
  }

  function rated(rating) {
    state.rating = rating;
    library.update(stored => library.withEntry(stored, puzzle, { rating }))
      .then(stored => { if (!gone) { state.name = library.nameIn(stored, puzzle, puzzleName, rating); render(); } }, () => {});
  }

  Promise.all([library.loadPlay(puzzle).catch(() => null), library.load().catch(() => null)]).then(([saved, stored]) => {
    if (gone) return;
    if (stored) state.name = library.nameIn(stored, puzzle, puzzleName);
    state.rating = stored?.entries[puzzle]?.rating ?? null;
    if (state.rating) {
      const givens = digitsOf(puzzle);
      const facts = saved?.facts ?? [];
      const crossed = saved ? play.crossed(saved.notes) : [];
      const grid = play.writtenGrid(givens, facts);
      if ((facts.length || crossed.length) && !grid.every(Boolean)) state.page = { facts, crossed };
      Object.assign(state, { givens, start: { grid: state.page ? grid : givens, candidates: Array(81).fill(null) } });
    }
    state.own = Boolean(state.page);
    begin(state.own);
    render();
  });

  return {
    show({ round, move: m }) {
      Object.assign(state, { round, move: m ?? null, panel: null, ui: {} });
      if (state.end) state.round = Math.min(round, end());
      render();
    },
    destroy() {
      gone = true;
      controller?.abort();
      clearTimeout(pending);
      state.beyond.search?.controller.abort();
      clearInterval(state.beyond.search?.timer);
      document.removeEventListener("keydown", onKey);
    },
  };
}
