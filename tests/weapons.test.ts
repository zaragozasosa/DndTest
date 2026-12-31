import { describe, expect, it } from "vitest";
import { statBlocks } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { flankingPartner } from "../src/rules/combat/modifiers";
import { getCreature } from "../src/rules/creatures";
import type { Action, GameState } from "../src/rules/types";
import { act, attacks, battle, end, go, patch, use, withBow } from "./testBattle";

const change = (weapon: string, creatureId = "rogue"): Action => ({ type: "switchWeapon", creatureId, weapon });
const allowed = (state: GameState, action: Action) => applyAction(statBlocks, state, action).ok;

describe("switching weapons", () => {
  const start = battle({ rogue: [0, 3], g1: [6, 3] });
  const shoot = use("sly-flourish-crossbow", "g1", "rogue");

  it("costs a minor action, and decides which attacks you can make", () => {
    expect(allowed(start, shoot)).toBe(false);
    const { state, events } = act(start, change("Hand crossbow"));
    expect(events).toEqual([{ type: "weaponSwitched", creatureId: "rogue", weapon: "Hand crossbow" }]);
    expect(getCreature(state, "rogue").actions).toEqual({ standard: true, move: true, minor: false });
    expect(allowed(state, shoot)).toBe(true);
    const near = patch(state, "g1", { pos: { x: 1, y: 3 } });
    expect(allowed(near, use("short-sword", "g1", "rogue"))).toBe(false);
    // Only one minor action a turn.
    expect(allowed(state, change("Short sword"))).toBe(false);
    expect(allowed(end(end(state)), change("Short sword"))).toBe(true);
  });

  it("only offers weapons the hero carries and isn't holding", () => {
    expect([allowed(start, change("Short sword")), allowed(start, change("Longsword"))]).toEqual([false, false]);
  });

  it("gives the rogue a ranged basic attack with the crossbow", () => {
    const basic = use("crossbow", "g1", "rogue");
    expect(allowed(start, basic)).toBe(false);
    const [attack] = attacks(act(withBow(start), basic).events);
    expect(attack).toMatchObject({ creatureId: "rogue", vs: "ac" });
    expect(statBlocks.rogue.powers.find((power) => power.id === "crossbow")).toMatchObject({
      attack: { bonus: 6 }, target: { type: "ranged", range: 10 }, hit: [{ dice: "1d6", bonus: 4 }],
    });
  });

  it("applies to the fighter's handaxe too", () => {
    const fighter = battle({ fighter: [0, 3], g1: [4, 3] });
    expect(allowed(fighter, use("handaxe", "g1"))).toBe(false);
    expect(allowed(act(fighter, change("Handaxe", "fighter")).state, use("handaxe", "g1"))).toBe(true);
  });
});

describe("with a ranged weapon out", () => {
  const passing = (state: GameState) => attacks(act(state, go("g1", 5, 1)).events).length;
  const beside = battle({ g1: [4, 3], rogue: [3, 3] });

  it("you don't get opportunity attacks", () => {
    expect(passing(beside)).toBe(1);
    expect(passing(withBow(beside))).toBe(0);
  });

  it("you don't help an ally flank", () => {
    const state = battle({ fighter: [5, 3], g1: [4, 3], rogue: [3, 3] });
    const partner = (s: GameState) => flankingPartner(statBlocks, s, getCreature(s, "fighter"), getCreature(s, "g1"))?.id;
    expect([partner(state), partner(withBow(state))]).toEqual(["rogue", undefined]);
  });
});

it("the AI switches to shoot when it can't reach anyone, and back when it has a minor action to spare", () => {
  const far = patch(battle({ rogue: [0, 3], g1: [8, 3] }), "rogue", { actions: { standard: true, move: false, minor: true } });
  expect(chooseAction(statBlocks, far)).toEqual(change("Hand crossbow"));
  const done = patch(withBow(far), "rogue", { actions: { standard: false, move: false, minor: true } });
  const spent = { ...done, pools: { ...done.pools, heroes: { dailies: 0, actionPoints: 0 } } };
  expect(chooseAction(statBlocks, spent)).toEqual(change("Short sword"));
});
