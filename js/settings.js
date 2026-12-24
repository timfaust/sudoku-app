// The app's settings, the store's key "settings", and their sheet behind the
// app bar's settings icon (index.html).

import { h, keepFocus, wordSwitch } from "./dom.js";
import { VERSION } from "./engine.js";
import * as store from "./store.js";
import { LANGUAGES, SETTINGS, setLanguage } from "./text.js";

const KEY = "settings";
const THEME_CACHE = "sudoku-theme";
const THEMES = { system: "system", light: "light", dark: "dark" };
const BAR_COLOR = "#1d4038";
const DARK = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
let dusk = false; // the screen shown is always at dusk (Knackpunkte)
let current = { language: null, theme: "system", desk: "plain", writingSound: false };
const listeners = new Set();

const browser = () => (globalThis.navigator?.languages ?? [])
  .map(tag => tag.slice(0, 2).toLowerCase()).find(code => code in LANGUAGES) ?? "en";

const chosenTheme = () => (current.theme in THEMES ? current.theme : "system");

function cacheTheme(value) {
  try {
    if (value === "light" || value === "dark") globalThis.localStorage?.setItem(THEME_CACHE, value);
    else globalThis.localStorage?.removeItem(THEME_CACHE);
  } catch {}
}

function applyTheme() {
  if (!globalThis.document) return;
  const value = chosenTheme();
  if (value === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
  const resolved = value === "system" ? (DARK?.matches ? "dark" : "light") : value;
  document.documentElement.dataset.light = dusk || resolved === "dark" ? "evening" : "day";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR);
}

export function atDusk(on) {
  dusk = on;
  applyTheme();
}

function bind() {
  const code = setLanguage(current.language ?? browser());
  if (globalThis.document) document.documentElement.lang = code;
  applyTheme();
}

bind();
DARK?.addEventListener?.("change", () => { if (chosenTheme() === "system") applyTheme(); });

export const ready = store.get(KEY).then(saved => {
  current = { ...current, ...saved };
  cacheTheme(chosenTheme());
  bind();
});

export const brushed = () => current.desk === "brush";
export const writingSound = () => current.writingSound;
export const theme = () => chosenTheme();
export const onChange = listener => listeners.add(listener);

function set(name, value) {
  current = { ...current, [name]: value };
  store.set(KEY, current);
  if (name === "theme") cacheTheme(chosenTheme());
  bind();
  drawSheet();
  if (name === "language" || name === "desk") listeners.forEach(listener => listener());
}

export function drawSheet() {
  const choice = (name, chosen, values, words) => wordSwitch(SETTINGS[name].name,
    Object.entries(values).map(([label, value]) => ({
      chosen: chosen === value, content: words[label], "data-focus": `setting-${name}-${label}`,
      lang: name === "language" ? value : null, onclick: () => set(name, value),
    })));
  const codes = Object.fromEntries(Object.keys(LANGUAGES).map(code => [code, code]));
  keepFocus(() => document.querySelector("#settings")?.replaceChildren(h("dl", {},
    h("dt", {}, SETTINGS.language.name),
    h("dd", {}, choice("language", current.language ?? browser(), codes, LANGUAGES)),
    h("dt", {}, SETTINGS.theme.name),
    h("dd", {}, choice("theme", chosenTheme(), THEMES, SETTINGS.theme.choices)),
    h("dt", {}, SETTINGS.desk.name),
    h("dd", {}, choice("desk", current.desk, { brush: "brush", plain: "plain" }, SETTINGS.desk.choices)),
    h("dt", {}, SETTINGS.writingSound.name),
    h("dd", {}, choice("writingSound", writingSound(), { off: false, on: true }, SETTINGS.writingSound.choices)),
    VERSION === null ? null : [h("dt", {}, SETTINGS.version), h("dd", { class: "meta" }, VERSION)])));
}
