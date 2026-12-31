// Moving in parts.
import { expect, it } from "vitest";
import { statBlocks } from "../src/data/statBlocks";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, legalNewMoves } from "../src/rules/combat/legal";
import { getCreature } from "../src/rules/creatures";
import { act, attacks, battle, go, patch, use } from "./testBattle";

const farthest = (state: ReturnType<typeof battle>) => Math.max(0, ...legalMoves(statBlocks, state).map((m) => m.cost));

it("lets a move be taken one square at a time, up to the creature's speed", () => {
  let state = battle({ fighter: [0, 0], g1: [8, 6] });
  for (const x of [1, 2, 3, 4, 5]) {
    expect(farthest(state)).toBe(6 - x);
    state = act(state, go("fighter", x, 0)).state;
    expect(getCreature(state, "fighter").actions).toEqual({ standard: true, move: false, minor: true });
  }
  // Speed 5 is used up. Moving again takes the standard action, and has to be asked for.
  expect(applyAction(statBlocks, state, go("fighter", 6, 0)).ok).toBe(false);
  state = act(state, { type: "move", creatureId: "fighter", to: { x: 6, y: 0 }, newMove: true }).state;
  expect(getCreature(state, "fighter")).toMatchObject({ movementLeft: 4, actions: { standard: false } });
});

it("never gives squares back for returning to where you were", () => {
  let state = battle({ fighter: [0, 0], g1: [8, 6] });
  const left: number[] = [];
  for (const x of [1, 0, 1, 0, 1]) {
    state = act(state, go("fighter", x, 0)).state;
    left.push(getCreature(state, "fighter").movementLeft);
  }
  expect(left).toEqual([4, 3, 2, 1, 0]);
  expect(applyAction(statBlocks, state, go("fighter", 0, 0)).ok).toBe(false);
  expect(getCreature(state, "fighter").actions.standard).toBe(true);
});

it("can start another move with squares left that lead nowhere", () => {
  let state = battle({ fighter: [1, 0], g1: [8, 1] }, ["~~~......", "~~~......"]);
  state = act(act(state, go("fighter", 0, 0)).state, go("fighter", 1, 0)).state;
  expect([getCreature(state, "fighter").movementLeft, legalMoves(statBlocks, state)]).toEqual([1, []]);
  expect(legalNewMoves(statBlocks, state).length).toBeGreaterThan(0);
});

it("ends the move with any other action, but not with an action point", () => {
  const start = patch(battle({ fighter: [2, 3], g1: [4, 3] }), "g1", { hp: 500 });
  const moved = act(start, go("fighter", 3, 3)).state;
  expect(getCreature(moved, "fighter").movementLeft).toBe(4);
  const attacked = act(moved, use("cleave", "g1")).state;
  expect(applyAction(statBlocks, attacked, go("fighter", 2, 3)).ok).toBe(false);

  const refreshed = act(attacked, { type: "spendActionPoint", creatureId: "fighter" }).state;
  const again = act(refreshed, { type: "move", creatureId: "fighter", to: { x: 3, y: 2 }, newMove: true }).state;
  const spent = { ...again, pools: { ...again.pools, heroes: { dailies: 1, actionPoints: 1 } } };
  const free = act(spent, { type: "spendActionPoint", creatureId: "fighter" }).state;
  expect(getCreature(free, "fighter").movementLeft).toBe(4);
});

it("gives each enemy only one opportunity attack, however many parts the move has", () => {
  const start = patch(battle({ fighter: [3, 3], g1: [4, 3] }), "fighter", { hp: 500 });
  const first = act(start, go("fighter", 3, 2));
  const second = act(first.state, go("fighter", 2, 2));
  expect([attacks(first.events).length, attacks(second.events).length]).toEqual([1, 0]);
  expect(getCreature(second.state, "fighter").movementLeft).toBe(3);
});
