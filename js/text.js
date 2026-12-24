// The app's words in the language chosen (D81), and how it reads the engine's
// events before wording them (reading.js). Each language is a module of
// text/ with the same names; `setLanguage` binds them here, and since an
// import is a live binding, every module that imports a name from here reads
// the chosen language's from then on. Callers redraw after a change.

import * as de from "./text/de.js";
import * as en from "./text/en.js";

export * from "./reading.js";

const MODULES = { en, de };

// The languages, each named in its own.
export const LANGUAGES = { en: "English", de: "Deutsch" };

export let
  IDEAS, shapeName, headline, applyLabel, question,
  explanation, stepPhrase, witnessPhrase, effortWords, SEARCH,
  regionName, pluralNames, NEXT_RUNG, SCROLL, scrollText, hintLine, SPOT_ABOUT,
  SETTINGS, SEARCHES, waitLine, climbLine, madeLine, aboveCeiling, ratingName,
  ratingLine, NO_STEP, stopLine, playLine, day, sourceLine, elapsed, NAMES, puzzleName, difficulty, LEGEND, PAD,
  refusal, FAILURE, STRIP, BOARD, STEP, ANALYSE, REGIONS, COMPARE, PUZZLES, SOLVE, KNACKPUNKTE, CALENDAR, APP, ENGINE;

// Bind every name to the language `code`'s words (English when unknown);
// returns the language bound.
export function setLanguage(code) {
  const chosen = MODULES[code] ? code : "en";
  ({
  IDEAS, shapeName, headline, applyLabel, question,
  explanation, stepPhrase, witnessPhrase, effortWords, SEARCH,
  regionName, pluralNames, NEXT_RUNG, SCROLL, scrollText, hintLine, SPOT_ABOUT,
  SETTINGS, SEARCHES, waitLine, climbLine, madeLine, aboveCeiling, ratingName,
  ratingLine, NO_STEP, stopLine, playLine, day, sourceLine, elapsed, NAMES, puzzleName, difficulty, LEGEND, PAD,
  refusal, FAILURE, STRIP, BOARD, STEP, ANALYSE, REGIONS, COMPARE, PUZZLES, SOLVE, KNACKPUNKTE, CALENDAR, APP, ENGINE
  } = MODULES[chosen]);
  return chosen;
}

setLanguage("en");
