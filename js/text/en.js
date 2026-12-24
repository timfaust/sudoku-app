// The app's words in English (D81): every name text.js lists, as a constant
// or a function of what it says with this language's grammar. Pure functions
// of the engine's events (service.py), so they are tested without a browser.

import { ROWS, cellName } from "../geometry.js";
import { countingPattern, essential, factPhrase, failing, headlineGroups, keyIdeas, lockedBase, nameParts, outcome, roman, sentence, stepPlace, survivor, threads, trunk } from "../reading.js";

function joinNatural(items, word = "and") {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} ${word} ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;
}

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const count = n => NUMBER[n] ?? String(n);

// The four ideas every step belongs to (APP_CONCEPT.md): the teaching vocabulary.
// The engine names each move's idea (ideas.idea); these are its words, in
// reading.IDEA_ORDER.
export const IDEAS = {
  single: {
    name: "One option left",
    hint: "Look for a cell with one candidate, or a digit with one place in a house.",
    about: "Each cell holds one digit, and each row, column and box holds every digit once. So when a cell has " +
      "one candidate left, or a digit has one place left in a row, column or box, that option is the answer.",
  },
  count: {
    name: "Counting",
    hint: "Look for digits that must fill exactly as many places as they have.",
    about: "When a few cells can hold only as many digits as there are cells, those digits must fill them, so " +
      "they go nowhere else in the house. It works the other way round, and for one digit across rows and " +
      "columns: count the options, then remove what they leave no room for.",
  },
  cases: {
    name: "Whatever you choose",
    hint: "Look for a choice whose every option leads to the same result.",
    about: "Take a cell or a house with only a few options, and follow each one. When every option leads to " +
      "the same result, the result holds whichever option is true, without knowing which.",
  },
  fail: {
    name: "Assume and fail",
    hint: "Look for a candidate that would quickly break the puzzle.",
    about: "Suppose a candidate is true, and follow what it forces, one option left at a time. If a cell runs " +
      "out of candidates, or a digit out of places in a house, the supposition was wrong, so the candidate goes.",
  },
};


// A technique name a learner may know, worked out from the step's structure
// (D46). The engine never names techniques; chains and case splits get none.
export function shapeName(move) {
  if (move.kind === "single") return move.source.kind === "cell" ? "Naked single" : "Hidden single";
  if (move.kind !== "cover") return null;
  const k = move.bases.length;
  const base = move.bases[0].kind;
  const cover = move.covers[0].kind;
  const size = ["", "single", "pair", "triple", "quad"][k];
  if (base === "cell") return `Naked ${size}`;
  if (cover === "cell") return `Hidden ${size}`;
  if (base === "box") return "Pointing";
  if (cover === "box") return "Box/line";
  return ["", "", "X-Wing", "Swordfish", "Jellyfish"][k] ?? null;
}


// The conclusions as what to do ("Remove 5 from E3 and F3; place 8 in H4"),
// grouped as reading.headlineGroups groups them.
export function headline(move) {
  return headlineGroups(move).map(({ value, digits, cells }, i) => {
    const verb = value ? "place" : "remove";
    return `${i ? verb : verb[0].toUpperCase() + verb.slice(1)} ${joinNatural(digits.map(String))} ${value ? "in" : "from"} ${joinNatural(cells.map(cellName))}`;
  }).join("; ");
}

// The name of the button that applies a step: what it will do to the board.
export function applyLabel(move) {
  const facts = essential(move.conclusions);
  const text = headline(move);
  if (facts.length === 1 || text.length <= 32) return text;
  if (facts.every(f => !f.value && f.digit === facts[0].digit)) {
    return `Remove ${facts[0].digit} from ${facts.length} cells`;
  }
  return facts.every(f => !f.value) ? `Remove these ${facts.length} candidates` : `Make these ${facts.length} changes`;
}


// A house by name: "row C", "column 5", "box 3"; a cell by its own.
function houseName(constraint) {
  switch (constraint.kind) {
    case "cell": return cellName(constraint.index);
    case "row": return `row ${ROWS[constraint.index]}`;
    case "column": return `column ${constraint.index + 1}`;
    default: return `box ${constraint.index + 1}`;
  }
}

// Several houses of one kind under one name ("rows C, E and F"), else each by name.
function housesName(constraints) {
  const kind = constraints[0].kind;
  if (constraints.length < 2 || kind === "cell" || constraints.some(c => c.kind !== kind)) return joinNatural(constraints.map(houseName));
  return `${kind === "box" ? "boxes" : `${kind}s`} ${joinNatural(constraints.map(c => houseName(c).split(" ")[1]))}`;
}

const constraintLabel = c => (c.kind === "cell" ? cellName(c.index) : `${c.digit} in ${houseName(c)}`);

// Constraints under one name where they share it: "5 in columns 1 and 2",
// "1, 7 and 9 in row C", "C4 and C5".
function constraintsLabel(list) {
  if (list[0].kind !== "cell" && list.every(c => c.digit === list[0].digit)) return `${list[0].digit} in ${housesName(list)}`;
  if (list[0].kind !== "cell" && list.every(c => c.kind === list[0].kind && c.index === list[0].index)) {
    return `${joinNatural(list.map(c => String(c.digit)))} in ${houseName(list[0])}`;
  }
  return joinNatural(list.map(constraintLabel));
}

// The options of a choice: the digits of a cell, or the cells of a digit in a house.
const options = (source, facts) => joinNatural(
  facts.map(f => (source.kind === "cell" ? String(f.digit) : cellName(f.cell))), "or");

// A refutation's chain fits in one sentence up to this many forced steps; a
// longer one is left to the walkthrough.
const SPELLED = 5;



// A failing case as a clause: "B4 = 4, C4 = 8 and J4 has no candidate left".
const failure = branch => joinNatural([...branch.steps.map(s => factPhrase(s.fact)), witnessClause(branch.witness)]);
const nestedCount = branch => branch.steps.filter(s => s.branches).length;

export function question(source) {
  return source.kind === "cell"
    ? `What can go in ${cellName(source.index)}?`
    : `Where can ${source.digit} go in ${houseName(source)}?`;
}

// The claim and its reason, per kind of step.
export function explanation(move) {
  if (move.kind === "single") {
    const fact = move.conclusions[0];
    return move.source.kind === "cell"
      ? { claim: `Only ${fact.digit} can go in ${cellName(fact.cell)}.`, reason: "Every other digit is already ruled out there." }
      : { claim: `${cellName(fact.cell)} is the only place for ${fact.digit} in ${houseName(move.source)}.`,
          reason: "Every other cell of that house is ruled out for it." };
  }
  if (move.kind === "cover") return coverExplanation(move);
  if (move.kind === "map") {
    return {
      claim: `${question(move.source)} ${options(move.source, move.choices)}.`,
      reason: "Follow each option along the arrows: every one of them reaches the result, so it holds whichever is true.",
    };
  }
  if (move.source === null) {
    const { assumption: z, steps } = move.branches[0];
    const nested = nestedCount(move.branches[0]);
    const forkAt = steps.findIndex(s => s.branches);
    const so = `so ${cellName(z.cell)} cannot be ${z.digit}.`;
    return {
      claim: `Suppose ${factPhrase(z)}.`,
      reason: nested === 1
        ? `${forkAt ? `After ${plural(forkAt, "forced step")}, the` : "The"} path forks and both branches fail, ${so}`
        : nested
          ? `That takes ${count(steps.length)} steps (with ${plural(nested, "sub-assumption")}) and ends in a contradiction, ${so}`
          : steps.length <= SPELLED
            ? `Then ${failure(move.branches[0])}, ${so}`
            : `That forces ${count(steps.length)} steps and ends in a contradiction, ${so}`,
    };
  }
  const left = survivor(move);
  const failing = move.branches.filter(b => b.contradiction);
  if (left && failing.length <= 2 && failing.every(b => b.steps.length <= SPELLED && !nestedCount(b))) {
    const ifs = failing.map((b, i) => `${i ? "if" : "If"} ${factPhrase(b.assumption)}, then ${failure(b)}`);
    return {
      claim: `${question(move.source)} ${options(move.source, move.branches.map(b => b.assumption))}.`,
      reason: `${ifs.join("; ")}, so ${factPhrase(left.assumption)}.`,
    };
  }
  return {
    claim: `${question(move.source)} ${options(move.source, move.branches.map(b => b.assumption))}.`,
    reason: "Try each option in turn: every option that does not fail leads to the result, so it holds whichever is true.",
  };
}

function coverExplanation(move) {
  const k = move.bases.length;
  const bases = housesName(move.bases);
  const covers = housesName(move.covers);
  const baseList = constraintsLabel(move.bases);
  const coverList = constraintsLabel(move.covers);
  const countLine = k === 1
    ? `Counting: the base (${baseList}) holds exactly one true candidate, and all its candidates lie in ` +
      `the cover (${coverList}), which holds only one. So the cover's other candidates are false.`
    : `Counting: the ${count(k)} bases (${baseList}) each hold exactly one true candidate, and all their ` +
      `candidates lie in ${count(k)} covers (${coverList}), which hold one each. So the bases fill the covers, ` +
      "and the covers' other candidates are false.";
  if (move.bases[0].kind === "cell" || move.covers[0].kind === "cell") {
    const hidden = move.covers[0].kind === "cell";
    const cells = (hidden ? move.covers : move.bases).map(c => cellName(c.index));
    const houses = hidden ? move.bases : move.covers;
    const digits = [...new Set(houses.map(h => h.digit))].sort((a, b) => a - b);
    const house = houseName(houses[0]);
    return hidden
      ? { claim: `In ${house}, ${joinNatural(digits.map(String))} can only go in ${joinNatural(cells)}.`,
          reason: "Those cells must hold those digits, so their other candidates go.", count: countLine }
      : { claim: `${joinNatural(cells)} can only hold ${joinNatural(digits.map(String))}.`,
          reason: `Those digits must fill those cells, so they cannot go anywhere else in ${house}.`, count: countLine };
  }
  const digit = move.bases[0].digit;
  return {
    claim: `In ${bases}, ${digit} can only go in ${covers}.`,
    reason: k === 1
      ? `So the ${digit} of ${covers} is the one in ${bases}, and ${digit} goes nowhere else there.`
      : `So ${covers} get their ${digit}s from ${bases}, and ${digit} goes nowhere else in them.`,
    count: countLine,
  };
}

export function stepPhrase(step) {
  if (step.branches) {
    if (step.source === null) {
      const inner = step.branches[0];
      const n = inner.steps.length;
      return n
        ? `${factPhrase(step.fact)}: assuming ${factPhrase(inner.assumption)} fails in ${plural(n, "step")}.`
        : `${factPhrase(step.fact)}: assuming ${factPhrase(inner.assumption)} fails at once.`;
    }
    return `${factPhrase(step.fact)}: from the options in ${houseName(step.source)}.`;
  }
  return step.source.kind === "cell"
    ? `${factPhrase(step.fact)}: last candidate.`
    : `${factPhrase(step.fact)}: last place in ${houseName(step.source)}.`;
}

const witnessClause = witness => (witness.kind === "cell"
  ? `${cellName(witness.index)} has no candidate left`
  : `${witness.digit} has no place left in ${houseName(witness)}`);

export const witnessPhrase = witness => `${witnessClause(witness)}.`;

// Effort in words: what following the step makes you hold, follow and watch.
export function effortWords(effort) {
  const watch = effort.focus === 1 ? "inside one house or digit" : `across ${count(effort.focus)} houses or digits`;
  return `You hold ${plural(effort.work, "fact")}, follow a chain of ${plural(effort.span, "step")}, and look ${watch}.`;
}

// Search (D60): a look reads one place, a cell or a digit in a row, column or
// box; a round's search is the looks to its first step, in no particular order.
export const SEARCH = "The looks it takes, on average, to find a first step when you read places in no " +
  "particular order. A place is a cell, or a digit in a row, column or box.";

// The hint ladder (D44): 1 the idea, 2 where, 3 what, 4 the step.
const REGION = {
  digit: r => `the ${r.digit}s`,
  band: r => `the ${r.digit}s in the ${["top", "middle", "bottom"][r.index]} band`,
  stack: r => `the ${r.digit}s in the ${["left", "middle", "right"][r.index]} stack`,
};

export function regionName(region) {
  return (REGION[region.kind] ?? houseName)(region);
}

// Several houses of one kind as the words name them together ("rows C and D").
export const pluralNames = houses => [housesName(houses)];

// The name of the action that climbs from `rung` to the next one.
export const NEXT_RUNG = ["Hint", "Where to look", "What to look for", "Show the step"];

export const SCROLL = {
  right: "Everything is right so far.",
  none: "This position has no solution.",
  several: "The puzzle has several solutions.",
  wrong: n => n === 1 ? "One entry is wrong." : `${n} entries are wrong.`,
  reveal: n => n === 1 ? SOLVE.showMistake : "Show the mistakes",
  mistake: f => f.value ? `${f.digit} is wrong in ${cellName(f.cell)}.` : `${f.digit} was wrongly removed from ${cellName(f.cell)}.`,
  cases: n => `View ${count(n)} cases`,
  back: "Back to the explanation",
  anotherHint: "Another hint",
  forCell: cell => `For ${cellName(cell)}`,
  lookIn: cell => `Look in ${cellName(cell)}`,
  allMoves: "Any next step",
  localNone: cell => `Nothing directly proves a digit or removal in ${cellName(cell)} yet.`,
  localLimited: cell => `No step in ${cellName(cell)} at this level yet.`,
};

const countingHints = {
  pointing: "Look for a digit whose possible places in a box all lie in one row or column.",
  claiming: "Look along a row or column for a digit whose possible places all lie in one box.",
  naked: "Look for a group of cells with just as many different candidates between them as there are cells.",
  hidden: "Look for digits confined to a few cells. Are there as many cells as digits?",
  rows: "Compare the possible places for one digit across several rows. How many columns do they occupy?",
  columns: "Compare the possible places for one digit across several columns. How many rows do they occupy?",
};

// Rung 3, what to look for, asked about what the board marks: a cover's bases,
// a single's house or cell, a refutation's assumption, a split's options or
// a map's arrows.
function lookFor({ kind, source, bases, branches, blockers }) {
  if (kind === "cover" && bases[0].kind === "cell") {
    return [`What can go in ${joinNatural(bases.map(b => cellName(b.index)))}?`, "Compare the marked digits."];
  }
  if (kind === "cover") {
    const digits = [...new Set(bases.map(b => b.digit))];
    const where = digits.length > 1 ? houseName(bases[0]) : housesName(bases);
    return [`Where can ${joinNatural(digits.map(String))} go in ${where}?`, "Compare the marked cells."];
  }
  if (!source) {
    const { cell, digit } = branches[0].assumption;
    return [`What if ${digit} were in ${cellName(cell)}?`, "Place it in your head and see what happens."];
  }
  if (blockers?.length) return [question(source), blockers.length === 1
    ? "Which cells does the circled digit rule out?" : "Which cells do the circled digits rule out?"];
  if (kind === "single") return [question(source), source.kind === "cell" ? "Check each digit from 1 to 9." : "Check each empty cell."];
  return [question(source), kind === "map" ? "Follow the arrows from each option." : "Try each marked option."];
}

// The first line is the heading. Places come from the board's option marks.
export function scrollText(move, rung, places = []) {
  if (rung === 1) return [NEXT_RUNG[0], move.kind === "cover" ? countingHints[countingPattern(move)] : hintLine(move, 1)];
  if (rung === 2) {
    const place = stepPlace(move);
    const where = place ? housesName(place) : move.focus[0].map(regionName).join(" and ");
    const lone = place?.length === 1 && place[0].kind === "cell";
    return [`Look at ${where}`, lone ? "Look at the marked cell with its row, column and box." : "Check the empty cells in the marked area."];
  }
  if (rung === 3) return lookFor(move);
  return answer(move, places);
}

// A fact inside a case: "5 in H7", "no 7 in A4".
// Spaces inside a fact never break.
const caseFact = f => (f.value ? `${f.digit}\u00a0in\u00a0${cellName(f.cell)}` : `no\u00a0${f.digit}\u00a0in\u00a0${cellName(f.cell)}`);

// A map's result in the same short form, the end of each of its rows.
function mapEnd(move) {
  const facts = essential(move.conclusions);
  if (facts.length === 1) return caseFact(facts[0]);
  const cells = joinNatural([...new Set(facts.map(f => cellName(f.cell)))]);
  const digits = joinNatural([...new Set(facts.map(f => String(f.digit)))], facts[0].value ? "and" : "or").replaceAll(" ", "\u00a0");
  return `${facts[0].value ? "" : "no\u00a0"}${digits} in ${cells}`;
}

// One case of a split, map or refutation as a row: its chain of facts (the
// middle shortened past two steps) and how it ends.
function caseRow(move, branch, i) {
  const facts = [branch.assumption, ...branch.steps.map(s => s.fact)];
  const shown = facts.length > 3 ? [facts[0], facts[1], "…", facts.at(-1)] : facts;
  const row = { n: move.branches.length > 1 ? i + 1 : null, chain: shown.map(f => (f === "…" ? f : caseFact(f))).join(" → ") };
  const { witness } = branch;
  if (branch.contradiction) {
    return { ...row, fail: true, end: witness.kind === "cell" ? `no digit for ${houseName(witness)}` : `no ${witness.digit} in ${houseName(witness)}` };
  }
  if (move.kind === "map") return { ...row, chain: `${row.chain} → ${mapEnd(move)}` };
  return row;
}

// A refutation's thread as a row, numbered as its end on the board: the facts
// of each layer together ("4 in A4 and C8"), then the option it takes away.
const layerFacts = fs => (fs.length > 1 && fs.every(f => f.value === fs[0].value && f.digit === fs[0].digit)
  ? `${fs[0].value ? "" : "no\u00a0"}${fs[0].digit}\u00a0in\u00a0${joinNatural(fs.map(f => cellName(f.cell)))}`
  : fs.map(caseFact).join(" and "));
function threadRow({ end, layers }, i, shared, numbered) {
  const parts = [...layers.slice(shared).map(layerFacts), caseFact(end)];
  return { n: numbered ? i + 1 : null, chain: (parts.length > 4 ? [parts[0], "…", parts.at(-2), parts.at(-1)] : parts).join(" → ") };
}

// What a step's facts make true, as a statement: "A4 and B4 cannot be 7".
function factsClaim(move) {
  const facts = essential(move.conclusions);
  const { cell, digit, value } = facts[0];
  if (facts.length === 1) return value ? `The ${digit} goes in ${cellName(cell)}` : `${cellName(cell)} cannot be ${digit}`;
  if (facts.every(f => !f.value && f.digit === digit)) return `${joinNatural(facts.map(f => cellName(f.cell)))} cannot be ${digit}`;
  if (facts.every(f => !f.value && f.cell === cell)) return `${cellName(cell)} cannot be ${joinNatural(facts.map(f => String(f.digit)), "or")}`;
  return applyLabel(move);
}

// Rung 4, the answer: what is now true, then why, one reason per line. A
// cover says what it found, then "So …"; a case-based step gives a row per case.
function answer(move, places) {
  const { kind, source, bases, covers } = move;
  if (kind === "cover") {
    const { claim } = explanation(move);
    const pattern = countingPattern(move);
    const d = bases[0].digit;
    if (lockedBase(move)) {
      return [`The ${d} in ${houseName(bases[0])} must go in ${houseName(covers[0])}`,
        places.length > 1 ? `Only ${joinNatural(places.map(cellName))} are possible.` : "Every possible place lies there.",
        `So the rest of ${houseName(covers[0])} loses ${d}.`];
    }
    if (pattern === "naked") {
      const digits = [...new Set(covers.map(c => c.digit))];
      return [claim.slice(0, -1), `So the rest of ${joinNatural(stepPlace(move).map(houseName))} loses ${joinNatural(digits.map(String))}.`];
    }
    if (pattern === "hidden") return [claim.slice(0, -1), `So ${joinNatural(covers.map(c => cellName(c.index)))} lose their other digits.`];
    return [claim.slice(0, -1), `So the rest of ${housesName(covers)} loses ${d}.`];
  }
  const title = factsClaim(move);
  if (kind === "single") {
    return [title, source.kind === "cell" ? "Every other digit is ruled out here."
      : `There is no other place for ${essential(move.conclusions)[0].digit} in ${houseName(source)}.`];
  }
  // A refutation's threads after the trunk they share, numbered as their
  // ends on the board unless all end in the one cell it empties (D173).
  const strands = threads(move);
  if (strands) {
    const { witness } = move.branches[0];
    const shared = trunk(strands);
    const lead = shared ? [`With ${strands[0].layers.slice(0, shared).map(layerFacts).join(" → ")}:`] : [];
    return [title, ...lead, ...strands.map((t, i) => threadRow(t, i, shared, witness.kind !== "cell")), `So ${houseName(witness)} is left without ${witness.kind === "cell" ? "a digit" : `a ${witness.digit}`}.`];
  }
  // A split with one option left argues by its failing cases (D173).
  const fails = failing(move);
  if (fails) {
    const { cell, digit: d } = essential(move.conclusions)[0];
    return [title, ...fails.map(i => caseRow(move, move.branches[i], i)), source.kind === "cell" ? `So only ${d} is left in ${cellName(source.index)}.` : `So only ${cellName(cell)} is left for ${d}.`];
  }
  return [title, ...move.branches.map((b, i) => caseRow(move, b, i))];
}

export function hintLine(move, rung) {
  if (rung <= 1) return IDEAS[move.idea].hint;
  if (rung === 2) {
    const where = move.kind === "single" ? houseName(move.source) : move.focus[0].map(regionName).join(" and ");
    return `Look at ${where}.`;
  }
  if (rung === 3) return move.kind === "single" ? question(move.source) : "The marked candidates hold the step. What do they allow?";
  return "";
}

// Puzzles (APP_CONCEPT.md §4), in the player's words (D68): a level, what
// making one takes, and where a puzzle of the library came from and how far
// the player got. The profile's numbers are Analyse's; here search
// is how easy the steps are to spot.

export const SPOT_ABOUT = "How hidden its steps are: how long, on average, they take to find.";

// The settings sheet (settings.js, D80).
export const SETTINGS = {
  theme: {
    name: "Appearance",
    choices: { system: "System", light: "Light", dark: "Dark" },
  },
  desk: {
    name: "Writing desk",
    choices: { brush: "Brush", plain: "Plain" },
  },
  writingSound: { name: "Writing sound", choices: { off: "Off", on: "On" } },
  language: { name: "Language" },
  version: "Version",
};



// What a made puzzle's search is asked to be (service.generate).
export const SEARCHES = { any: "Any", less: "Easier", more: "Harder" }; // to spot
const SPOT = { less: "easier", more: "harder" };

// How long making a puzzle of `level` takes: asked for less or more search
// (`walks`), it goes on at the level for a plateau's worth of tries.
export function waitLine(level, walks = false) {
  const [seconds, minute, two] = walks ? [0, 4, 6] : [5, 8, 8];
  if (level <= seconds) return "Usually ready in seconds.";
  if (level <= minute) return "Usually ready within a minute.";
  if (level <= two) return "Usually ready in a minute or two.";
  return "Can take several minutes.";
}


// A job's progress: the highest level a climb stands on and, at the level,
// whether the key idea asked cracks it yet, and how far the search has moved
// from the job's first puzzle there (`from`).
export function climbLine(at, level, search, from, idea = "any") {
  if (!at) return "Starting.";
  if (at.level < level) return `At level ${at.level} so far.`;
  if (idea !== "any" && !keyIdeas(at).includes(idea)) {
    return `Level ${level} reached; looking for one where ${IDEAS[idea].name.toLowerCase()} is the key step.`;
  }
  if (search === "any" || at.search === from) return `Level ${level} reached.`;
  return `Level ${level} reached; its steps are getting ${SPOT[search]} to spot.`;
}

// How a made puzzle came about, and what came of the search asked, in a line.
export function madeLine(made) {
  if (made.spare) return "Made earlier, on the way to another puzzle.";
  const took = `Made in ${elapsed(made.ms)}${made.idea && made.idea !== "any" ? `, ${IDEAS[made.idea].name.toLowerCase()} its key step` : ""}`;
  const search = made.search === "any" ? []
    : [made.from === made.rating.search ? `none near it was ${SPOT[made.search]} to spot` : `its steps got ${SPOT[made.search]} to spot`];
  return [took, ...search].join("; ") + ".";
}

// A level above the rating's ceiling (D58), in the words a place has room
// for: a title, a name, a list's short label, or a figure.
export function aboveCeiling(ceiling, form) {
  return { title: `Level above ${ceiling}`, name: `Above level ${ceiling}`, short: `Above ${ceiling}`, figure: `>${ceiling}` }[form];
}

// A rating's outcome (reading.outcome) in the words a place has room for, as
// aboveCeiling's forms: its level, above the ceiling, or beyond the engine.
export function ratingName(rating, ceiling, form) {
  const kind = outcome(rating);
  if (kind === "solved") return form === "figure" ? String(rating.level) : `Level ${rating.level}`;
  if (kind === "above") return aboveCeiling(ceiling, form);
  return form === "figure" ? "–" : "Outside the rating";
}

// A puzzle's rating in a line: "Level 6, 24 givens".
export function ratingLine(rating, ceiling) {
  return `${ratingName(rating, ceiling, "name")}, ${plural(rating.givens, "given")}`;
}

// Why there is no next step (a stop, D40): `limited`, it costs more than the
// ceiling, or no step of the engine's language concludes anything. Analyse
// says it in full; Solve, in a player's words.
export const NO_STEP = "No single-level step concludes anything here.";
export function stopLine(limited) {
  return limited ? "The next step costs more than this app looks for." : "No step of any size concludes anything here.";
}

// What became of a puzzle, in lower case: it stands in a line of facts (factLine), which capitalises the first.
export function playLine(entry) {
  if (entry.solved) return "solved";
  if (entry.played) return `${plural(entry.left, "cell")} to go`;
  return "new";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// When, in a word or a date: "today", "yesterday", "on 30 Oct".
export function day(time, now = Date.now()) {
  const date = new Date(time);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `on ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function sourceLine(entry, now = Date.now()) {
  if (entry.source === "starter") return "Came with the app";
  return `${entry.source === "made" ? "Made" : "Opened"} ${day(entry.added, now)}`;
}

// The time a job has run: "8 s", "2 min 5 s".
export function elapsed(ms) {
  const s = Math.floor(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

// The board's marks in words; the legend shows only those on the board, in this order.
export const LEGEND = [
  ["place", "place"], ["remove", "remove"], ["assume", "assumed"], ["hypothetical", "follows in this case"],
  ["next", "forced next"], ["option", "options"], ["chain", "forced"],
  ["house", "where to look"], ["force", "forces the step"], ["base", "bases"], ["cover", "covers"],
  ["gone", "ruled out in this case"], ["fail", "contradiction"], ["refuted", "so the assumption fails"], ["arrow", "forced links"], ["later", "other steps now"],
  ["mistake", "mistake"], ["clash", "twice"], ["by", "rules it out"],
];

// ---------- the screens' words ----------

// The digit keypad (desk.js): what a digit does, in a word and in full.
export const PAD = {
  label: "What a digit does",
  // A modifier key as the keyboard names it, by its ARIA name.
  keys: { Shift: "Shift", Control: "Ctrl" },
  modes: {
    place: { word: "Place", name: "Place a digit" },
    corner: { word: "Corner", name: "Note a digit in the corner" },
    centre: { word: "Centre", name: "Note a digit in the centre" },
    remove: { word: "Remove", name: "Remove a candidate" },
    ask: { word: "Ask why", name: "Ask why a digit does or doesn't go" },
  },
  withKey: (name, key) => `${name} (${key})`,
  left: (label, left) => `${label}, ${left} left`,
};

// A puzzle the engine refused, or a view that cannot start (failure.js).
// Why the engine refused a puzzle (SudokuGame.parse), in the app's words;
// anything else it says stays as it is.
export function refusal(message) {
  const twice = /^duplicate fixed digit in (row|column|box) (\d)$/.exec(message);
  if (twice) return `A digit stands twice in ${houseName({ kind: twice[1], index: twice[2] - 1 })}.`;
  if (/^puzzle must be/.test(message)) return "A puzzle has 81 cells, each a digit, or 0 or a full stop for an empty one.";
  return sentence(message);
}

export const FAILURE = {
  title: "This puzzle can't be opened",
  open: "Open another puzzle…",
  back: "Back to the sample",
};

// The difficulty strips (strip.js).
export const STRIP = {
  rounds: (n, label) => `${plural(n, "round")}, ${label}`,
  round: (i, burden, search) => `Round ${i + 1}, effort ${burden}, search ${search}`,
  beyond: "Beyond the rating",
  level: (limited, final, level, ceiling) => (limited ? `above ${ceiling}` : final ? `level ${level}` : `${level} so far`),
  you: "your path",
};

export const BOARD = { label: "Sudoku board" };

// The step card and its cases (step.js).
export const STEP = {
  idea: (idea, shape) => (shape ? `${idea}, ${shape}` : idea),
  twins: "The same chain also gives ",
  and: " and ",
  rawOn: "Back to the arrows",
  rawOff: "Read it case by case",
  details: "Details",
  sum: (sum, reading) => `Effort = work + span + focus − 2: ${sum}. ${reading}`,
  fact: caseFact,
  caseLabel: (i, many) => (many ? `Case ${i + 1}` : "Suppose"),
  forkLabel: i => `Branch ${i + 1}`,
  subLabel: "Sub-case",
  stepCount: n => plural(n, "step"),
  fails: "fails",
  reaches: "reaches the result",
  walk: "Walk through",
  supposed: fact => `Suppose ${factPhrase(fact)}. The board shows what is left in this case.`,
  alsoSupposed: (fact, lemma) => (lemma && !lemma.value
    ? `Suppose ${factPhrase(fact)} as well: if that fails, ${fact.digit} is ruled out of ${cellName(fact.cell)}.`
    : `Suppose ${factPhrase(fact)} as well.`),
  subImpossible: (witness, fact) => `${witnessPhrase(witness)} So ${factPhrase(fact)}.`,
  subReached: fact => `So ${factPhrase(fact)}.`,
  impossible: witness => `${witnessPhrase(witness)} So this case is impossible.`,
  reached: head => `This case reaches the result: ${head}.`,
  previous: "Previous step",
  next: "Next step",
  back: "‹ Back",
  forward: "Next ›",
  count: (at, total) => `${at} of ${total}`,
  done: "Done",
  frameEnd: "This case reaches the result.",
  frameStart: "The assumption.",
  frame: (label, fact, frame) => `${label}. Case ${factPhrase(fact)}: ${frame}`,
  goneByArrows: "ruled out along the arrows",
  stepsNow: "steps now",
};

// Analyse (views/analyse.js).
const stepSummary = (n, args) => n > 1
  ? `${plural(n, "step")}${args < n ? ` from ${plural(args, "argument")}` : ""}`
  : "One step";

export const ANALYSE = {
  guide: "Reading the path", result: "Result", back: "Back",
  guideText: "Each bar opens a round. Its steps apply together. Above the line is the effort to follow them. Below is the search for a first step.",
  guideLevel: "Peak effort sets the level. Search adds up across rounds.",
  roles: { breakthrough: "Breakthrough", setup: "Key setup", side: "Side elimination" },
  beyondRound: "Outside the rating", find: n => `Search ${n}`, follow: n => `Effort ${n}`,
  shortcuts: { rounds: "rounds", steps: "steps", close: "close a case, then the step" },
  unique: { true: "One solution.", false: "Several solutions.", null: "No solution." },
  uniqueFact: { true: "one solution", false: "several solutions", null: "no solution" },
  board: (beyond, round) => `Sudoku board, ${beyond ? "the round beyond the rating" : round !== null ? `round ${round + 1}` : "final state"}`,
  analysing: "Analysing…",
  soFar: n => (n ? `${plural(n, "round")} so far.` : "Reading the puzzle."),
  level: level => `Level ${level}`,
  effort: "effort",
  search: "search",
  solved: n => `solved in ${plural(n, "round")}`,
  limited: (n, ceiling, unique) => `${n ? `After ${plural(n, "round")}, the` : "The"} next round costs more than ${ceiling}, ` +
    `beyond what the rating resolves. ${unique}`,
  noSolution: "No solution",
  noSolutionLine: "The puzzle has no solution, so nothing can be concluded.",
  stalled: (n, level) => (n ? `Stalled after level ${level}` : "Stalled at the start"),
  stalledLine: (n, unique) => `${n ? `After ${plural(n, "round")}, no` : "No"} single-level step concludes anything here, ` +
    `so the engine stops instead of guessing. ${unique}`,
  compare: "Compare",
  previous: "Previous round",
  next: "Next round",
  prevShort: "Previous",
  nextShort: "Next",
  roundsTab: "Rounds",
  actions: "Analysis actions",
  stillAnalysing: "Still being analysed…",
  solvedEnd: "The puzzle is solved.",
  stops: ceiling => `The next round costs more than ${ceiling}, so the rating stops here and does not work out its steps.`,
  solvedPast: "The puzzle is solved, past the rating's ceiling.",
  solvedOutside: "The puzzle is solved, outside the rating.",
  continuedSolved: n => `Solved outside the rating in ${plural(n, "round")}.`,
  continuedSoFar: n => `Continuing outside the rating, ${plural(n, "round")} so far.`,
  again: ceiling => `The next round costs more than ${ceiling} again.`,
  goesOn: "The path goes on past the ceiling.",
  noNested: "Two-level assumptions do not conclude anything here either.",
  page: "Page", fromPage: "From your page",
  theEnd: "The end",
  round: i => `Round ${i + 1}`,
  roundOf: (i, total, more) => `Round ${i + 1} of ${total}${more ? "…" : ""}`,
  hardest: " The puzzle's hardest.",
  requested: ceiling => ` Worked out on request, outside the rating: the level stays above ${ceiling}.`,
  past: " Past the ceiling, so outside the rating too.",
  outside: " Outside the rating.",
  witnessEffort: burden => `≤${burden}`,
  witnessAbout: "Not necessarily the easiest step at this position.",
  witness: " Outside the rating, not necessarily the easiest step.",
  stepSummary,
  steps: (n, args) => stepSummary(n, args) + (n > 1 ? ", applied together." : "."),
  all: "All", allSteps: "All steps",
  roundCount: n => plural(n, "round"),
  tabs: "Steps by kind",
  searching: atLeast => (atLeast ? `Searching: no round costs less than ${atLeast}. ` : "Searching. "),
  searchingNested: "Searching two-level assumptions. ",
  stop: "Stop",
  continuing: "Continuing the path…",
  canStill: "The engine can still work it out, outside the rating. A hard round can take minutes.",
  workOut: "Work out the next round anyway",
  canNested: "The engine can continue with two-level assumptions, outside the rating.",
  workOutNested: "Continue with two-level assumptions",
  seconds: s => `${s} s`,
};

// A screen's regions, named for assistive technology.
export const REGIONS = {
  board: "Board", puzzles: "Puzzles", digits: "Digits", difficulty: "Difficulty", round: "Round", shelves: "Levels and started puzzles",
  shelf: "Its puzzles, easiest to spot first", focus: "The puzzle in focus",
  tools: "Tools",
};

// Compare (views/compare.js).
export const COMPARE = {
  title: "Compare",
  failed: "Compare can't start",
  shortcuts: { puzzles: "puzzles", analyse: "analyse", remove: "remove", stop: "stop rating" },
  sorts: { added: "#", level: "Level", search: "Search", givens: "Givens" },
  none: "No puzzle",
  focus: "The puzzle in focus",
  caption: (rating, twinOf) => `, ${rating}${twinOf ? `, twin of #${twinOf}` : ""}`,
  beingRated: "Being rated…",
  empty: "Paste puzzles, one per line, to rate and compare them.",
  skipped: n => (n ? ` ${plural(n, "line")} held no puzzle.` : ""),
  rating: (rated, n, skipped) => `Rating: ${rated} of ${plural(n, "puzzle")} done.${skipped} `,
  stop: "Stop",
  count: (n, rated, skipped) => `${plural(n, "puzzle")}${rated < n ? `, ${rated} rated` : ""}.${skipped} `,
  rateLeft: left => `Rate the ${left} left`,
  paste: "Puzzles, one per line",
  pasteLabel: "Puzzles to add, one per line",
  addAbout: "Add the pasted puzzles (Ctrl+Enter)",
  add: "Add",
  twinAbout: "Add the puzzle in focus under a random symmetry: the same puzzle to the rating",
  twin: "Add a twin",
  analyse: "Analyse",
  remove: "Remove",
  clear: "Clear",
  row: (i, rating, twin) => `Puzzle ${i + 1}: ${rating ?? "being rated"}${twin ? ", a twin" : ""}. Enter analyses it`,
};

// Book (views/book.js).
export const PUZZLES = {
  seeNew: "See new puzzle", onLevel: n => `Go to Level ${n}`,
  creating: "Making your puzzle", browse: "Back to book",
  index: "Page index",
  exhausted: "Every puzzle at this level has been started or solved.",
  toPuzzle: "Show puzzle", pages: (n, total) => `Page ${n} of ${total}`, previous: "Previous page", next: "Next page",
  empty: "No puzzles in this selection.", back: "Back", idea: "Key idea",
  drawingKey: [
    "Longer line: more searching.",
    "Teal below: digits placed.",
    "Above: harder stops (darkest is peak).",
  ],
  suggestion: "A suggestion from your book",
  spots: n => n === 1 ? "One tricky spot" : `${n} tricky spots`,
  spotQuestion: "How easy should the next step be to spot?",
  wishHelp: {
    search: "Some puzzles take more searching than others at the same level.",
    idea: "The idea you choose will appear at one of the hardest points.",
  },
  returnTo: "Back to suggestion", create: "Create puzzle", different: "Another suggestion", custom: "Custom puzzle", details: "Details",
  shortcuts: { move: "move", shelves: "shelves", solve: "play", make: "make one", stop: "stop" },
  started: "Started",
  loose: "Loose leaves",
  drawing: "Solve path",
  finishes: (n, total) => `Browse finished puzzles, ${n} of ${total} solved`,
  levels: "Levels",
  level: level => `Level ${level}`,
  shelf: (name, solved, started, total) => `${name}: ${solved} of ${plural(total, "puzzle")} solved${started ? `, ${started} started` : ""}`,
  newPuzzle: "New puzzle",
  soFar: level => `Level ${level} so far`,
  beingRated: "Being rated…",
  notRated: "Not rated",
  tile: (name, rating, play) => [name, rating, play].filter(Boolean).join(", "),
  preview: name => `${name}, as you left it`,
  play: (solved, played) => (solved ? "Open" : played ? "Continue" : "Play"),
  make: level => `Make a level ${level} puzzle`,
  busy: level => `A level ${level} puzzle is being made; one at a time.`,
  stop: "Stop",
  keyStep: "Its hard stretches need",
  any: "Any",
  spotting: "Steps to spot",
  feel: "How the solve goes",
  sortLabel: "Sort puzzles",
  sorts: { search: "Spotting", breakIn: "Break-in", stops: "Stops", chain: "Chained", givens: "Givens" },
  unsolvedOnly: "Unsolved",
  shape: "How its solve goes: hard rounds above the line, the digits each round places below",
  ready: "One is ready at once.",
  tried: n => (n ? `, ${plural(n, "puzzle")} tried` : ""),
  analyse: "Analyse",
  another: "Make another",
  failed: "The puzzles can't be shown",
  solvedOf: (solved, total) => `${solved} of ${total} solved`,
  count: n => plural(n, "puzzle"),
};

// A puzzle's name (D102, D150): three words (adjective, noun, landmark) across
// 5 difficulty bands (reading.nameBand), indexed by reading.nameParts from its
// canonical id (~22.2M distinct names). Every language keeps the same band
// order and word order, so a name translates ("Still Birch Brook", "Stiller Birkenbach").
export const NAMES = {
  adjs: [
    [ // Band 0
      "Bright", "Warm", "Gentle", "Soft", "Clear", "Light", "Mild", "Fresh",
      "Sunny", "Golden", "Fair", "Open", "Green", "Young", "Pure", "Calm",
      "Merry", "Tender", "Wide", "Lush", "Fine", "Quiet", "Blue", "Pale",
      "White", "Early", "Airy", "Glad", "Rosy", "Balmy", "Sweet", "Lovely",
      "Kind", "Even", "Smooth", "Easy", "Dewy", "Silken", "Blooming", "Radiant",
      "Shining", "Luminous", "Singing", "Waking", "Breezy", "Cheerful", "Serene", "Graceful",
      "Flowery", "Fragrant", "Honeyed", "Little", "Limpid", "Sunlit", "Yellow", "Azure",
      "Delicate", "Glistening", "Pleasant", "Blithe",
    ],
    [ // Band 1
      "Still", "Steady", "Shady", "Leafy", "Mossy", "Wooden", "Brown", "Russet",
      "Tawny", "Mellow", "Rich", "Broad", "Long", "Old", "Humble", "Cosy",
      "Firm", "Deep", "Hidden", "Secret", "Earthy", "Dry", "Dusty", "Placid",
      "Wooded", "Hilly", "Ripe", "Rustic", "Wise", "Noble", "Sturdy", "Safe",
      "Snug", "Fertile", "Low", "Winding", "Autumnal", "Amber", "Burnished", "Bronzed",
      "Dappled", "Shaded", "Sheltered", "Homely", "Solid", "True", "Sound", "Hearty",
      "Familiar", "Grown", "Rooted", "Weathered", "Oaken", "Resinous", "Grassy", "Reedy",
      "Flowing", "Resting", "Patient", "Hushed",
    ],
    [ // Band 2
      "Misty", "Hazy", "Windy", "Gusty", "Salty", "Briny", "Grey", "Silvery",
      "Ashen", "Dim", "Cool", "Damp", "Stony", "Sandy", "Barren", "Bare",
      "Lone", "Far", "Narrow", "Brisk", "Swift", "Keen", "Sober", "Wan",
      "Leaden", "North", "West", "East", "South", "Wet", "Cloudy", "Dull",
      "Distant", "Drafty", "Flat", "Sharp", "Becalmed", "Veiled", "Drifting", "Windswept",
      "Coastal", "Outer", "Inner", "Upper", "Lower", "Solitary", "Sparse", "Lean",
      "Taut", "Faint", "Foggy", "Chilly", "Sloping", "Worn", "Pebbled", "Marshy",
      "Peaty", "Brackish", "Foamy", "Restless",
    ],
    [ // Band 3
      "Steep", "Rough", "Craggy", "Sheer", "High", "Dark", "Dusky", "Grim",
      "Stern", "Hard", "Ferrous", "Steely", "Heavy", "Dense", "Fierce", "Bold",
      "Proud", "Red", "Smoky", "Stormy", "Pointed", "Jagged", "Cracked", "Gnarled",
      "Stark", "Silent", "Mute", "Vigilant", "Lofty", "Rocky", "Shadowy", "Crimson",
      "Fiery", "Rusty", "Bitter", "Harsh", "Sooty", "Blazing", "Burning", "Glowing",
      "Raw", "Gritty", "Steadfast", "Defiant", "Guarded", "Walled", "Forged", "Hewn",
      "Split", "Rugged", "Towering", "Looming", "Roaring", "Howling", "Biting", "Waning",
      "Fading", "Brooding", "Ominous", "Sombre",
    ],
    [ // Band 4
      "Cold", "Icy", "Frozen", "Snowy", "Black", "Hollow", "Vast", "Grand",
      "Last", "Utmost", "Ancient", "Eternal", "Timeless", "Sole", "Boundless", "Deepest",
      "Dead", "Rigid", "Glassy", "Concealed", "Lost", "Sunken", "Frigid", "Nocturnal",
      "Wintry", "Alpine", "Remote", "Desolate", "Final", "Crystal", "Starlit", "Moonlit",
      "Stillest", "Flawless", "Arctic", "Abyssal", "Infinite", "Numb", "Glacial", "Pitchdark",
      "Midnight", "Primeval", "Forgotten", "Nameless", "Pathless", "Trackless", "Unseen", "Untrodden",
      "Shattered", "Cleft", "Absolute", "Supreme", "Sovereign", "Majestic", "Spectral", "Ethereal",
      "Astral", "Polar", "Boreal", "Sublime",
    ],
  ],
  // [word, minBand, maxBand]
  nouns: [
    ["Sun", 0, 3], ["Morning", 0, 3], ["May", 0, 2], ["June", 0, 2],
    ["April", 0, 2], ["Dew", 0, 3], ["Honey", 0, 2], ["Clover", 0, 2],
    ["Linden", 0, 3], ["Apple", 0, 2], ["Cherry", 0, 2], ["Pear", 0, 2],
    ["Plum", 0, 2], ["Berry", 0, 3], ["Rose", 0, 3], ["Lily", 0, 3],
    ["Tulip", 0, 2], ["Lilac", 0, 2], ["Violet", 0, 3], ["Poppy", 0, 3],
    ["Mint", 0, 2], ["Thyme", 0, 3], ["Anise", 0, 2], ["Iris", 0, 3],
    ["Lotus", 0, 3], ["Blossom", 0, 2], ["Lark", 0, 3], ["Finch", 0, 3],
    ["Swallow", 0, 3], ["Dove", 0, 3], ["Swan", 0, 4], ["Bee", 0, 2],
    ["Fawn", 0, 2], ["Silk", 0, 3], ["Linen", 0, 3], ["Velvet", 0, 3],
    ["Pearl", 0, 4], ["Coral", 0, 3], ["Chalk", 0, 3], ["Summer", 0, 2],
    ["Noon", 0, 2], ["Jasmine", 0, 2], ["Peony", 0, 2], ["Clove", 0, 2],
    ["Lemon", 0, 2], ["Quince", 0, 2], ["Fig", 0, 2], ["Almond", 0, 3],
    ["Hazel", 0, 3], ["Willow", 0, 4], ["Poplar", 0, 3], ["Flower", 0, 2],
    ["Glass", 0, 4], ["Opal", 0, 4], ["Jade", 0, 4], ["Pebble", 0, 3],
    ["Peach", 0, 2], ["Nectar", 0, 2], ["Sage", 0, 3], ["Fennel", 0, 2],
    ["Saffron", 0, 3], ["Mallow", 0, 2], ["Crocus", 0, 2], ["Primrose", 0, 2],
    ["Orchid", 0, 3], ["Aster", 0, 3], ["Dahlia", 0, 2], ["Lupin", 0, 3],
    ["Melissa", 0, 2], ["Marigold", 0, 2], ["Apricot", 0, 2], ["Mulberry", 0, 2],
    ["Cinnamon", 0, 3], ["Vanilla", 0, 2], ["Oriole", 0, 3], ["Sparrow", 0, 2],
    ["Butterfly", 0, 2], ["Dragonfly", 0, 3], ["Goldfinch", 0, 3], ["Wren", 0, 3],
    ["Birch", 0, 4], ["Oak", 0, 4], ["Maple", 0, 4], ["Beech", 0, 4],
    ["Alder", 0, 4], ["Ash", 0, 4], ["Elm", 0, 4], ["Ivy", 0, 4],
    ["Fern", 0, 4], ["Moss", 0, 4], ["Bramble", 0, 3], ["Thistle", 0, 4],
    ["Reed", 0, 4], ["Rush", 0, 3], ["Acorn", 0, 3], ["Chestnut", 0, 3],
    ["Grain", 0, 3], ["Wheat", 0, 3], ["Barley", 0, 3], ["Oat", 0, 3],
    ["Hay", 0, 3], ["Straw", 0, 3], ["Vine", 0, 3], ["Hops", 0, 3],
    ["Autumn", 0, 4], ["Harvest", 0, 3], ["Amber", 0, 4], ["Copper", 0, 4],
    ["Bronze", 0, 4], ["Brass", 0, 4], ["Clay", 0, 3], ["Timber", 0, 4],
    ["Bark", 0, 4], ["Resin", 0, 4], ["Deer", 0, 4], ["Stag", 0, 4],
    ["Badger", 0, 4], ["Beaver", 0, 4], ["Otter", 0, 4], ["Heron", 0, 4],
    ["Crane", 0, 4], ["Thrush", 0, 3], ["Owl", 0, 4], ["Hedgehog", 0, 3],
    ["Marten", 0, 4], ["Trout", 0, 3], ["Cedar", 0, 4], ["Ochre", 0, 4],
    ["Hearth", 0, 3], ["Smoke", 0, 4], ["Gorse", 0, 4], ["Sloe", 0, 4],
    ["Elder", 0, 4], ["Laurel", 0, 4], ["Sycamore", 0, 3], ["Hawthorn", 0, 4],
    ["Rye", 0, 3], ["Spelt", 0, 3], ["Flax", 0, 3], ["Hemp", 0, 3],
    ["Jay", 0, 4], ["Hare", 0, 3], ["Quail", 0, 3], ["Sorrel", 0, 3],
    ["Hornbeam", 0, 3], ["Rowan", 0, 4], ["Bilberry", 0, 3], ["Cuckoo", 0, 3],
    ["Pheasant", 0, 3], ["Woodpecker", 0, 4], ["Squirrel", 0, 2], ["Plough", 0, 3],
    ["Spindle", 0, 4], ["Cart", 0, 3], ["Orchard", 0, 2], ["Mistletoe", 0, 4],
    ["Caraway", 0, 3], ["Juniper", 0, 4], ["Yarrow", 0, 3], ["Chamomile", 0, 2],
    ["Mist", 0, 4], ["Haze", 0, 4], ["Cloud", 0, 4], ["Rain", 0, 4],
    ["Gust", 1, 4], ["Tide", 0, 4], ["Surf", 1, 4], ["Sea", 0, 4],
    ["Salt", 0, 4], ["Sand", 0, 4], ["Shell", 0, 4], ["Kelp", 0, 4],
    ["Drift", 1, 4], ["Gull", 0, 4], ["Plover", 0, 4], ["Puffin", 0, 2],
    ["Pine", 0, 4], ["Fir", 0, 4], ["Spruce", 0, 4], ["Cypress", 0, 4],
    ["Yew", 0, 4], ["Larch", 0, 4], ["Nettle", 0, 4], ["Flint", 0, 4],
    ["Quartz", 0, 4], ["Agate", 0, 4], ["Jasper", 0, 4], ["Marble", 0, 4],
    ["Lime", 0, 4], ["Gravel", 0, 4], ["Moor", 0, 4], ["Marsh", 0, 4],
    ["Peat", 0, 4], ["Bog", 1, 4], ["Keel", 0, 4], ["Silver", 0, 4],
    ["Zinc", 1, 4], ["Lead", 1, 4], ["Ruby", 0, 4], ["Pumice", 1, 4],
    ["Garnet", 0, 4], ["Topaz", 0, 4], ["Turquoise", 0, 4], ["Lavender", 0, 3],
    ["Myrtle", 0, 3], ["Myrrh", 1, 4], ["Alabaster", 0, 4], ["Flood", 0, 4],
    ["Ebb", 0, 4], ["Wave", 0, 4], ["Spray", 1, 4], ["Foam", 0, 4],
    ["Cormorant", 0, 4], ["Brine", 0, 4], ["Whale", 0, 4], ["Crab", 0, 4],
    ["Oyster", 0, 4], ["Ambra", 0, 4], ["Oar", 0, 4], ["Rope", 0, 4],
    ["Net", 0, 4], ["Buoy", 0, 4], ["Silt", 1, 4], ["Tern", 0, 4],
    ["Jetty", 0, 4], ["Horizon", 0, 4], ["Lagoon", 0, 3], ["Inlet", 0, 4],
    ["Dunegrass", 0, 3], ["Seafoam", 0, 4], ["Beacon", 0, 4], ["Squall", 1, 4],
    ["Malachite", 0, 4], ["Carnelian", 0, 4], ["Citrine", 0, 4], ["Peridot", 0, 4],
    ["Breeze", 0, 4], ["Current", 1, 4], ["Tidepool", 0, 4], ["Shingle", 0, 4],
    ["Mountain", 0, 4], ["Slate", 1, 4], ["Iron", 1, 4], ["Steel", 1, 4],
    ["Ore", 1, 4], ["Coal", 1, 4], ["Soot", 2, 4], ["Cinder", 1, 4],
    ["Ember", 1, 4], ["Fire", 1, 4], ["Flame", 1, 4], ["Spark", 0, 4],
    ["Dusk", 0, 4], ["Twilight", 1, 4], ["Shadow", 1, 4], ["Storm", 1, 4],
    ["Thunder", 1, 4], ["Hail", 1, 4], ["Sleet", 1, 4], ["Tempest", 2, 4],
    ["Raven", 1, 4], ["Crow", 1, 4], ["Hawk", 1, 4], ["Falcon", 0, 4],
    ["Kite", 0, 4], ["Eagle", 0, 4], ["Lynx", 1, 4], ["Wolf", 1, 4],
    ["Fox", 0, 4], ["Bear", 1, 4], ["Chamois", 1, 4], ["Ibex", 1, 4],
    ["Cliff", 1, 4], ["Mine", 1, 4], ["Forge", 1, 4], ["Lance", 1, 4],
    ["Watch", 1, 4], ["Onyx", 1, 4], ["Cobalt", 1, 4], ["Nickel", 1, 4],
    ["Pyrite", 1, 4], ["Sulfur", 2, 4], ["Tar", 2, 4], ["Pitch", 2, 4],
    ["Rust", 1, 4], ["Canyon", 1, 4], ["Spur", 1, 4], ["Lightning", 1, 4],
    ["Foehn", 1, 4], ["Vulture", 2, 4], ["Viper", 2, 4], ["Scorpion", 2, 4],
    ["Tinder", 1, 4], ["Lava", 2, 4], ["Magma", 2, 4], ["Crater", 2, 4],
    ["Spear", 1, 4], ["Axe", 2, 4], ["Hammer", 1, 4], ["Furnace", 1, 4],
    ["Chisel", 1, 4], ["Wedge", 1, 4], ["Bolt", 1, 4], ["Moat", 1, 4],
    ["Quarry", 1, 4], ["Rivet", 1, 4], ["Rampart", 1, 4], ["Signal", 1, 4],
    ["Brimstone", 2, 4], ["Smelter", 1, 4], ["Tongs", 1, 4], ["Sconce", 1, 4],
    ["Night", 1, 4], ["Star", 0, 4], ["Comet", 1, 4], ["Zenith", 2, 4],
    ["Nadir", 2, 4], ["Polar", 2, 4], ["Boreal", 1, 4], ["Winter", 1, 4],
    ["Snow", 1, 4], ["Ice", 1, 4], ["Frost", 1, 4], ["Rime", 1, 4],
    ["Glacier", 2, 4], ["Firn", 2, 4], ["Avalanche", 2, 4], ["Granite", 1, 4],
    ["Basalt", 1, 4], ["Gneiss", 1, 4], ["Obsidian", 2, 4], ["Porphyry", 1, 4],
    ["Dolomite", 1, 4], ["Mica", 1, 4], ["Diamond", 1, 4], ["Sapphire", 0, 4],
    ["Emerald", 0, 4], ["Amethyst", 0, 4], ["Zircon", 1, 4], ["Abyss", 2, 4],
    ["Crypt", 2, 4], ["Spire", 1, 4], ["Pinnacle", 1, 4], ["Monolith", 2, 4],
    ["Obelisk", 1, 4], ["Rune", 1, 4], ["Oracle", 1, 4], ["Aether", 1, 4],
    ["Aurora", 1, 4], ["Solstice", 1, 4], ["Pole", 2, 4], ["Vortex", 2, 4],
    ["Condor", 2, 4], ["Tundra", 2, 4], ["Steppe", 1, 4], ["Meteor", 2, 4],
    ["Cosmos", 2, 4], ["Halo", 1, 4], ["Quartzite", 1, 4], ["Tourmaline", 1, 4],
    ["Lapis", 0, 4], ["Iceberg", 2, 4], ["Icicle", 1, 4], ["Snowdrift", 1, 4],
    ["Orbit", 2, 4], ["Apex", 2, 4], ["Bastion", 2, 4], ["Sceptre", 1, 4],
    ["Relic", 1, 4], ["Enigma", 1, 4], ["Cipher", 2, 4], ["Midwinter", 2, 4],
    ["Iceage", 2, 4], ["Crescent", 0, 4], ["Nova", 2, 4], ["Vesper", 1, 4],
    ["Alpenglow", 1, 4], ["Starlight", 0, 4], ["Moonstone", 0, 4], ["Sunstone", 0, 4],
    ["Pulsar", 2, 4], ["Moonbeam", 0, 4], ["Hoarfrost", 1, 4], ["Snowline", 2, 4],
  ],
  // [word, minBand, maxBand]
  landmarks: [
    ["Lake", 0, 4], ["Brook", 0, 4], ["River", 0, 4], ["Stream", 0, 4],
    ["Pond", 0, 3], ["Pool", 0, 3], ["Spring", 0, 4], ["Ford", 0, 4],
    ["Bay", 0, 4], ["Sound", 0, 4], ["Fjord", 0, 4], ["Harbour", 0, 4],
    ["Shore", 0, 4], ["Beach", 0, 4], ["Coast", 0, 4], ["Island", 0, 4],
    ["Isle", 0, 4], ["Reef", 0, 4], ["Cape", 0, 4], ["Cascade", 0, 4],
    ["Falls", 0, 4], ["Rapids", 0, 4], ["Channel", 0, 4], ["Canal", 0, 4],
    ["Weir", 0, 4], ["Pier", 0, 4], ["Dyke", 0, 4], ["Swell", 0, 4],
    ["Estuary", 0, 4], ["Basin", 0, 4], ["Quay", 0, 4], ["Dock", 0, 4],
    ["Lock", 0, 4], ["Cove", 0, 4], ["Shoal", 0, 4], ["Strait", 1, 4],
    ["Eddy", 0, 4], ["Rill", 0, 3], ["Water", 0, 4], ["Depths", 1, 4],
    ["Spit", 0, 4], ["Delta", 0, 4], ["Meadow", 0, 3], ["Pasture", 0, 3],
    ["Field", 0, 4], ["Acre", 0, 3], ["Green", 0, 3], ["Lea", 0, 3],
    ["Garden", 0, 3], ["Grove", 0, 4], ["Wood", 0, 4], ["Forest", 0, 4],
    ["Clearing", 0, 4], ["Heath", 0, 4], ["Fen", 0, 4], ["Dune", 0, 4],
    ["Valley", 0, 4], ["Vale", 0, 4], ["Hollow", 0, 4], ["Kettle", 0, 4],
    ["Dip", 0, 4], ["Hill", 0, 4], ["Knoll", 0, 4], ["Slope", 0, 4],
    ["Rock", 0, 4], ["Stone", 0, 4], ["Bluff", 0, 4], ["Ledge", 0, 4],
    ["Ridge", 0, 4], ["Crest", 0, 4], ["Col", 0, 4], ["Pass", 0, 4],
    ["Peak", 0, 4], ["Summit", 0, 4], ["Wall", 0, 4], ["Horn", 0, 4],
    ["Gorge", 0, 4], ["Ravine", 0, 4], ["Cave", 0, 4], ["Grotto", 0, 4],
    ["Cirque", 1, 4], ["Path", 0, 4], ["Lane", 0, 4], ["Trail", 0, 4],
    ["Bridge", 0, 4], ["Dam", 0, 4], ["Bend", 0, 4], ["Rim", 0, 4],
    ["Track", 0, 4], ["Hem", 0, 4], ["Expanse", 0, 4], ["Terrace", 0, 4],
    ["Plateau", 0, 4], ["Crag", 1, 4], ["Boulder", 0, 4], ["Saddle", 0, 4],
    ["Gap", 1, 4], ["Notch", 0, 4], ["Cleft", 1, 4], ["Chute", 1, 4],
    ["Mound", 0, 4], ["Rise", 0, 4], ["Plain", 0, 4], ["Glade", 0, 4],
    ["Thicket", 0, 4], ["Copse", 0, 4], ["Gate", 0, 4], ["Portal", 0, 4],
    ["Arch", 0, 4], ["Tower", 0, 4], ["Lookout", 0, 4], ["Fort", 0, 4],
    ["Castle", 0, 4], ["Keep", 0, 4], ["Court", 0, 4], ["House", 0, 4],
    ["Hut", 0, 4], ["Village", 0, 4], ["Hamlet", 0, 4], ["Market", 0, 4],
    ["Square", 0, 4], ["Mill", 0, 4], ["Well", 0, 4], ["Fountain", 0, 4],
    ["Bulwark", 0, 4], ["Masonry", 0, 4], ["Steps", 0, 4], ["Roof", 0, 4],
    ["Gable", 0, 4], ["Pillar", 0, 4], ["Column", 0, 4], ["Dome", 0, 4],
    ["Hall", 0, 4], ["Chamber", 0, 4], ["Vault", 0, 4], ["Chapel", 0, 4],
    ["Abbey", 0, 4], ["Cloister", 0, 4], ["Shrine", 0, 4], ["Altar", 0, 4],
    ["Rest", 0, 4], ["View", 0, 4], ["Cross", 0, 4], ["Cairn", 0, 4],
    ["Arbour", 0, 3], ["Throne", 0, 4], ["Room", 0, 4], ["Cellar", 0, 4],
    ["Parapet", 0, 4], ["Seat", 0, 4], ["Lodge", 0, 4], ["Barn", 0, 3],
    ["Stable", 0, 3], ["Inn", 0, 4], ["Manor", 0, 4], ["Town", 0, 4],
    ["Alley", 0, 4], ["Street", 0, 4], ["Crossroad", 0, 4], ["Post", 0, 4],
    ["Fence", 0, 3], ["Hedge", 0, 3], ["Window", 0, 4], ["Door", 0, 4],
    ["Threshold", 0, 4], ["Beam", 0, 4], ["Rafter", 0, 4], ["Balcony", 0, 4],
    ["Sanctuary", 0, 4], ["Refuge", 0, 4], ["Light", 0, 4], ["Glow", 0, 4],
    ["Gleam", 0, 4], ["Ray", 0, 4], ["Breath", 0, 4], ["Drop", 0, 4],
    ["Veil", 0, 4], ["Leaf", 0, 4], ["Branch", 0, 4], ["Bough", 0, 4],
    ["Root", 0, 4], ["Bud", 0, 3], ["Bloom", 0, 3], ["Thorn", 0, 4],
    ["Wreath", 0, 4], ["Feather", 0, 4], ["Nest", 0, 3], ["Eyrie", 0, 4],
    ["Mirror", 0, 4], ["Bell", 0, 4], ["Harp", 0, 4], ["Flute", 0, 4],
    ["Song", 0, 4], ["Chime", 0, 4], ["Dream", 0, 4], ["Crown", 0, 4],
    ["Ring", 0, 4], ["Seal", 0, 4], ["Coin", 0, 4], ["Map", 0, 4],
    ["Compass", 0, 4], ["Lantern", 0, 4], ["Candle", 0, 4], ["Torch", 0, 4],
    ["Lamp", 0, 4], ["Bowl", 0, 4], ["Chalice", 0, 4], ["Book", 0, 4],
    ["Circle", 0, 4], ["Wheel", 0, 4], ["Clock", 0, 4], ["Arrow", 0, 4],
    ["Blade", 0, 4], ["Chain", 0, 4], ["Ship", 0, 4], ["Boat", 0, 4],
    ["Sail", 0, 4], ["Anchor", 0, 4], ["Moon", 0, 4], ["Wind", 0, 4],
    ["Shield", 0, 4], ["Helm", 0, 4], ["Heart", 0, 4], ["Core", 0, 4],
    ["Thread", 0, 4], ["Prism", 0, 4], ["Scroll", 0, 4], ["Tablet", 0, 4],
    ["Key", 0, 4], ["Sword", 1, 4], ["Fife", 0, 3], ["Drum", 0, 4],
    ["Banner", 0, 4], ["Flag", 0, 4], ["Mast", 0, 4], ["Skiff", 0, 4],
    ["Sign", 0, 4], ["Voice", 0, 4],
  ],
};
// A puzzle's name; the second of a name in the library is "II" (library.names).
export function puzzleName(id, ordinal = 1, band = 0) {
  const bi = Math.max(0, Math.min(NAMES.adjs.length - 1, band));
  const adjs = NAMES.adjs[bi];
  const nouns = NAMES.nouns.filter(([, lo, hi]) => bi >= lo && bi <= hi);
  const landmarks = NAMES.landmarks.filter(([, lo, hi]) => bi >= lo && bi <= hi);
  const [a, n, l] = nameParts(id, adjs.length, nouns.length, landmarks.length);
  return `${adjs[a]} ${nouns[n][0]} ${landmarks[l][0]}${ordinal > 1 ? ` ${roman(ordinal)}` : ""}`;
}

// What the drawing of a puzzle's solve cannot show (strip.solveDrawing,
// D128): why the engine stops, or, beside the other puzzles of its level, how
// easy its steps are to find (reading.spotting); null when neither applies.
export function difficulty(rating, ceiling, spot = null) {
  const kind = outcome(rating);
  if (kind === "above") return `Harder than level ${ceiling}, past what the app rates.`;
  if (kind === "beyond") return "No single-level step finishes it. In Analyse you can continue with two-level assumptions.";
  return { easier: "Its steps are easier to spot than most at this level.", harder: "Its steps are harder to spot than most at this level." }[spot] ?? null;
}

// The Sudoku of the day and its calendar.
export const CALENDAR = {
  label: "Calendar",
  title: "Daily Sudoku",
  solved: "solved",
  started: "begun",
  another: "Another leaf for today",
  grades: ["Easy", "Medium", "Hard"],
  printed(time) {
    const part = options => new Date(time).toLocaleDateString("en-GB", options);
    return { weekday: part({ weekday: "long" }), day: new Date(time).getDate(), month: part({ month: "long" }) };
  },
};
puzzleName.leaf = date => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

export const SOLVE = {
  notes: "Notes",
  restartQuestion: "Start over?",
  restartMessage: "This clears your digits and notes. Undo brings them back while this page stays open.",
  keys: { arrows: "Arrows", click: "Click" },
  shortcuts: {
    write: "use the selected tool",
    move: "move", more: "select more", place: "place", corner: "corner note, or remove", centre: "centre note",
    ask: "ask why", erase: "erase", hint: "hint", candidates: "candidates or notes", close: "close, then deselect", undo: "undo",
  },
  title: "Solve",
  failed: "Solve can't start",
  time: "Time",
  showTime: "Show the time",
  hideTime: "Hide the time",
  unknown: why => `Its level is not known: ${why}`,
  several: "This puzzle has several solutions: no step can finish it, and mistakes cannot be checked.",
  none: "This puzzle has no solution.",
  note: (mode, d) => `${mode === "corner" ? "Corner" : "Centre"} note ${d}`,
  askKey: (d, cell) => `Ask why ${d} does or doesn't go in ${cell}`,
  place: d => `Place ${d}`,
  giveBack: d => `Give back ${d}`,
  crossOut: "Cross out",
  allNine: d => `All nine ${d}s written`,
  remove: d => `Remove ${d}`,
  undo: "Undo",
  redo: "Redo",
  erase: "Erase",
  candidates: "Candidates",
  strict: "Strict",
  strictAbout: "Say after each move whether it was one of the easiest steps",
  check: "Check",
  checkAbout: "Check the digits against the solution",
  mistakes: n => (n ? plural(n, "mistake") : "No mistakes"),
  checked: n => `Check: ${n ? plural(n, "mistake") : "no mistakes"}`,
  showMistake: "Show the mistake",
  rollUp: "Roll up",
  probe: (d, cell) => `${d} in ${cell}?`,
  whyIs: (d, cell) => `Why is ${cell} a ${d}?`,
  whyNot: (d, cell) => `Why not ${d} in ${cell}?`,
  checking: "Checking the move…",
  wrong: "Wrong, by the solution.",
  easiest: idea => `${idea}, one of the easiest steps here`,
  notFound: "Not a step this app finds here. ",
  notEasiest: "There were easier steps here. ",
  askWhy: "Ask why",
  close: "Close",
  wrongDigit: "A digit on the board is wrong.",
  looking: "Looking for the easiest step…",
  lookingAsk: "Looking…",
  proves: stopped => (stopped ? "A step proves it. Stopped looking for a simpler one." : "A step proves it. Looking for a simpler one…"),
  notYet: stopped => (stopped ? "Stopped before a step was found." : "Looking for the simplest step that proves it…"),
  showStep: "Show the step",
  hideStep: "Hide the step",
  stopSearching: "Stop searching",
  oneCell: "A digit goes in one cell; notes go in several.",
  leavesOut: "This leaves out the wrong digit.",
  another: level => (level ? `Another level ${level} puzzle` : "Another puzzle"),
  // The writing desk's finished page: the date it was solved, and what follows.
  finished: "Solved",
  dated: time => `on ${new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`,
  next: "Next puzzle",
  shelf: level => `All level ${level} puzzles`,
  restart: "Start over",
};


// Knackpunkte (views/knackpunkte.js).
export const KNACKPUNKTE = {
  title: "Cruxes",
  board: "Crux",
  missing: "The positions are missing.",
  cannotStart: "Cruxes can't start",
  landscape: "Cruxes need the whole desk. Turn the device to landscape or make the window larger.",
  rank: "Rank",
  elo: "Elo",
  highest: "Highest rank",
  toNext: (points, rank) => `${points} to rank ${rank}`,
  standing: (rank, rating, next) => `Rank ${rank}, ${rating} Elo. ${next}`,
  rules: "Three cells are framed. In one of them, the next step places or removes a digit.",
  scoring: "Find the easiest step. A mistake costs Elo. Take all the time you like.",
  begin: "Begin",
  loading: "Setting up the position…",
  failed: "The position could not be loaded.",
  retry: "Try again",
  phrase: fact => `${fact.value ? "place" : "remove"} ${fact.digit} in ${cellName(fact.cell)}`,
  strikes: d => `Remove ${d}`,
  answer: "Answer",
  checking: "Checking…",
  decided: "That is already on the board.",
  another: "True! But there is an easier step.",
  again: "Please answer once more.",
  give: "Give up",
  giveTitle: "Give up this crux?",
  giveText: "It costs Elo. Then you can read the solution.",
  giveYes: "Yes, give up",
  keepOn: "Keep playing",
  found: "Found!",
  newRank: "New rank!",
  missed: "Not quite",
  gaveUp: "Given up",
  right: fact => (fact.value ? `${cellName(fact.cell)} is ${fact.digit}.` : `${cellName(fact.cell)} can't be ${fact.digit}.`),
  wrong: fact => (fact.value ? `${cellName(fact.cell)} can't be ${fact.digit}.` : `${cellName(fact.cell)} has to be ${fact.digit}.`),
  shown: "The solution shows you the step.",
  proof: "Read the proof",
  solution: "Read the solution",
  back: "‹ Back",
  next: "Next position",
  book: "To the book",
  keys: { digit: "choose a digit", strike: "place or remove" },
};

// The app bar, the puzzle dialog and the screens' titles (index.html, main.js).
export const APP = {
  name: "Sudoku Reasoner",
  home: "Sudoku Reasoner, home",
  modes: { label: "Mode", page: "This page", daily: "Today", book: "Book", puzzles: "Puzzles", solve: "Solve", knackpunkte: "Cruxes", analyse: "Analyse" },
  keys: "Keyboard shortcuts",
  settings: "Settings",
  open: "Open a puzzle",
  openWide: "Open a puzzle…",
  openNarrow: "Open…",
  openAbout: "Paste or type the 81 cells, row by row, with 0 or . for an empty cell.",
  cancel: "Cancel",
  openButton: "Open",
  cells: n => `${n} of 81 cells`,
  pages: (at, total) => `Page ${at} of ${total}`,
  pagePrevious: "Previous page",
  pageNext: "Next page",
  menu: "Menu",
};

// What goes wrong on the way to the engine or the browser's store (engine.js,
// store.js). The engine's own refusals stay its words (D81).
export const ENGINE = {
  unreachable: "The engine is not reachable. Is the app still running?",
  refused: status => `The engine refused the request (${status}).`,
  brokeOff: "The engine's answer broke off.",
  stopped: why => `The engine stopped: ${why || "the worker failed"}.`,
  start: why => `The engine could not start: ${why}`,
  store: "The browser's store could not be read.",
};
