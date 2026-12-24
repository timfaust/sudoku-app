// The app's words in German (D81): every name text.js lists, as a constant or
// a function of what it says with German grammar (cases, plurals, word order),
// never English pieces. The player is addressed with "du"; actions on buttons
// are infinitives ("8 in H4 setzen"). Houses are Zeile, Spalte and Block; cell
// names stay A1.

import { ROWS, cellName } from "../geometry.js";
import { countingPattern, essential, factPhrase, failing, headlineGroups, keyIdeas, lockedBase, nameParts, outcome, roman, sentence, stepPlace, survivor, threads, trunk } from "../reading.js";

function joinNatural(items, word = "und") {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const capital = s => s && `${s[0].toUpperCase()}${s.slice(1)}`;

const NUMBER = ["kein", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"];
const count = n => NUMBER[n] ?? String(n);

// The four ideas (APP_CONCEPT.md), in reading.IDEA_ORDER.
export const IDEAS = {
  single: {
    name: "Nur eine Möglichkeit",
    hint: "Suche eine Zelle mit nur einem Kandidaten oder eine Ziffer mit nur einem Platz in einer Zeile, Spalte oder einem Block.",
    about: "Jede Zelle enthält eine Ziffer, und jede Zeile, Spalte und jeder Block enthält jede Ziffer genau einmal. " +
      "Hat eine Zelle nur noch einen Kandidaten oder eine Ziffer in einer Zeile, Spalte oder einem Block nur noch " +
      "einen Platz, ist diese Möglichkeit die Lösung.",
  },
  count: {
    name: "Abzählen",
    hint: "Suche Ziffern, die genau so viele Plätze füllen müssen, wie sie haben.",
    about: "Können ein paar Zellen nur so viele Ziffern aufnehmen, wie es Zellen sind, müssen diese Ziffern sie " +
      "füllen und stehen nirgends sonst in der Einheit. Das geht auch andersherum, und für eine Ziffer über Zeilen " +
      "und Spalten hinweg: Zähle die Möglichkeiten und streiche, wofür sie keinen Platz lassen.",
  },
  cases: {
    name: "Egal, was du wählst",
    hint: "Suche eine Wahl, bei der jede Möglichkeit zum selben Ergebnis führt.",
    about: "Nimm eine Zelle oder eine Einheit mit nur wenigen Möglichkeiten und verfolge jede davon. Führt jede " +
      "zum selben Ergebnis, gilt es, welche auch immer stimmt, ohne dass du weißt, welche.",
  },
  fail: {
    name: "Annehmen und scheitern",
    hint: "Suche einen Kandidaten, der schnell zu einem Widerspruch führen würde.",
    about: "Nimm an, ein Kandidat stimmt, und verfolge, was daraus folgt, immer eine einzige Möglichkeit nach der " +
      "anderen. Bleibt einer Zelle kein Kandidat mehr oder einer Ziffer kein Platz in einer Einheit, war die " +
      "Annahme falsch, und der Kandidat fällt weg.",
  },
};

// An idea's name inside a sentence.
const named = idea => `„${IDEAS[idea].name}“`;

// A technique name a learner may know (D46), as German solvers name it: the
// subsets in German (Einer, Paar, Dreier- and Vierergruppe), the intersections
// by their usual English names (Pointing, Claiming), X-Wing in English and the
// larger fish in German (Schwertfisch, Qualle).
export function shapeName(move) {
  if (move.kind === "single") return move.source.kind === "cell" ? "Nackter Einer" : "Versteckter Einer";
  if (move.kind !== "cover") return null;
  const k = move.bases.length;
  const base = move.bases[0].kind;
  const cover = move.covers[0].kind;
  const subset = [null, ["Nackter Einer", "Versteckter Einer"], ["Nacktes Paar", "Verstecktes Paar"],
    ["Nackte Dreiergruppe", "Versteckte Dreiergruppe"], ["Nackte Vierergruppe", "Versteckte Vierergruppe"]][k];
  if (base === "cell") return subset?.[0] ?? null;
  if (cover === "cell") return subset?.[1] ?? null;
  if (base === "box") return "Pointing";
  if (cover === "box") return "Claiming";
  return ["", "", "X-Wing", "Schwertfisch", "Qualle"][k] ?? null;
}

// The conclusions as what to do ("5 aus E3 und F3 streichen; 8 in H4 setzen").
export function headline(move) {
  return headlineGroups(move).map(({ value, digits, cells }) => {
    const what = joinNatural(digits.map(String));
    const where = joinNatural(cells.map(cellName));
    return value ? `${what} in ${where} setzen` : `${what} aus ${where} streichen`;
  }).join("; ");
}

// The name of the button that applies a step.
export function applyLabel(move) {
  const facts = essential(move.conclusions);
  const text = headline(move);
  if (facts.length === 1 || text.length <= 32) return text;
  if (facts.every(f => !f.value && f.digit === facts[0].digit)) {
    return `Die ${facts[0].digit} aus ${facts.length} Zellen streichen`;
  }
  return facts.every(f => !f.value) ? `Diese ${facts.length} Kandidaten streichen` : `Diese ${facts.length} Änderungen vornehmen`;
}

// A house by name: "Zeile C", "Spalte 5", "Block 3"; a cell by its own.
function houseName(constraint) {
  switch (constraint.kind) {
    case "cell": return cellName(constraint.index);
    case "row": return `Zeile ${ROWS[constraint.index]}`;
    case "column": return `Spalte ${constraint.index + 1}`;
    default: return `Block ${constraint.index + 1}`;
  }
}

// Houses in the plural: nominative and dative.
const HOUSES = { row: ["Zeilen", "Zeilen"], column: ["Spalten", "Spalten"], box: ["Blöcke", "Blöcken"] };
const houseIndex = c => (c.kind === "row" ? ROWS[c.index] : String(c.index + 1));

// Several houses of one kind under one name, with the plural's article in the
// case asked ("den Zeilen C, E und F" in the dative), else each by name.
function housesName(constraints, article = "den") {
  const kind = constraints[0].kind;
  if (constraints.length < 2 || kind === "cell" || constraints.some(c => c.kind !== kind)) return joinNatural(constraints.map(houseName));
  return `${article} ${HOUSES[kind][article === "den" ? 1 : 0]} ${joinNatural(constraints.map(houseIndex))}`;
}

const constraintLabel = c => (c.kind === "cell" ? cellName(c.index) : `${c.digit} in ${houseName(c)}`);

// "5 in den Spalten 1 und 2", "1, 7 und 9 in Zeile C", "C4 und C5".
function constraintsLabel(list) {
  if (list[0].kind !== "cell" && list.every(c => c.digit === list[0].digit)) return `${list[0].digit} in ${housesName(list)}`;
  if (list[0].kind !== "cell" && list.every(c => c.kind === list[0].kind && c.index === list[0].index)) {
    return `${joinNatural(list.map(c => String(c.digit)))} in ${houseName(list[0])}`;
  }
  return joinNatural(list.map(constraintLabel));
}

const options = (source, facts) => joinNatural(
  facts.map(f => (source.kind === "cell" ? String(f.digit) : cellName(f.cell))), "oder");

// A refutation's chain fits in one sentence up to this many forced steps.
const SPELLED = 5;

// What a failing case leads to: "A1 = 7, C1 = 4 und A2 hat keinen Kandidaten mehr".
const failure = branch => joinNatural([...branch.steps.map(s => factPhrase(s.fact)), witnessClause(branch.witness)]);
const nestedCount = branch => branch.steps.filter(s => s.branches).length;

export function question(source) {
  return source.kind === "cell"
    ? `Was kann in ${cellName(source.index)} stehen?`
    : `Wo kann die ${source.digit} in ${houseName(source)} stehen?`;
}

export function explanation(move) {
  if (move.kind === "single") {
    const fact = move.conclusions[0];
    return move.source.kind === "cell"
      ? { claim: `Nur die ${fact.digit} kann in ${cellName(fact.cell)} stehen.`, reason: "Jede andere Ziffer ist dort schon ausgeschlossen." }
      : { claim: `${cellName(fact.cell)} ist der einzige Platz für die ${fact.digit} in ${houseName(move.source)}.`,
          reason: "Jede andere Zelle dieser Einheit ist für sie ausgeschlossen." };
  }
  if (move.kind === "cover") return coverExplanation(move);
  if (move.kind === "map") {
    return {
      claim: `${question(move.source)} ${options(move.source, move.choices)}.`,
      reason: "Folge jeder Möglichkeit entlang der Pfeile: Jede erreicht das Ergebnis, also gilt es, welche auch immer stimmt.",
    };
  }
  if (move.source === null) {
    const { assumption: z, steps } = move.branches[0];
    const nested = nestedCount(move.branches[0]);
    const forkAt = steps.findIndex(s => s.branches);
    const so = `Also kann ${cellName(z.cell)} nicht ${z.digit} sein.`;
    return {
      claim: `Angenommen, ${factPhrase(z)}.`,
      reason: nested === 1
        ? `${forkAt ? `Nach ${plural(forkAt, "erzwungenem Schritt", "erzwungenen Schritten")} teilt` : "Hier teilt"} sich der Weg und beide Zweige scheitern. ${so}`
        : nested
          ? `Das braucht ${count(steps.length)} Schritte (mit ${plural(nested, "Nebenannahme", "Nebenannahmen")}) und endet in einem Widerspruch. ${so}`
          : steps.length <= SPELLED
            ? `Dann: ${failure(move.branches[0])}. ${so}`
            : `Das erzwingt ${count(steps.length)} Schritte und endet in einem Widerspruch. ${so}`,
    };
  }
  const left = survivor(move);
  const failing = move.branches.filter(b => b.contradiction);
  if (left && failing.length <= 2 && failing.every(b => b.steps.length <= SPELLED && !nestedCount(b))) {
    const ifs = failing.map(b => `Bei ${factPhrase(b.assumption)}: ${failure(b)}.`);
    return {
      claim: `${question(move.source)} ${options(move.source, move.branches.map(b => b.assumption))}.`,
      reason: `${ifs.join(" ")} Also gilt ${factPhrase(left.assumption)}.`,
    };
  }
  return {
    claim: `${question(move.source)} ${options(move.source, move.branches.map(b => b.assumption))}.`,
    reason: "Probiere jede Möglichkeit: Jede, die nicht scheitert, führt zum Ergebnis, also gilt es, welche auch immer stimmt.",
  };
}

function coverExplanation(move) {
  const k = move.bases.length;
  const baseList = constraintsLabel(move.bases);
  const coverList = constraintsLabel(move.covers);
  const countLine = k === 1
    ? `Abzählen: Die Basis (${baseList}) enthält genau einen wahren Kandidaten, und alle ihre Kandidaten liegen in ` +
      `der Abdeckung (${coverList}), die nur einen enthält. Also sind die übrigen Kandidaten der Abdeckung falsch.`
    : `Abzählen: Die ${count(k)} Basen (${baseList}) enthalten je genau einen wahren Kandidaten, und alle ihre ` +
      `Kandidaten liegen in ${count(k)} Abdeckungen (${coverList}), die je einen enthalten. Also füllen die Basen ` +
      "die Abdeckungen, und deren übrige Kandidaten sind falsch.";
  if (move.bases[0].kind === "cell" || move.covers[0].kind === "cell") {
    const hidden = move.covers[0].kind === "cell";
    const cells = (hidden ? move.covers : move.bases).map(c => cellName(c.index));
    const houses = hidden ? move.bases : move.covers;
    const digits = [...new Set(houses.map(h => h.digit))].sort((a, b) => a - b);
    const house = houseName(houses[0]);
    const what = digits.length === 1 ? `kann die ${digits[0]}` : `können ${joinNatural(digits.map(String))}`;
    return hidden
      ? { claim: `In ${house} ${what} nur in ${joinNatural(cells)} stehen.`,
          reason: "Diese Zellen müssen diese Ziffern enthalten, also fallen ihre anderen Kandidaten weg.", count: countLine }
      : { claim: `${joinNatural(cells)} ${cells.length === 1 ? "kann" : "können"} nur ${joinNatural(digits.map(String))} enthalten.`,
          reason: `Diese Ziffern müssen diese Zellen füllen, also können sie nirgends sonst in ${house} stehen.`, count: countLine };
  }
  const digit = move.bases[0].digit;
  const bases = housesName(move.bases);
  const covers = housesName(move.covers);
  return {
    claim: `In ${bases} kann die ${digit} nur in ${covers} stehen.`,
    reason: k === 1
      ? `Also ist die ${digit} in ${covers} die aus ${bases}, und die ${digit} steht dort nirgends sonst.`
      : `Also bekommen ${housesName(move.covers, "die")} ihre ${digit} aus ${bases}, und die ${digit} steht dort nirgends sonst.`,
    count: countLine,
  };
}

export function stepPhrase(step) {
  if (step.branches) {
    if (step.source === null) {
      const inner = step.branches[0];
      const n = inner.steps.length;
      return n
        ? `${factPhrase(step.fact)}: Die Annahme ${factPhrase(inner.assumption)} scheitert in ${plural(n, "Schritt", "Schritten")}.`
        : `${factPhrase(step.fact)}: Die Annahme ${factPhrase(inner.assumption)} scheitert sofort.`;
    }
    return `${factPhrase(step.fact)}: aus den Möglichkeiten in ${houseName(step.source)}.`;
  }
  return step.source.kind === "cell"
    ? `${factPhrase(step.fact)}: letzter Kandidat.`
    : `${factPhrase(step.fact)}: letzter Platz in ${houseName(step.source)}.`;
}

const witnessClause = witness => (witness.kind === "cell"
  ? `${cellName(witness.index)} hat keinen Kandidaten mehr`
  : `die ${witness.digit} hat keinen Platz mehr in ${houseName(witness)}`);

export const witnessPhrase = witness => `${capital(witnessClause(witness))}.`;

// Effort in words: what following the step makes you hold, follow and watch.
export function effortWords(effort) {
  const watch = effort.focus === 1 ? "eine Einheit oder Ziffer" : `${count(effort.focus)} Einheiten oder Ziffern`;
  return `Du behältst ${plural(effort.work, "Tatsache", "Tatsachen")} im Kopf, folgst einer Kette von ` +
    `${plural(effort.span, "Schritt", "Schritten")} und achtest auf ${watch}.`;
}

export const SEARCH = "Die Blicke, die es im Schnitt braucht, um einen ersten Schritt zu finden, wenn du Stellen " +
  "in beliebiger Reihenfolge liest. Eine Stelle ist eine Zelle oder eine Ziffer in einer Zeile, Spalte oder einem Block.";


// The hint ladder (D44): 1 the idea, 2 where, 3 what, 4 the step.
const REGION = {
  digit: r => `die Ziffer ${r.digit}`,
  band: r => `die ${r.digit} in den ${["oberen", "mittleren", "unteren"][r.index]} drei Zeilen`,
  stack: r => `die ${r.digit} in den ${["linken", "mittleren", "rechten"][r.index]} drei Spalten`,
};

export function regionName(region) {
  return (REGION[region.kind] ?? houseName)(region);
}

// Several houses of one kind as the words name them together, in either case
// and without the article ("Blöcke 1 und 2", "Blöcken 1 und 2").
export const pluralNames = houses => [...new Set(HOUSES[houses[0].kind].map(word => `${word} ${joinNatural(houses.map(houseIndex))}`))];

export const NEXT_RUNG = ["Tipp", "Wo suchen", "Was suchen", "Schritt zeigen"];

export const SCROLL = {
  right: "Bis hierhin ist alles richtig.",
  none: "Für diesen Stand gibt es keine Lösung.",
  several: "Das Rätsel hat mehrere Lösungen.",
  wrong: n => n === 1 ? "Ein Eintrag ist falsch." : `${n} Einträge sind falsch.`,
  reveal: n => n === 1 ? SOLVE.showMistake : "Fehler zeigen",
  mistake: f => f.value ? `In ${cellName(f.cell)} ist die ${f.digit} falsch.` : `In ${cellName(f.cell)} wurde die ${f.digit} zu Unrecht gestrichen.`,
  cases: n => `${capital(count(n))} Fälle ansehen`,
  back: "Zurück zur Erklärung",
  anotherHint: "Anderer Tipp",
  forCell: cell => `Für ${cellName(cell)}`,
  lookIn: cell => `In ${cellName(cell)} suchen`,
  allMoves: "Beliebiger Schritt",
  localNone: cell => `In ${cellName(cell)} lässt sich direkt noch nichts beweisen.`,
  localLimited: cell => `In ${cellName(cell)} gibt es gerade keinen Schritt auf diesem Niveau.`,
};

const countingHints = {
  pointing: "Suche in einem Block nach einer Ziffer, die nur in eine einzige Zeile oder Spalte passt.",
  claiming: "Suche in einer Zeile oder Spalte nach einer Ziffer, für die alle möglichen Felder im selben Block liegen.",
  naked: "Suche Felder, für die zusammen nur so viele Ziffern infrage kommen, wie es Felder sind.",
  hidden: "Suche Ziffern, die sich nur auf wenige Felder verteilen können. Sind es genauso viele Felder wie Ziffern?",
  rows: "Vergleiche die möglichen Plätze einer Ziffer in mehreren Zeilen. Auf wie viele Spalten verteilen sie sich?",
  columns: "Vergleiche die möglichen Plätze einer Ziffer in mehreren Spalten. Auf wie viele Zeilen verteilen sie sich?",
};

// Rung 3, what to look for, asked about what the board marks: a cover's bases,
// a single's house or cell, a refutation's assumption, a split's options or
// a map's arrows.
function lookFor({ kind, source, bases, branches, blockers }) {
  if (kind === "cover" && bases[0].kind === "cell") {
    return [`Was kann in ${joinNatural(bases.map(b => cellName(b.index)))} stehen?`, "Vergleiche die markierten Ziffern."];
  }
  if (kind === "cover") {
    const digits = [...new Set(bases.map(b => b.digit))];
    const where = digits.length > 1 ? houseName(bases[0]) : housesName(bases);
    return [digits.length > 1 ? `Wo können die ${joinNatural(digits.map(String))} in ${where} stehen?` : `Wo kann die ${digits[0]} in ${where} stehen?`,
      "Vergleiche die markierten Felder."];
  }
  if (!source) {
    const { cell, digit } = branches[0].assumption;
    return [`Was wäre mit einer ${digit} in ${cellName(cell)}?`, "Setze sie in Gedanken und schau, was passiert."];
  }
  if (blockers?.length) return [question(source), blockers.length === 1
    ? "Welche Felder schließt die eingekreiste Ziffer aus?" : "Welche Felder schließen die eingekreisten Ziffern aus?"];
  if (kind === "single") return [question(source), source.kind === "cell" ? "Prüfe jede Ziffer von 1 bis 9." : "Prüfe jedes freie Feld."];
  return [question(source), kind === "map" ? "Folge den Pfeilen von jeder Möglichkeit." : "Probiere jede markierte Möglichkeit aus."];
}

// The first line is the heading. Places come from the board's option marks.
export function scrollText(move, rung, places = []) {
  if (rung === 1) return [NEXT_RUNG[0], move.kind === "cover" ? countingHints[countingPattern(move)] : hintLine(move, 1)];
  if (rung === 2) {
    const place = stepPlace(move);
    const where = place ? housesName(place, "die") : move.focus[0].map(regionName).join(" und ");
    const lone = place?.length === 1 && place[0].kind === "cell";
    return [`Blick auf ${where}`, lone ? "Schau dir das markierte Feld mit seiner Zeile, seiner Spalte und seinem Block an."
      : "Schau dir die freien Felder im markierten Bereich an."];
  }
  if (rung === 3) return lookFor(move);
  return answer(move, places);
}

// A fact inside a case: "5 in H7", "keine 7 in A4".
// Spaces inside a fact never break.
const caseFact = f => (f.value ? `${f.digit}\u00a0in\u00a0${cellName(f.cell)}` : `keine\u00a0${f.digit}\u00a0in\u00a0${cellName(f.cell)}`);

// A map's result in the same short form, the end of each of its rows.
function mapEnd(move) {
  const facts = essential(move.conclusions);
  if (facts.length === 1) return caseFact(facts[0]);
  const cells = joinNatural([...new Set(facts.map(f => cellName(f.cell)))]);
  const digits = joinNatural([...new Set(facts.map(f => String(f.digit)))]).replaceAll(" ", "\u00a0");
  return `${facts[0].value ? "" : "keine\u00a0"}${digits} in ${cells}`;
}

// One case of a split, map or refutation as a row: its chain of facts (the
// middle shortened past two steps) and how it ends.
function caseRow(move, branch, i) {
  const facts = [branch.assumption, ...branch.steps.map(s => s.fact)];
  const shown = facts.length > 3 ? [facts[0], facts[1], "…", facts.at(-1)] : facts;
  const row = { n: move.branches.length > 1 ? i + 1 : null, chain: shown.map(f => (f === "…" ? f : caseFact(f))).join(" → ") };
  const { witness } = branch;
  if (branch.contradiction) {
    return { ...row, fail: true, end: witness.kind === "cell" ? `${houseName(witness)} ohne Ziffer` : `${houseName(witness)} ohne ${witness.digit}` };
  }
  if (move.kind === "map") return { ...row, chain: `${row.chain} → ${mapEnd(move)}` };
  return row;
}

// A refutation's thread as a row, numbered as its end on the board: the facts
// of each layer together ("4 in A4 und C8"), then the option it takes away.
const layerFacts = fs => (fs.length > 1 && fs.every(f => f.value === fs[0].value && f.digit === fs[0].digit)
  ? `${fs[0].value ? "" : "keine\u00a0"}${fs[0].digit}\u00a0in\u00a0${joinNatural(fs.map(f => cellName(f.cell)))}`
  : fs.map(caseFact).join(" und "));
function threadRow({ end, layers }, i, shared, numbered) {
  const parts = [...layers.slice(shared).map(layerFacts), caseFact(end)];
  return { n: numbered ? i + 1 : null, chain: (parts.length > 4 ? [parts[0], "…", parts.at(-2), parts.at(-1)] : parts).join(" → ") };
}

// What a step's facts make true, as a statement: "In A4 und B4 passt keine 7".
function factsClaim(move) {
  const facts = essential(move.conclusions);
  const { cell, digit, value } = facts[0];
  if (facts.length === 1) return value ? `Die ${digit} gehört in ${cellName(cell)}` : `In ${cellName(cell)} passt keine ${digit}`;
  if (facts.every(f => !f.value && f.digit === digit)) return `In ${joinNatural(facts.map(f => cellName(f.cell)))} passt keine ${digit}`;
  if (facts.every(f => !f.value && f.cell === cell)) return `In ${cellName(cell)} passen ${joinNatural(facts.map(f => String(f.digit)))} nicht`;
  return applyLabel(move);
}

// Rung 4, the answer: what is now true, then why, one reason per line. A
// cover says what it found, then "Also …"; a case-based step gives a row per case.
function answer(move, places) {
  const { kind, source, bases, covers } = move;
  if (kind === "cover") {
    const { claim } = explanation(move);
    const pattern = countingPattern(move);
    const d = bases[0].digit;
    if (lockedBase(move)) {
      return [`Die ${d} in ${houseName(bases[0])} gehört in ${houseName(covers[0])}`,
        places.length > 1 ? `Nur ${joinNatural(places.map(cellName))} kommen infrage.` : "Alle möglichen Plätze liegen dort.",
        `Also fällt die ${d} im Rest von ${houseName(covers[0])} weg.`];
    }
    if (pattern === "naked") {
      const digits = [...new Set(covers.map(c => c.digit))];
      return [claim.slice(0, -1), `Also fallen ${joinNatural(digits.map(String))} im Rest von ${joinNatural(stepPlace(move).map(houseName))} weg.`];
    }
    if (pattern === "hidden") return [claim.slice(0, -1), "Also fallen dort die anderen Ziffern weg."];
    const same = covers.every(c => c.kind === covers[0].kind);
    return [claim.slice(0, -1), `Also fällt die ${d} im Rest ${same ? housesName(covers, "der") : `von ${housesName(covers)}`} weg.`];
  }
  const title = factsClaim(move);
  if (kind === "single") {
    return [title, source.kind === "cell" ? "Jede andere Ziffer ist hier ausgeschlossen."
      : `In ${houseName(source)} gibt es für die ${essential(move.conclusions)[0].digit} keinen anderen Platz.`];
  }
  // A refutation's threads after the trunk they share, numbered as their
  // ends on the board unless all end in the one cell it empties (D173).
  const strands = threads(move);
  if (strands) {
    const { witness } = move.branches[0];
    const shared = trunk(strands);
    const lead = shared ? [`Mit ${strands[0].layers.slice(0, shared).map(layerFacts).join(" → ")}:`] : [];
    return [title, ...lead, ...strands.map((t, i) => threadRow(t, i, shared, witness.kind !== "cell")), `Also bleibt ${houseName(witness)} ohne ${witness.kind === "cell" ? "Ziffer" : witness.digit}.`];
  }
  // A split with one option left argues by its failing cases (D173).
  const fails = failing(move);
  if (fails) {
    const { cell, digit: d } = essential(move.conclusions)[0];
    return [title, ...fails.map(i => caseRow(move, move.branches[i], i)), source.kind === "cell" ? `Also bleibt in ${cellName(source.index)} nur die ${d}.` : `Also bleibt für die ${d} nur ${cellName(cell)}.`];
  }
  return [title, ...move.branches.map((b, i) => caseRow(move, b, i))];
}

export function hintLine(move, rung) {
  if (rung <= 1) return IDEAS[move.idea].hint;
  if (rung === 2) {
    const where = move.kind === "single" ? houseName(move.source) : move.focus[0].map(regionName).join(" und ");
    return `Schau auf ${where}.`;
  }
  if (rung === 3) return move.kind === "single" ? question(move.source) : "Die markierten Kandidaten enthalten den Schritt. Was lassen sie zu?";
  return "";
}

export const SPOT_ABOUT = "Wie versteckt seine Schritte sind: wie lange es im Schnitt dauert, sie zu finden.";

export const SETTINGS = {
  theme: {
    name: "Darstellung",
    choices: { system: "System", light: "Hell", dark: "Dunkel" },
  },
  desk: {
    name: "Schreibtisch",
    choices: { brush: "Pinsel", plain: "Schlicht" },
  },
  writingSound: { name: "Schreibgeräusch", choices: { off: "Aus", on: "An" } },
  language: { name: "Sprache" },
  version: "Version",
};

export const SEARCHES = { any: "Beliebig", less: "Leichter", more: "Schwerer" };
const SPOT = { less: "leichter", more: "schwerer" };

export function waitLine(level, walks = false) {
  const [seconds, minute, two] = walks ? [0, 4, 6] : [5, 8, 8];
  if (level <= seconds) return "Meist in Sekunden fertig.";
  if (level <= minute) return "Meist innerhalb einer Minute fertig.";
  if (level <= two) return "Meist in ein, zwei Minuten fertig.";
  return "Kann mehrere Minuten dauern.";
}

export function climbLine(at, level, search, from, idea = "any") {
  if (!at) return "Es geht los.";
  if (at.level < level) return `Bisher Stufe ${at.level}.`;
  if (idea !== "any" && !keyIdeas(at).includes(idea)) {
    return `Stufe ${level} erreicht; gesucht wird eines, bei dem ${named(idea)} der Schlüsselschritt ist.`;
  }
  if (search === "any" || at.search === from) return `Stufe ${level} erreicht.`;
  return `Stufe ${level} erreicht; seine Schritte werden ${SPOT[search]} zu finden.`;
}

export function madeLine(made) {
  if (made.spare) return "Früher erstellt, auf dem Weg zu einem anderen Rätsel.";
  const took = `In ${elapsed(made.ms)} erstellt${made.idea && made.idea !== "any" ? `, mit ${named(made.idea)} als Schlüsselschritt` : ""}`;
  const search = made.search === "any" ? []
    : [made.from === made.rating.search ? `keines in seiner Nähe war ${SPOT[made.search]} zu finden` : `seine Schritte wurden ${SPOT[made.search]} zu finden`];
  return [took, ...search].join("; ") + ".";
}

export function aboveCeiling(ceiling, form) {
  return { title: `Stufe über ${ceiling}`, name: `Über Stufe ${ceiling}`, short: `Über ${ceiling}`, figure: `>${ceiling}` }[form];
}

export function ratingName(rating, ceiling, form) {
  const kind = outcome(rating);
  if (kind === "solved") return form === "figure" ? String(rating.level) : `Stufe ${rating.level}`;
  if (kind === "above") return aboveCeiling(ceiling, form);
  return form === "figure" ? "–" : "Außerhalb der Bewertung";
}

export function ratingLine(rating, ceiling) {
  const level = ratingName(rating, ceiling, "name");
  return `${level}, ${plural(rating.givens, "Vorgabe", "Vorgaben")}`;
}

export const NO_STEP = "Hier hilft kein einstufiger Schritt weiter.";
export function stopLine(limited) {
  return limited ? "Der nächste Schritt kostet mehr, als diese App sucht." : "Kein Schritt beliebiger Größe folgert hier etwas.";
}

// What became of a puzzle, in lower case: it stands in a line of facts (factLine), which capitalises the first.
export function playLine(entry) {
  if (entry.solved) return "gelöst";
  if (entry.played) return `noch ${plural(entry.left, "Zelle", "Zellen")}`;
  return "neu";
}

const MONTHS = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];

// When, in a word or a date: "heute", "gestern", "am 30. Okt.".
export function day(time, now = Date.now()) {
  const date = new Date(time);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return "heute";
  if (days === 1) return "gestern";
  return `am ${date.getDate()}. ${MONTHS[date.getMonth()]}`;
}

export function sourceLine(entry, now = Date.now()) {
  if (entry.source === "starter") return "Kam mit der App";
  return `${day(entry.added, now)} ${entry.source === "made" ? "erstellt" : "geöffnet"}`.replace(/^./, c => c.toUpperCase());
}

export function elapsed(ms) {
  const s = Math.floor(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

export const LEGEND = [
  ["place", "setzen"], ["remove", "streichen"], ["assume", "angenommen"], ["hypothetical", "folgt in diesem Fall"],
  ["next", "als Nächstes erzwungen"], ["option", "Möglichkeiten"], ["chain", "erzwungen"],
  ["house", "hier suchen"], ["force", "erzwingt den Schritt"], ["base", "Basen"], ["cover", "Abdeckungen"],
  ["gone", "in diesem Fall ausgeschlossen"], ["fail", "Widerspruch"], ["refuted", "also scheitert die Annahme"],
  ["arrow", "erzwungene Verbindungen"], ["later", "andere Schritte jetzt"],
  ["mistake", "Fehler"], ["clash", "doppelt"], ["by", "schließt sie aus"],
];

// ---------- the screens' words ----------

export const PAD = {
  label: "Was eine Ziffer bewirkt",
  keys: { Shift: "Umschalt", Control: "Strg" },
  modes: {
    place: { word: "Setzen", name: "Eine Ziffer setzen" },
    corner: { word: "Ecke", name: "Eine Ziffer als Notiz in die Ecke schreiben" },
    centre: { word: "Mitte", name: "Eine Ziffer als Notiz in die Mitte schreiben" },
    remove: { word: "Streichen", name: "Einen Kandidaten streichen" },
    ask: { word: "Warum", name: "Fragen, warum eine Ziffer passt oder nicht" },
  },
  withKey: (name, key) => `${name} (${key})`,
  left: (label, left) => `${label}, noch ${left}`,
};

// Why the engine refused a puzzle (SudokuGame.parse), in the app's words;
// anything else it says stays as it is.
export function refusal(message) {
  const twice = /^duplicate fixed digit in (row|column|box) (\d)$/.exec(message);
  if (twice) return `In ${houseName({ kind: twice[1], index: twice[2] - 1 })} steht eine Ziffer doppelt.`;
  if (/^puzzle must be/.test(message)) return "Ein Rätsel hat 81 Zellen, jede eine Ziffer oder 0 oder ein Punkt für eine leere.";
  return sentence(message);
}

export const FAILURE = {
  title: "Dieses Rätsel lässt sich nicht öffnen",
  open: "Ein anderes Rätsel öffnen…",
  back: "Zurück zum Beispiel",
};

export const STRIP = {
  rounds: (n, label) => `${plural(n, "Runde", "Runden")}, ${label}`,
  round: (i, burden, search) => `Runde ${i + 1}, Aufwand ${burden}, Suche ${search}`,
  beyond: "Jenseits der Bewertung",
  level: (limited, final, level, ceiling) => (limited ? `über ${ceiling}` : final ? `Stufe ${level}` : `bisher ${level}`),
  you: "dein Weg",
};

export const BOARD = { label: "Sudoku-Gitter" };

export const STEP = {
  idea: (idea, shape) => (shape ? `${idea}, ${shape}` : idea),
  twins: "Dieselbe Kette führt auch zu: ",
  and: " und ",
  rawOn: "Zurück zu den Pfeilen",
  rawOff: "Fall für Fall lesen",
  details: "Details",
  sum: (sum, reading) => `Aufwand = Arbeit + Spanne + Fokus − 2: ${sum}. ${reading}`,
  fact: caseFact,
  caseLabel: (i, many) => (many ? `Fall ${i + 1}` : "Angenommen"),
  forkLabel: i => `Zweig ${i + 1}`,
  subLabel: "Nebenannahme",
  stepCount: n => plural(n, "Schritt", "Schritte"),
  fails: "scheitert",
  reaches: "erreicht das Ergebnis",
  walk: "Durchgehen",
  supposed: fact => `Angenommen, ${factPhrase(fact)}. Das Gitter zeigt, was in diesem Fall übrig bleibt.`,
  alsoSupposed: (fact, lemma) => (lemma && !lemma.value
    ? `Nimm zusätzlich ${factPhrase(fact)} an: Scheitert das, fällt die ${fact.digit} in ${cellName(fact.cell)} weg.`
    : `Nimm zusätzlich ${factPhrase(fact)} an.`),
  subImpossible: (witness, fact) => `${witnessPhrase(witness)} Also ${factPhrase(fact)}.`,
  subReached: fact => `Also ${factPhrase(fact)}.`,
  impossible: witness => `${witnessPhrase(witness)} Dieser Fall ist also unmöglich.`,
  reached: head => `Dieser Fall erreicht das Ergebnis: ${head}.`,
  previous: "Vorheriger Schritt",
  next: "Nächster Schritt",
  back: "‹ Zurück",
  forward: "Weiter ›",
  count: (at, total) => `${at} von ${total}`,
  done: "Fertig",
  frameEnd: "Dieser Fall erreicht das Ergebnis.",
  frameStart: "Die Annahme.",
  frame: (label, fact, frame) => `${label}. Fall ${factPhrase(fact)}: ${frame}`,
  goneByArrows: "entlang der Pfeile ausgeschlossen",
  stepsNow: "Schritte jetzt",
};

const rounds = n => plural(n, "Runde", "Runden");

const stepSummary = (n, args) => n > 1
  ? `${plural(n, "Schritt", "Schritte")}${args < n ? ` aus ${plural(args, "Argument", "Argumenten")}` : ""}`
  : "Ein Schritt";

export const ANALYSE = {
  guide: "Verlauf lesen", result: "Ergebnis", back: "Zurück",
  guideText: "Jeder Balken führt zu einer Runde. Alle ihre Schritte gelten gleichzeitig. Oben siehst du den Aufwand zum Nachvollziehen, unten die Suche nach einem ersten Schritt.",
  guideLevel: "Der höchste Aufwand bestimmt die Stufe. Die Suche summiert sich über die Runden.",
  roles: { breakthrough: "Durchbruch", setup: "Vorbereitung", side: "Nebenstreichung" },
  beyondRound: "Außerhalb der Bewertung", find: n => `Suche ${n}`, follow: n => `Aufwand ${n}`,
  shortcuts: { rounds: "Runden", steps: "Schritte", close: "Fall schließen, dann den Schritt" },
  unique: { true: "Eine Lösung.", false: "Mehrere Lösungen.", null: "Keine Lösung." },
  uniqueFact: { true: "eine Lösung", false: "mehrere Lösungen", null: "keine Lösung" },
  board: (beyond, round) => `Sudoku-Gitter, ${beyond ? "die Runde jenseits der Bewertung" : round !== null ? `Runde ${round + 1}` : "Endstand"}`,
  analysing: "Wird analysiert…",
  soFar: n => (n ? `Bisher ${rounds(n)}.` : "Das Rätsel wird gelesen."),
  level: level => `Stufe ${level}`,
  effort: "Aufwand",
  search: "Suche",
  solved: n => `gelöst in ${rounds(n)}`,
  limited: (n, ceiling, unique) => `${n ? `Nach ${rounds(n)} kostet die nächste Runde` : "Die nächste Runde kostet"} mehr als ` +
    `${ceiling} und liegt damit jenseits dessen, was die Bewertung auflöst. ${unique}`,
  noSolution: "Keine Lösung",
  noSolutionLine: "Das Rätsel hat keine Lösung, also lässt sich nichts folgern.",
  stalled: (n, level) => (n ? `Steckengeblieben nach Stufe ${level}` : "Steckengeblieben am Anfang"),
  stalledLine: (n, unique) => `${n
    ? `Nach ${rounds(n)} hilft kein einstufiger Schritt mehr weiter`
    : "Hier hilft kein einstufiger Schritt weiter"}, also hält die Engine an, statt zu raten. ${unique}`,
  compare: "Vergleichen",
  previous: "Vorherige Runde",
  next: "Nächste Runde",
  prevShort: "Zurück",
  nextShort: "Weiter",
  roundsTab: "Runden",
  actions: "Aktionen der Analyse",
  stillAnalysing: "Wird noch analysiert…",
  solvedEnd: "Das Rätsel ist gelöst.",
  stops: ceiling => `Die nächste Runde kostet mehr als ${ceiling}, also endet die Bewertung hier und arbeitet ihre Schritte nicht aus.`,
  solvedPast: "Das Rätsel ist gelöst, jenseits der Obergrenze der Bewertung.",
  solvedOutside: "Das Rätsel ist gelöst, außerhalb der Bewertung.",
  continuedSolved: n => `Außerhalb der Bewertung in ${rounds(n)} gelöst.`,
  continuedSoFar: n => `Außerhalb der Bewertung fortgesetzt, bisher ${rounds(n)}.`,
  again: ceiling => `Die nächste Runde kostet wieder mehr als ${ceiling}.`,
  goesOn: "Der Weg geht über die Obergrenze hinaus weiter.",
  noNested: "Auch zweistufige Annahmen helfen hier nicht weiter.",
  page: "Stand", fromPage: "Ab deinem Stand",
  theEnd: "Das Ende",
  round: i => `Runde ${i + 1}`,
  roundOf: (i, total, more) => `Runde ${i + 1} von ${total}${more ? "…" : ""}`,
  hardest: " Die schwerste des Rätsels.",
  requested: ceiling => ` Auf Wunsch ausgearbeitet, außerhalb der Bewertung: Die Stufe bleibt über ${ceiling}.`,
  past: " Jenseits der Obergrenze, also auch außerhalb der Bewertung.",
  outside: " Außerhalb der Bewertung.",
  witnessEffort: burden => `≤${burden}`,
  witnessAbout: "Nicht unbedingt der leichteste Schritt an dieser Stelle.",
  witness: " Außerhalb der Bewertung, nicht unbedingt der leichteste Schritt.",
  stepSummary,
  steps: (n, args) => stepSummary(n, args) + (n > 1 ? ", gemeinsam angewandt." : "."),
  all: "Alle", allSteps: "Alle Schritte",
  roundCount: rounds,
  tabs: "Schritte nach Art",
  searching: atLeast => (atLeast ? `Suche: Keine Runde kostet weniger als ${atLeast}. ` : "Suche. "),
  searchingNested: "Suche zweistufige Annahmen. ",
  stop: "Stopp",
  continuing: "Der Weg wird fortgesetzt…",
  canStill: "Die Engine kann sie trotzdem ausarbeiten, außerhalb der Bewertung. Eine schwere Runde kann Minuten dauern.",
  workOut: "Nächste Runde trotzdem ausarbeiten",
  canNested: "Die Engine kann mit zweistufigen Annahmen weitermachen, außerhalb der Bewertung.",
  workOutNested: "Mit zweistufigen Annahmen weitermachen",
  seconds: s => `${s} s`,
};

export const REGIONS = {
  board: "Gitter", puzzles: "Rätsel", digits: "Ziffern", difficulty: "Schwierigkeit", round: "Runde", shelves: "Stufen und angefangene Rätsel",
  shelf: "Die Rätsel, die mit den am leichtesten zu findenden Schritten zuerst", focus: "Das Rätsel im Fokus",
  tools: "Werkzeuge",
};

const puzzles = n => plural(n, "Rätsel", "Rätsel");

export const COMPARE = {
  title: "Vergleichen",
  failed: "Vergleichen kann nicht starten",
  shortcuts: { puzzles: "Rätsel", analyse: "analysieren", remove: "entfernen", stop: "Bewertung stoppen" },
  sorts: { added: "#", level: "Stufe", search: "Suche", givens: "Vorgaben" },
  none: "Kein Rätsel",
  focus: "Das Rätsel im Fokus",
  caption: (rating, twinOf) => `, ${rating}${twinOf ? `, Zwilling von #${twinOf}` : ""}`,
  beingRated: "Wird bewertet…",
  empty: "Füge Rätsel ein, eines pro Zeile, um sie zu bewerten und zu vergleichen.",
  skipped: n => (n ? ` ${n === 1 ? "1 Zeile enthielt" : `${n} Zeilen enthielten`} kein Rätsel.` : ""),
  rating: (rated, n, skipped) => `Bewertung: ${rated} von ${puzzles(n)} fertig.${skipped} `,
  stop: "Stopp",
  count: (n, rated, skipped) => `${puzzles(n)}${rated < n ? `, ${rated} bewertet` : ""}.${skipped} `,
  rateLeft: left => `Die übrigen ${left} bewerten`,
  paste: "Rätsel, eines pro Zeile",
  pasteLabel: "Hinzuzufügende Rätsel, eines pro Zeile",
  addAbout: "Die eingefügten Rätsel hinzufügen (Strg+Enter)",
  add: "Hinzufügen",
  twinAbout: "Das Rätsel im Fokus unter einer zufälligen Symmetrie hinzufügen: für die Bewertung dasselbe Rätsel",
  twin: "Zwilling hinzufügen",
  analyse: "Analysieren",
  remove: "Entfernen",
  clear: "Leeren",
  row: (i, rating, twin) => `Rätsel ${i + 1}: ${rating ?? "wird bewertet"}${twin ? ", ein Zwilling" : ""}. Enter analysiert es`,
};

export const PUZZLES = {
  seeNew: "Zum neuen Rätsel", onLevel: n => `Zu Stufe ${n}`,
  creating: "Rätsel entsteht", browse: "Zum Buch",
  index: "Seitenübersicht",
  exhausted: "Alle Rätsel dieser Stufe sind schon begonnen oder gelöst.",
  toPuzzle: "Zum Rätsel", pages: (n, total) => `Seite ${n} von ${total}`, previous: "Vorige Seite", next: "Nächste Seite",
  empty: "Keine Rätsel in dieser Auswahl.", back: "Zurück", idea: "Schlüsselidee",
  drawingKey: [
    "Längere Linie: mehr Suche.",
    "Türkis unten: gesetzte Ziffern.",
    "Oben: schwerere Stellen (schwarz ist der Höhepunkt).",
  ],
  suggestion: "Vorschlag aus deinem Buch",
  spots: n => n === 1 ? "Eine knifflige Stelle" : `${n} knifflige Stellen`,
  spotQuestion: "Wie leicht möchtest du den nächsten Schritt erkennen?",
  wishHelp: {
    search: "Die Suche nach dem nächsten Schritt kann leichter oder schwerer sein. Die Stufe bleibt gleich.",
    idea: "Die gewählte Idee kommt an einer der schwierigsten Stellen vor.",
  },
  returnTo: "Zum Vorschlag", create: "Rätsel erstellen", different: "Anderer Vorschlag", custom: "Rätsel nach Wunsch", details: "Details",
  shortcuts: { move: "bewegen", shelves: "Regale", solve: "spielen", make: "erstellen", stop: "stoppen" },
  started: "Angefangen",
  loose: "Lose Blätter",
  drawing: "Verlauf",
  finishes: (n, total) => `Gelöste Rätsel ansehen, ${n} von ${total} gelöst`,
  levels: "Stufen",
  level: level => `Stufe ${level}`,
  shelf: (name, solved, started, total) => `${name}: ${solved} von ${puzzles(total)} gelöst${started ? `, ${started} angefangen` : ""}`,
  newPuzzle: "Neues Rätsel",
  soFar: level => `Bisher Stufe ${level}`,
  beingRated: "Wird bewertet…",
  notRated: "Nicht bewertet",
  tile: (name, rating, play) => [name, rating, play].filter(Boolean).join(", "),
  preview: name => `${name}, so wie du es verlassen hast`,
  play: (solved, played) => (solved ? "Öffnen" : played ? "Weiterspielen" : "Spielen"),
  make: level => `Ein Rätsel der Stufe ${level} erstellen`,
  busy: level => `Gerade entsteht ein Rätsel der Stufe ${level}; eines nach dem anderen.`,
  stop: "Stoppen",
  keyStep: "Die schweren Stellen brauchen",
  any: "Beliebig",
  spotting: "Schritte finden",
  feel: "Wie die Lösung verläuft",
  sortLabel: "Rätsel sortieren",
  sorts: { search: "Finden", breakIn: "Einstieg", stops: "Stellen", chain: "Ketten", givens: "Vorgaben" },
  unsolvedOnly: "Ungelöst",
  shape: "So verläuft die Lösung: schwere Runden über der Linie, die Ziffern jeder Runde darunter",
  ready: "Eines ist sofort fertig.",
  tried: n => (n ? `, ${puzzles(n)} probiert` : ""),
  analyse: "Analysieren",
  another: "Noch eines erstellen",
  failed: "Die Rätsel lassen sich nicht zeigen",
  solvedOf: (solved, total) => `${solved} von ${total} gelöst`,
  count: n => puzzles(n),
};

// Die Namen (D102, D150) in derselben Band- und Wortfolge wie die englischen:
// ein nach Genus gebeugtes Adjektiv vor einem zusammengesetzten Substantiv
// („Stiller Birkenbach“), abgestuft nach Schwierigkeitsband (~22,2 Mio. Namen).
const GENDER_END = { m: "er", f: "e", n: "es" };
export const NAMES = {
  adjs: [
    [ // Band 0
      "Hell", "Warm", "Sanft", "Weich", "Klar", "Licht", "Mild", "Frisch",
      "Sonnig", "Golden", "Schön", "Offen", "Grün", "Jung", "Rein", "Ruhig",
      "Froh", "Zart", "Weit", "Üppig", "Fein", "Leis", "Blau", "Blass",
      "Weiß", "Früh", "Luftig", "Heiter", "Rosig", "Lau", "Süß", "Hold",
      "Gütig", "Eben", "Glatt", "Leicht", "Tauig", "Seiden", "Blühend", "Strahlend",
      "Glänzend", "Leuchtend", "Singend", "Wachend", "Lind", "Munter", "Friedlich", "Anmutig",
      "Blumig", "Duftend", "Honigsüß", "Klein", "Spiegelklar", "Besonnt", "Gelb", "Azurn",
      "Zierlich", "Schimmernd", "Lieblich", "Beschwingt",
    ],
    [ // Band 1
      "Still", "Stet", "Schattig", "Laubig", "Moosig", "Hölzern", "Braun", "Rötlich",
      "Falb", "Reif", "Reich", "Breit", "Lang", "Alt", "Schlicht", "Traut",
      "Fest", "Tief", "Heimlich", "Geheim", "Erdig", "Trocken", "Staubig", "Sacht",
      "Waldig", "Hügelig", "Satt", "Urig", "Weis", "Edl", "Kräftig", "Geborgen",
      "Heimelig", "Fruchtbar", "Nieder", "Gewunden", "Herbstlich", "Goldbraun", "Kupfern", "Bronzen",
      "Gefleckt", "Umschattet", "Geschützt", "Bieder", "Gediegen", "Treu", "Heil", "Kernig",
      "Vertraut", "Gewachsen", "Verwurzelt", "Gegerbt", "Eichen", "Harzig", "Grasig", "Schilfig",
      "Fließend", "Ruhend", "Geduldig", "Gedämpft",
    ],
    [ // Band 2
      "Neblig", "Trüb", "Windig", "Böig", "Salzig", "Herb", "Grau", "Silbern",
      "Fahl", "Matt", "Kühl", "Feucht", "Steinig", "Sandig", "Karg", "Kahl",
      "Einsam", "Fern", "Schmal", "Rasch", "Flink", "Scharf", "Ernst", "Bleich",
      "Bleiern", "Nördlich", "Westlich", "Östlich", "Südlich", "Nass", "Wolkig", "Stumpf",
      "Entfernt", "Zugig", "Flach", "Schneidig", "Windstill", "Verhüllt", "Treibend", "Umweht",
      "Küstennah", "Äußer", "Inner", "Ober", "Unter", "Alleinig", "Spärlich", "Hager",
      "Straff", "Schwach", "Diesig", "Fröstelnd", "Schräg", "Verwittert", "Kiesig", "Sumpfig",
      "Moorig", "Brackig", "Schaumig", "Unruhig",
    ],
    [ // Band 3
      "Steil", "Rau", "Schroff", "Jäh", "Hoh", "Dunkl", "Finster", "Düster",
      "Streng", "Hart", "Eisern", "Stählern", "Schwer", "Dicht", "Wild", "Kühn",
      "Stolz", "Rot", "Rauchig", "Stürmisch", "Spitz", "Zackig", "Rissig", "Knorrig",
      "Öd", "Stumm", "Lautlos", "Wach", "Ragend", "Felsig", "Dämmrig", "Purpurn",
      "Feurig", "Rostig", "Bitter", "Barsch", "Rußig", "Lodernd", "Brennend", "Glühend",
      "Roh", "Körnig", "Unbeugsam", "Trotzig", "Bewacht", "Umwehrt", "Geschmiedet", "Behauen",
      "Gespalten", "Zerklüftet", "Türmend", "Drohend", "Brausend", "Heulend", "Beißend", "Schwindend",
      "Verblassend", "Brütend", "Grollend", "Schwermütig",
    ],
    [ // Band 4
      "Kalt", "Eisig", "Frostig", "Schneeig", "Schwarz", "Hohl", "Riesig", "Groß",
      "Letzt", "Höchst", "Uralt", "Ewig", "Zeitlos", "Einzig", "Endlos", "Tiefst",
      "Tot", "Starr", "Gläsern", "Verborgen", "Verloren", "Versunken", "Eiskalt", "Nächtlich",
      "Winterlich", "Alpin", "Entlegen", "Verlassen", "Äußerst", "Kristallen", "Sternhell", "Mondhell",
      "Eisstill", "Makellos", "Arktisch", "Abgründig", "Unendlich", "Klamm", "Gletscherkalt", "Stockfinster",
      "Nachtschwarz", "Urzeitlich", "Vergessen", "Namenlos", "Weglos", "Spurlos", "Ungesehen", "Unbetreten",
      "Zersplittert", "Zerrissen", "Vollkommen", "Oberst", "Erhaben", "Hoheitsvoll", "Geisterhaft", "Ätherisch",
      "Gestirnt", "Polar", "Nordisch", "Unnahbar",
    ],
  ],
  // [bestimmungswort, minBand, maxBand]
  nouns: [
    ["Sonnen", 0, 3], ["Morgen", 0, 3], ["Mai", 0, 2], ["Juni", 0, 2],
    ["April", 0, 2], ["Tau", 0, 3], ["Honig", 0, 2], ["Klee", 0, 2],
    ["Linden", 0, 3], ["Apfel", 0, 2], ["Kirsch", 0, 2], ["Birnen", 0, 2],
    ["Pflaumen", 0, 2], ["Beeren", 0, 3], ["Rosen", 0, 3], ["Lilien", 0, 3],
    ["Tulpen", 0, 2], ["Flieder", 0, 2], ["Veilchen", 0, 3], ["Mohn", 0, 3],
    ["Minz", 0, 2], ["Thymian", 0, 3], ["Anis", 0, 2], ["Iris", 0, 3],
    ["Lotus", 0, 3], ["Blüten", 0, 2], ["Lerchen", 0, 3], ["Finken", 0, 3],
    ["Schwalben", 0, 3], ["Tauben", 0, 3], ["Schwanen", 0, 4], ["Bienen", 0, 2],
    ["Kitz", 0, 2], ["Seiden", 0, 3], ["Leinen", 0, 3], ["Samt", 0, 3],
    ["Perlen", 0, 4], ["Korallen", 0, 3], ["Kreide", 0, 3], ["Sommer", 0, 2],
    ["Mittags", 0, 2], ["Jasmin", 0, 2], ["Pfingst", 0, 2], ["Nelken", 0, 2],
    ["Zitronen", 0, 2], ["Quitten", 0, 2], ["Feigen", 0, 2], ["Mandel", 0, 3],
    ["Hasel", 0, 3], ["Weiden", 0, 4], ["Pappel", 0, 3], ["Blumen", 0, 2],
    ["Glas", 0, 4], ["Opal", 0, 4], ["Jade", 0, 4], ["Kiesel", 0, 3],
    ["Pfirsich", 0, 2], ["Nektar", 0, 2], ["Salbei", 0, 3], ["Fenchel", 0, 2],
    ["Safran", 0, 3], ["Malven", 0, 2], ["Krokus", 0, 2], ["Primel", 0, 2],
    ["Orchideen", 0, 3], ["Astern", 0, 3], ["Dahlien", 0, 2], ["Lupinen", 0, 3],
    ["Melissen", 0, 2], ["Ringel", 0, 2], ["Aprikosen", 0, 2], ["Maulbeer", 0, 2],
    ["Zimt", 0, 3], ["Vanille", 0, 2], ["Pirol", 0, 3], ["Spatzen", 0, 2],
    ["Falter", 0, 2], ["Libellen", 0, 3], ["Stieglitz", 0, 3], ["Meisen", 0, 3],
    ["Birken", 0, 4], ["Eichen", 0, 4], ["Ahorn", 0, 4], ["Buchen", 0, 4],
    ["Erlen", 0, 4], ["Eschen", 0, 4], ["Ulmen", 0, 4], ["Efeu", 0, 4],
    ["Farn", 0, 4], ["Moos", 0, 4], ["Brombeer", 0, 3], ["Distel", 0, 4],
    ["Schilf", 0, 4], ["Binsen", 0, 3], ["Eichel", 0, 3], ["Kastanien", 0, 3],
    ["Korn", 0, 3], ["Weizen", 0, 3], ["Gersten", 0, 3], ["Hafer", 0, 3],
    ["Heu", 0, 3], ["Stroh", 0, 3], ["Wein", 0, 3], ["Hopfen", 0, 3],
    ["Herbst", 0, 4], ["Ernte", 0, 3], ["Bernstein", 0, 4], ["Kupfer", 0, 4],
    ["Bronze", 0, 4], ["Messing", 0, 4], ["Ton", 0, 3], ["Holz", 0, 4],
    ["Rinden", 0, 4], ["Harz", 0, 4], ["Reh", 0, 4], ["Hirsch", 0, 4],
    ["Dachs", 0, 4], ["Biber", 0, 4], ["Otter", 0, 4], ["Reiher", 0, 4],
    ["Kranich", 0, 4], ["Amsel", 0, 3], ["Eulen", 0, 4], ["Igel", 0, 3],
    ["Marder", 0, 4], ["Forellen", 0, 3], ["Zedern", 0, 4], ["Ocker", 0, 4],
    ["Herd", 0, 3], ["Rauch", 0, 4], ["Ginster", 0, 4], ["Schlehen", 0, 4],
    ["Holunder", 0, 4], ["Lorbeer", 0, 4], ["Platanen", 0, 3], ["Weißdorn", 0, 4],
    ["Roggen", 0, 3], ["Dinkel", 0, 3], ["Flachs", 0, 3], ["Hanf", 0, 3],
    ["Häher", 0, 4], ["Hasen", 0, 3], ["Wachtel", 0, 3], ["Ampfer", 0, 3],
    ["Hainbuchen", 0, 3], ["Vogelbeer", 0, 4], ["Heidelbeer", 0, 3], ["Kuckucks", 0, 3],
    ["Fasanen", 0, 3], ["Specht", 0, 4], ["Eichhorn", 0, 2], ["Pflug", 0, 3],
    ["Spindel", 0, 4], ["Karren", 0, 3], ["Obst", 0, 2], ["Mistel", 0, 4],
    ["Kümmel", 0, 3], ["Wacholder", 0, 4], ["Garben", 0, 3], ["Kamillen", 0, 2],
    ["Nebel", 0, 4], ["Dunst", 0, 4], ["Wolken", 0, 4], ["Regen", 0, 4],
    ["Böen", 1, 4], ["Gezeiten", 0, 4], ["Brandungs", 1, 4], ["Meeres", 0, 4],
    ["Salz", 0, 4], ["Sand", 0, 4], ["Muschel", 0, 4], ["Tang", 0, 4],
    ["Treib", 1, 4], ["Möwen", 0, 4], ["Kiebitz", 0, 4], ["Alken", 0, 2],
    ["Pinien", 0, 4], ["Tannen", 0, 4], ["Fichten", 0, 4], ["Zypressen", 0, 4],
    ["Eiben", 0, 4], ["Lärchen", 0, 4], ["Nessel", 0, 4], ["Flint", 0, 4],
    ["Quarz", 0, 4], ["Achat", 0, 4], ["Jaspis", 0, 4], ["Marmor", 0, 4],
    ["Kalk", 0, 4], ["Kies", 0, 4], ["Moor", 0, 4], ["Marsch", 0, 4],
    ["Torf", 0, 4], ["Sumpf", 1, 4], ["Kiel", 0, 4], ["Silber", 0, 4],
    ["Zink", 1, 4], ["Blei", 1, 4], ["Rubin", 0, 4], ["Bims", 1, 4],
    ["Granat", 0, 4], ["Topas", 0, 4], ["Türkis", 0, 4], ["Lavendel", 0, 3],
    ["Myrten", 0, 3], ["Myrrhen", 1, 4], ["Alabaster", 0, 4], ["Flut", 0, 4],
    ["Ebbe", 0, 4], ["Wellen", 0, 4], ["Gischt", 1, 4], ["Schaum", 0, 4],
    ["Kormoran", 0, 4], ["Sole", 0, 4], ["Wal", 0, 4], ["Krabben", 0, 4],
    ["Austern", 0, 4], ["Ambra", 0, 4], ["Ruder", 0, 4], ["Seil", 0, 4],
    ["Netz", 0, 4], ["Bojen", 0, 4], ["Schlick", 1, 4], ["Seeschwalben", 0, 4],
    ["Molen", 0, 4], ["Horizont", 0, 4], ["Lagunen", 0, 3], ["Förden", 0, 4],
    ["Strandhafer", 0, 3], ["Meerschaum", 0, 4], ["Leucht", 0, 4], ["Regenbö", 1, 4],
    ["Malachit", 0, 4], ["Karneol", 0, 4], ["Zitrin", 0, 4], ["Peridot", 0, 4],
    ["Seewind", 0, 4], ["Strömungs", 1, 4], ["Priel", 0, 4], ["Kieselstein", 0, 4],
    ["Berg", 0, 4], ["Schiefer", 1, 4], ["Eisen", 1, 4], ["Stahl", 1, 4],
    ["Erz", 1, 4], ["Kohle", 1, 4], ["Ruß", 2, 4], ["Aschen", 1, 4],
    ["Glut", 1, 4], ["Feuer", 1, 4], ["Flammen", 1, 4], ["Funken", 0, 4],
    ["Abend", 0, 4], ["Dämmer", 1, 4], ["Schatten", 1, 4], ["Sturm", 1, 4],
    ["Donner", 1, 4], ["Hagel", 1, 4], ["Graupel", 1, 4], ["Orkan", 2, 4],
    ["Raben", 1, 4], ["Krähen", 1, 4], ["Habicht", 1, 4], ["Falken", 0, 4],
    ["Milan", 0, 4], ["Adler", 0, 4], ["Luchs", 1, 4], ["Wolfs", 1, 4],
    ["Fuchs", 0, 4], ["Bären", 1, 4], ["Gams", 1, 4], ["Steinbock", 1, 4],
    ["Klippen", 1, 4], ["Gruben", 1, 4], ["Schmiede", 1, 4], ["Lanzen", 1, 4],
    ["Wacht", 1, 4], ["Onyx", 1, 4], ["Kobalt", 1, 4], ["Nickel", 1, 4],
    ["Pyrit", 1, 4], ["Schwefel", 2, 4], ["Teer", 2, 4], ["Pech", 2, 4],
    ["Rost", 1, 4], ["Tobel", 1, 4], ["Sporn", 1, 4], ["Blitz", 1, 4],
    ["Föhn", 1, 4], ["Geier", 2, 4], ["Nattern", 2, 4], ["Skorpion", 2, 4],
    ["Zunder", 1, 4], ["Lava", 2, 4], ["Magma", 2, 4], ["Krater", 2, 4],
    ["Speer", 1, 4], ["Beil", 2, 4], ["Hammer", 1, 4], ["Ofen", 1, 4],
    ["Meißel", 1, 4], ["Keil", 1, 4], ["Bolzen", 1, 4], ["Graben", 1, 4],
    ["Bruch", 1, 4], ["Nieten", 1, 4], ["Schanzen", 1, 4], ["Signal", 1, 4],
    ["Lavastein", 2, 4], ["Hütten", 1, 4], ["Zangen", 1, 4], ["Wandlicht", 1, 4],
    ["Nacht", 1, 4], ["Sternen", 0, 4], ["Kometen", 1, 4], ["Zenit", 2, 4],
    ["Nadir", 2, 4], ["Polar", 2, 4], ["Nord", 1, 4], ["Winter", 1, 4],
    ["Schnee", 1, 4], ["Eis", 1, 4], ["Frost", 1, 4], ["Raureif", 1, 4],
    ["Gletscher", 2, 4], ["Firn", 2, 4], ["Lawinen", 2, 4], ["Granit", 1, 4],
    ["Basalt", 1, 4], ["Gneis", 1, 4], ["Obsidian", 2, 4], ["Porphyr", 1, 4],
    ["Dolomit", 1, 4], ["Glimmer", 1, 4], ["Diamant", 1, 4], ["Saphir", 0, 4],
    ["Smaragd", 0, 4], ["Amethyst", 0, 4], ["Zirkon", 1, 4], ["Abgrund", 2, 4],
    ["Krypta", 2, 4], ["Spitzen", 1, 4], ["Zinnen", 1, 4], ["Monolith", 2, 4],
    ["Obelisk", 1, 4], ["Runen", 1, 4], ["Orakel", 1, 4], ["Äther", 1, 4],
    ["Nordlicht", 1, 4], ["Sonnwend", 1, 4], ["Pol", 2, 4], ["Strudel", 2, 4],
    ["Kondor", 2, 4], ["Tundra", 2, 4], ["Steppen", 1, 4], ["Meteor", 2, 4],
    ["Kosmos", 2, 4], ["Halo", 1, 4], ["Quarzit", 1, 4], ["Turmalin", 1, 4],
    ["Lapis", 0, 4], ["Eisberg", 2, 4], ["Zapfen", 1, 4], ["Wehen", 1, 4],
    ["Bahnen", 2, 4], ["Scheitel", 2, 4], ["Bollwerk", 2, 4], ["Zepter", 1, 4],
    ["Relikt", 1, 4], ["Rätsel", 1, 4], ["Chiffre", 2, 4], ["Mittwinter", 2, 4],
    ["Eiszeit", 2, 4], ["Sichel", 0, 4], ["Nova", 2, 4], ["Vesper", 1, 4],
    ["Alpenglüh", 1, 4], ["Sternlicht", 0, 4], ["Mondstein", 0, 4], ["Sonnenstein", 0, 4],
    ["Pulsar", 2, 4], ["Mondlicht", 0, 4], ["Reif", 1, 4], ["Schneegrenz", 2, 4],
  ],
  // [grundwort, genus, minBand, maxBand]
  landmarks: [
    ["see", "m", 0, 4], ["bach", "m", 0, 4], ["fluss", "m", 0, 4], ["strom", "m", 0, 4],
    ["teich", "m", 0, 3], ["weiher", "m", 0, 3], ["quelle", "f", 0, 4], ["furt", "f", 0, 4],
    ["bucht", "f", 0, 4], ["sund", "m", 0, 4], ["fjord", "m", 0, 4], ["hafen", "m", 0, 4],
    ["ufer", "n", 0, 4], ["strand", "m", 0, 4], ["küste", "f", 0, 4], ["insel", "f", 0, 4],
    ["holm", "m", 0, 4], ["riff", "n", 0, 4], ["kap", "n", 0, 4], ["kaskade", "f", 0, 4],
    ["fall", "m", 0, 4], ["schnelle", "f", 0, 4], ["rinne", "f", 0, 4], ["kanal", "m", 0, 4],
    ["wehr", "n", 0, 4], ["steg", "m", 0, 4], ["deich", "m", 0, 4], ["woge", "f", 0, 4],
    ["mündung", "f", 0, 4], ["becken", "n", 0, 4], ["kai", "m", 0, 4], ["dock", "n", 0, 4],
    ["schleuse", "f", 0, 4], ["winkel", "m", 0, 4], ["bank", "f", 0, 4], ["meerenge", "f", 1, 4],
    ["wirbel", "m", 0, 4], ["rinnsal", "n", 0, 3], ["wasser", "n", 0, 4], ["tiefe", "f", 1, 4],
    ["zunge", "f", 0, 4], ["delta", "n", 0, 4], ["wiese", "f", 0, 3], ["weide", "f", 0, 3],
    ["feld", "n", 0, 4], ["acker", "m", 0, 3], ["anger", "m", 0, 3], ["aue", "f", 0, 3],
    ["garten", "m", 0, 3], ["hain", "m", 0, 4], ["wald", "m", 0, 4], ["forst", "m", 0, 4],
    ["lichtung", "f", 0, 4], ["heide", "f", 0, 4], ["ried", "n", 0, 4], ["düne", "f", 0, 4],
    ["tal", "n", 0, 4], ["grund", "m", 0, 4], ["mulde", "f", 0, 4], ["kessel", "m", 0, 4],
    ["senke", "f", 0, 4], ["hügel", "m", 0, 4], ["kuppe", "f", 0, 4], ["hang", "m", 0, 4],
    ["fels", "m", 0, 4], ["stein", "m", 0, 4], ["kliff", "n", 0, 4], ["sims", "m", 0, 4],
    ["kamm", "m", 0, 4], ["grat", "m", 0, 4], ["joch", "n", 0, 4], ["pass", "m", 0, 4],
    ["gipfel", "m", 0, 4], ["spitze", "f", 0, 4], ["wand", "f", 0, 4], ["horn", "n", 0, 4],
    ["schlucht", "f", 0, 4], ["klamm", "f", 0, 4], ["höhle", "f", 0, 4], ["grotte", "f", 0, 4],
    ["kar", "n", 1, 4], ["pfad", "m", 0, 4], ["weg", "m", 0, 4], ["steig", "m", 0, 4],
    ["brücke", "f", 0, 4], ["damm", "m", 0, 4], ["kehre", "f", 0, 4], ["rand", "m", 0, 4],
    ["spur", "f", 0, 4], ["saum", "m", 0, 4], ["weite", "f", 0, 4], ["stufe", "f", 0, 4],
    ["platte", "f", 0, 4], ["schroffen", "m", 1, 4], ["block", "m", 0, 4], ["sattel", "m", 0, 4],
    ["scharte", "f", 1, 4], ["kerbe", "f", 0, 4], ["spalte", "f", 1, 4], ["runse", "f", 1, 4],
    ["bühel", "m", 0, 4], ["höhe", "f", 0, 4], ["fläche", "f", 0, 4], ["schlag", "m", 0, 4],
    ["dickicht", "n", 0, 4], ["gehölz", "n", 0, 4], ["tor", "n", 0, 4], ["pforte", "f", 0, 4],
    ["bogen", "m", 0, 4], ["turm", "m", 0, 4], ["warte", "f", 0, 4], ["burg", "f", 0, 4],
    ["schloss", "n", 0, 4], ["feste", "f", 0, 4], ["hof", "m", 0, 4], ["haus", "n", 0, 4],
    ["hütte", "f", 0, 4], ["dorf", "n", 0, 4], ["weiler", "m", 0, 4], ["markt", "m", 0, 4],
    ["platz", "m", 0, 4], ["mühle", "f", 0, 4], ["brunnen", "m", 0, 4], ["born", "m", 0, 4],
    ["wall", "m", 0, 4], ["mauer", "f", 0, 4], ["treppe", "f", 0, 4], ["dach", "n", 0, 4],
    ["giebel", "m", 0, 4], ["pfeiler", "m", 0, 4], ["säule", "f", 0, 4], ["kuppel", "f", 0, 4],
    ["halle", "f", 0, 4], ["kammer", "f", 0, 4], ["gewölbe", "n", 0, 4], ["kapelle", "f", 0, 4],
    ["abtei", "f", 0, 4], ["kloster", "n", 0, 4], ["schrein", "m", 0, 4], ["altar", "m", 0, 4],
    ["ruh", "f", 0, 4], ["blick", "m", 0, 4], ["kreuz", "n", 0, 4], ["mal", "n", 0, 4],
    ["laube", "f", 0, 3], ["thron", "m", 0, 4], ["saal", "m", 0, 4], ["keller", "m", 0, 4],
    ["zinne", "f", 0, 4], ["sitz", "m", 0, 4], ["heim", "n", 0, 4], ["scheune", "f", 0, 3],
    ["stall", "m", 0, 3], ["krug", "m", 0, 4], ["gut", "n", 0, 4], ["stadt", "f", 0, 4],
    ["gasse", "f", 0, 4], ["straße", "f", 0, 4], ["kreuzung", "f", 0, 4], ["pfahl", "m", 0, 4],
    ["zaun", "m", 0, 3], ["hecke", "f", 0, 3], ["fenster", "n", 0, 4], ["tür", "f", 0, 4],
    ["schwelle", "f", 0, 4], ["balken", "m", 0, 4], ["sparren", "m", 0, 4], ["söller", "m", 0, 4],
    ["hort", "m", 0, 4], ["zuflucht", "f", 0, 4], ["licht", "n", 0, 4], ["glanz", "m", 0, 4],
    ["schein", "m", 0, 4], ["strahl", "m", 0, 4], ["hauch", "m", 0, 4], ["tropfen", "m", 0, 4],
    ["schleier", "m", 0, 4], ["blatt", "n", 0, 4], ["zweig", "m", 0, 4], ["ast", "m", 0, 4],
    ["wurzel", "f", 0, 4], ["knospe", "f", 0, 3], ["blüte", "f", 0, 3], ["dorn", "m", 0, 4],
    ["kranz", "m", 0, 4], ["feder", "f", 0, 4], ["nest", "n", 0, 3], ["horst", "m", 0, 4],
    ["spiegel", "m", 0, 4], ["glocke", "f", 0, 4], ["harfe", "f", 0, 4], ["flöte", "f", 0, 4],
    ["lied", "n", 0, 4], ["klang", "m", 0, 4], ["traum", "m", 0, 4], ["krone", "f", 0, 4],
    ["ring", "m", 0, 4], ["siegel", "n", 0, 4], ["münze", "f", 0, 4], ["karte", "f", 0, 4],
    ["kompass", "m", 0, 4], ["laterne", "f", 0, 4], ["kerze", "f", 0, 4], ["fackel", "f", 0, 4],
    ["leuchte", "f", 0, 4], ["schale", "f", 0, 4], ["kelch", "m", 0, 4], ["buch", "n", 0, 4],
    ["kreis", "m", 0, 4], ["rad", "n", 0, 4], ["uhr", "f", 0, 4], ["pfeil", "m", 0, 4],
    ["klinge", "f", 0, 4], ["kette", "f", 0, 4], ["schiff", "n", 0, 4], ["boot", "n", 0, 4],
    ["segel", "n", 0, 4], ["anker", "m", 0, 4], ["mond", "m", 0, 4], ["wind", "m", 0, 4],
    ["schild", "m", 0, 4], ["helm", "m", 0, 4], ["herz", "n", 0, 4], ["kern", "m", 0, 4],
    ["faden", "m", 0, 4], ["prisma", "n", 0, 4], ["rolle", "f", 0, 4], ["tafel", "f", 0, 4],
    ["schlüssel", "m", 0, 4], ["schwert", "n", 1, 4], ["pfeife", "f", 0, 3], ["trommel", "f", 0, 4],
    ["banner", "n", 0, 4], ["fahne", "f", 0, 4], ["mast", "m", 0, 4], ["kahn", "m", 0, 4],
    ["zeichen", "n", 0, 4], ["stimme", "f", 0, 4],
  ],
};
export function puzzleName(id, ordinal = 1, band = 0) {
  const bi = Math.max(0, Math.min(NAMES.adjs.length - 1, band));
  const adjs = NAMES.adjs[bi];
  const nouns = NAMES.nouns.filter(([, lo, hi]) => bi >= lo && bi <= hi);
  const landmarks = NAMES.landmarks.filter(([,, lo, hi]) => bi >= lo && bi <= hi);
  const [a, n, l] = nameParts(id, adjs.length, nouns.length, landmarks.length);
  const [word, gender] = landmarks[l];
  return `${adjs[a]}${GENDER_END[gender]} ${nouns[n][0]}${word}${ordinal > 1 ? ` ${roman(ordinal)}` : ""}`;
}

// The Sudoku of the day and its calendar.
export const CALENDAR = {
  label: "Kalender",
  title: "Sudoku des Tages",
  solved: "gelöst",
  started: "angefangen",
  another: "Noch ein Blatt für heute",
  grades: ["Leicht", "Mittel", "Schwer"],
  printed(time) {
    const part = options => new Date(time).toLocaleDateString("de-DE", options);
    return { weekday: part({ weekday: "long" }), day: new Date(time).getDate(), month: part({ month: "long" }) };
  },
};
puzzleName.leaf = date => new Date(`${date}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long" });

export function difficulty(rating, ceiling, spot = null) {
  const kind = outcome(rating);
  if (kind === "above") return `Schwerer als Stufe ${ceiling}, jenseits dessen, was die App bewertet.`;
  if (kind === "beyond") return "Kein einstufiger Schritt löst es zu Ende. In Analyse kannst du mit zweistufigen Annahmen weitermachen.";
  return {
    easier: "Die Schritte sind leichter zu finden als bei den meisten Rätseln dieser Stufe.",
    harder: "Die Schritte sind schwerer zu finden als bei den meisten Rätseln dieser Stufe.",
  }[spot] ?? null;
}

const mistakes = n => plural(n, "Fehler", "Fehler");

export const SOLVE = {
  notes: "Notizen",
  restartQuestion: "Neu beginnen?",
  restartMessage: "Deine Einträge und Notizen verschwinden. „Rückgängig“ holt sie zurück, solange diese Seite geöffnet bleibt.",
  keys: { arrows: "Pfeile", click: "Klick" },
  shortcuts: {
    write: "mit dem gewählten Stift schreiben",
    move: "bewegen", more: "mehr auswählen", place: "setzen", corner: "Eckennotiz oder streichen", centre: "Mittennotiz",
    ask: "warum fragen", erase: "löschen", hint: "Tipp", candidates: "Kandidaten oder Notizen", close: "schließen, dann abwählen", undo: "rückgängig",
  },
  title: "Lösen",
  failed: "Lösen kann nicht starten",
  time: "Zeit",
  showTime: "Die Zeit zeigen",
  hideTime: "Die Zeit verbergen",
  unknown: why => `Seine Stufe ist nicht bekannt: ${why}`,
  several: "Dieses Rätsel hat mehrere Lösungen: Kein Schritt kann es beenden, und Fehler lassen sich nicht prüfen.",
  none: "Dieses Rätsel hat keine Lösung.",
  note: (mode, d) => `${mode === "corner" ? "Eckennotiz" : "Mittennotiz"} ${d}`,
  askKey: (d, cell) => `Fragen, warum ${d} in ${cell} passt oder nicht`,
  place: d => `${d} setzen`,
  giveBack: d => `${d} zurückgeben`,
  crossOut: "Streichen",
  allNine: d => `Alle neun ${d} eingetragen`,
  remove: d => `${d} streichen`,
  undo: "Rückgängig",
  redo: "Wiederholen",
  erase: "Löschen",
  candidates: "Kandidaten",
  strict: "Streng",
  strictAbout: "Nach jedem Zug sagen, ob er einer der leichtesten Schritte war",
  check: "Prüfen",
  checkAbout: "Die Ziffern mit der Lösung abgleichen",
  mistakes: n => (n ? mistakes(n) : "Keine Fehler"),
  checked: n => `Prüfen: ${n ? mistakes(n) : "keine Fehler"}`,
  showMistake: "Den Fehler zeigen",
  rollUp: "Einrollen",
  probe: (d, cell) => `${d} in ${cell}?`,
  whyIs: (d, cell) => `Warum ist ${cell} eine ${d}?`,
  whyNot: (d, cell) => `Warum nicht ${d} in ${cell}?`,
  checking: "Der Zug wird geprüft…",
  wrong: "Falsch, laut Lösung.",
  easiest: idea => `${idea}, einer der leichtesten Schritte hier`,
  notFound: "Kein Schritt, den diese App hier findet. ",
  notEasiest: "Es gab hier leichtere Schritte. ",
  askWhy: "Warum?",
  close: "Schließen",
  wrongDigit: "Eine Ziffer im Gitter ist falsch.",
  looking: "Der leichteste Schritt wird gesucht…",
  lookingAsk: "Suche…",
  proves: stopped => (stopped ? "Ein Schritt beweist es. Die Suche nach einem einfacheren wurde gestoppt." : "Ein Schritt beweist es. Ein einfacherer wird gesucht…"),
  notYet: stopped => (stopped ? "Gestoppt, bevor ein Schritt gefunden war." : "Der einfachste Schritt, der es beweist, wird gesucht…"),
  showStep: "Den Schritt zeigen",
  hideStep: "Den Schritt verbergen",
  stopSearching: "Suche stoppen",
  oneCell: "Eine Ziffer kommt in eine Zelle; Notizen gehen in mehrere.",
  leavesOut: "Das lässt die falsche Ziffer weg.",
  another: level => (level ? `Noch ein Rätsel der Stufe ${level}` : "Noch ein Rätsel"),
  // The writing desk's finished page: the date it was solved, and what follows.
  finished: "Gelöst",
  dated: time => `am ${new Date(time).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" })}`,
  next: "Nächstes Rätsel",
  shelf: level => `Alle Rätsel der Stufe ${level}`,
  restart: "Neu beginnen",
};

// Knackpunkte (views/knackpunkte.js).
export const KNACKPUNKTE = {
  title: "Knackpunkte",
  board: "Knackpunkt",
  missing: "Die Stellungen fehlen.",
  cannotStart: "Knackpunkte kann nicht starten",
  landscape: "Knackpunkte brauchen den ganzen Schreibtisch. Dreh das Gerät ins Querformat oder mach das Fenster größer.",
  rank: "Rang",
  elo: "Elo",
  highest: "Höchster Rang",
  toNext: (points, rank) => `Noch ${points} bis Rang ${rank}`,
  standing: (rank, rating, next) => `Rang ${rank}, ${rating} Elo. ${next}`,
  rules: "Drei Zellen sind gerahmt. In einer davon lässt sich als Nächstes eine Ziffer setzen oder streichen.",
  scoring: "Gesucht ist der leichteste Schritt, ein Fehler kostet Elo. Nimm dir so viel Zeit, wie du magst.",
  begin: "Beginnen",
  loading: "Die Stellung wird aufgebaut…",
  failed: "Die Stellung konnte nicht geladen werden.",
  retry: "Noch einmal",
  phrase: fact => `${fact.digit} in ${cellName(fact.cell)} ${fact.value ? "setzen" : "streichen"}`,
  strikes: d => `${d} streichen`,
  answer: "Antworten",
  checking: "Wird geprüft…",
  decided: "Das steht schon fest.",
  another: "Stimmt! Es geht aber noch einfacher.",
  again: "Bitte noch einmal antworten.",
  give: "Aufgeben",
  giveTitle: "Diesen Knackpunkt aufgeben?",
  giveText: "Das kostet Elo. Danach kannst du dir den Lösungsweg ansehen.",
  giveYes: "Ja, aufgeben",
  keepOn: "Weiterspielen",
  found: "Gefunden!",
  newRank: "Neuer Rang!",
  missed: "Nicht ganz",
  gaveUp: "Aufgegeben",
  right: fact => (fact.value ? `Die ${fact.digit} gehört in ${cellName(fact.cell)}.` : `Die ${fact.digit} fällt in ${cellName(fact.cell)} weg.`),
  wrong: fact => (fact.value ? `Die ${fact.digit} passt nicht in ${cellName(fact.cell)}.` : `Die ${fact.digit} muss in ${cellName(fact.cell)} stehen.`),
  shown: "Der Lösungsweg zeigt dir den Schritt.",
  proof: "Beweis ansehen",
  solution: "Lösungsweg ansehen",
  back: "‹ Zurück",
  next: "Nächste Stellung",
  book: "Zum Buch",
  keys: { digit: "Ziffer wählen", strike: "setzen oder streichen" },
};

export const APP = {
  name: "Sudoku Reasoner",
  home: "Sudoku Reasoner, Start",
  modes: { label: "Modus", page: "Diese Seite", daily: "Heute", book: "Buch", puzzles: "Rätsel", solve: "Lösen", knackpunkte: "Knackpunkte", analyse: "Analyse" },
  keys: "Tastenkürzel",
  settings: "Einstellungen",
  open: "Ein Rätsel öffnen",
  openWide: "Rätsel öffnen…",
  openNarrow: "Öffnen…",
  openAbout: "Füge die 81 Zellen ein oder tippe sie, Zeile für Zeile, mit 0 oder . für eine leere Zelle.",
  cancel: "Abbrechen",
  openButton: "Öffnen",
  cells: n => `${n} von 81 Zellen`,
  pages: (at, total) => `Seite ${at} von ${total}`,
  pagePrevious: "Vorherige Seite",
  pageNext: "Nächste Seite",
  menu: "Menü",
};

export const ENGINE = {
  unreachable: "Die Engine ist nicht erreichbar. Läuft die App noch?",
  refused: status => `Die Engine hat die Anfrage abgelehnt (${status}).`,
  brokeOff: "Die Antwort der Engine brach ab.",
  stopped: why => `Die Engine hat angehalten: ${why || "der Worker ist ausgefallen"}.`,
  start: why => `Die Engine konnte nicht starten: ${why}`,
  store: "Der Speicher des Browsers ließ sich nicht lesen.",
};
