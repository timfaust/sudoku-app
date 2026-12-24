// Knackpunkte (docs/GAME.md#knackpunkte): the offline Elo and the choice of
// the next position. Pure: the engine judges the answers and the view stores
// the state under the key "knackpunkte".
//
// The state is { rating, history, current }. The history keeps every finished
// position: { id, rating, effort, outcome, delta, after, at }, `rating` being the
// position's and `after` the player's. An outcome is "solved" or "failed".
// `current` is the open position's { id, notes }, or null.

export const START_RATING = 800;
export const MIN_RATING = 400;
export const MAX_RATING = 2400;
export const RANK_FLOORS = [400, 700, 860, 1020, 1180, 1340, 1500, 1660, 1820, 1980];

export const emptyState = () => ({ rating: START_RATING, history: [], current: null });

// A position as a player's facts (service.position): the digits placed since the givens.
export const factsOf = p => [...p.grid].flatMap((d, cell) =>
  (d !== "0" && p.puzzle[cell] === "0" ? [{ cell, digit: Number(d), value: true }] : []));

// Whether an answer says what the step concludes. In a cell of two candidates,
// placing one and striking the other are the same statement.
export const says = (conclusion, answer, candidates) => conclusion.cell === answer.cell && (
  conclusion.value === answer.value ? conclusion.digit === answer.digit
    : candidates.length === 2 && candidates.includes(answer.digit) && conclusion.digit !== answer.digit);

const clampRating = value => Math.max(MIN_RATING, Math.min(MAX_RATING, Math.round(value)));

export function rankOf(rating) {
  const r = clampRating(rating);
  const idx = RANK_FLOORS.findLastIndex(floor => floor <= r);
  const floor = RANK_FLOORS[idx];
  const ceiling = RANK_FLOORS[idx + 1] ?? MAX_RATING;
  return { rank: idx + 1, floor, ceiling, progress: (r - floor) / (ceiling - floor) };
}

export const expectedScore = (player, position) => 1 / (1 + 10 ** ((position - player) / 400));

// A new player's rating moves fast, a settled one's slowly.
export const kFactor = rated => (rated < 6 ? 64 : rated < 15 ? 40 : 24);

// Open a position, or keep the open one's notes.
export const open = (state, id, notes = {}) => ({ ...state, current: { id, notes } });

// ---------- rating ----------

// Close the open position. A miss and a surrender both count as failed.
export function finish(state, position, outcome, now = Date.now()) {
  if (!["solved", "failed"].includes(outcome)) throw new Error("Unknown outcome");
  const before = state.rating;
  const solved = outcome === "solved";
  const change = Math.round(kFactor(state.history.length) * (Number(solved) - expectedScore(before, position.rating)));
  const after = clampRating(before + (solved ? Math.max(1, change) : Math.min(-1, change)));
  const delta = after - before;
  const result = { id: position.id, rating: position.rating, effort: position.effort, outcome, delta, after, at: now };
  return {
    state: { rating: after, history: [...state.history, result], current: null },
    delta, rankUp: rankOf(after).rank > rankOf(before).rank,
  };
}

// One of the closest fresh positions to the player's rating, rarely by the
// idea just seen. Once the pack is exhausted, missed ones come back first.
export function pickNext(positions, state, { rng = Math.random } = {}) {
  const seen = new Map(state.history.map(r => [r.id, r.outcome]));
  const lastId = state.history.at(-1)?.id;
  const last = positions.find(p => p.id === lastId);
  const others = positions.filter(p => p !== last);
  const fresh = others.filter(p => !seen.has(p.id));
  const scored = (fresh.length ? fresh : others).map(p => {
    const repeat = last && p.ideas.length === 1 && last.ideas.includes(p.ideas[0]) ? 35 : 0;
    const retry = seen.get(p.id) === "failed" ? 40 : 0;
    return { p, score: Math.abs(p.rating - state.rating) + repeat - retry };
  }).sort((a, b) => a.score - b.score);
  const top = scored.slice(0, 5).filter(item => item.score <= scored[0].score + 90);
  return top[Math.floor(rng() * top.length)].p;
}
