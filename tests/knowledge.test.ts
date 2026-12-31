import { describe, expect, it } from "vitest";
import { battles } from "../src/data/battles";
import { heroes } from "../src/data/heroes";
import { statBlocks } from "../src/data/statBlocks";
import { startBattle } from "../src/rules/combat/turns";
import { bestCheck, knownDefense, knowsDefense, knowsPower, knowsType, learnFrom } from "../src/rules/knowledge";
import type { GameEvent, GameState } from "../src/rules/types";
import { act, battle, end, use } from "./testBattle";

const RAIDER = "goblin-raider";
const withCheck = (state: GameState, best: number): GameState => ({ ...state, knowledge: { [RAIDER]: { best, powers: [], defenses: {} } } });

describe("monster knowledge", () => {
  it("gives heroes skills from their ability, training and race", () => {
    expect(heroes.fighter.statBlock.skills).toMatchObject({ arcana: 0, dungeoneering: 2, nature: 7, religion: 0 });
    expect(heroes.rogue.statBlock.skills).toMatchObject({ dungeoneering: 5, nature: 0 });
    expect(heroes.cleric.statBlock.skills).toMatchObject({ arcana: 4, religion: 4 });
    expect(heroes.wizard.statBlock.skills).toMatchObject({ arcana: 11, nature: 7 });
  });

  it("rolls once per hero for each kind of monster, and keeps the best", () => {
    const { map, spawns } = battles[0];
    const { state, events } = startBattle(statBlocks, map, spawns, 7);
    const checks = events.flatMap((e) => (e.type === "knowledgeChecked" ? [e] : []));
    expect(checks.map((e) => [e.statBlockId, e.skill, e.rolls.length])).toEqual([
      ["cult-brute", "dungeoneering", 2], ["cult-slinger", "dungeoneering", 2], ["cult-initiate", "dungeoneering", 2],
    ]);
    for (const { statBlockId, rolls } of checks) {
      expect(bestCheck(state, statBlockId)).toBe(Math.max(...rolls.map((roll) => roll.total)));
    }
  });

  it("tells you what it is at 15, and its powers and defenses at 20", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3] });
    const known = (best: number) => {
      const state = withCheck(start, best);
      return [knowsType(state, RAIDER), knowsPower(state, RAIDER, "notched-blade"), knowsDefense(state, statBlocks[RAIDER], "ac")];
    };
    expect([14, 15, 19, 20].map(known)).toEqual([
      [false, false, false], [true, false, false], [true, false, false], [true, true, true],
    ]);
  });

  it("teaches you powers you see, and something about defenses you attack", () => {
    let state = withCheck(battle({ fighter: [3, 3], g1: [4, 3] }), 0);
    ({ state } = act(state, use("longsword", "g1")));
    expect(knownDefense(state, statBlocks[RAIDER], "ac")).not.toEqual({});
    expect(knownDefense(state, statBlocks[RAIDER], "will")).toEqual({});
    expect(knowsPower(state, RAIDER, "notched-blade")).toBe(false);
    ({ state } = act(end(state), use("notched-blade", "fighter", "g1")));
    expect(knowsPower(state, RAIDER, "notched-blade")).toBe(true);
    expect(knowsType(state, RAIDER)).toBe(false);
  });

  it("narrows a defense down from hits and misses", () => {
    let state = withCheck(battle({ fighter: [3, 3], g1: [4, 3] }), 0);
    type Attack = Extract<GameEvent, { type: "attackRolled" }>;
    // The raider's AC is 15.
    const after = (roll: number, total: number, outcome: Attack["outcome"], defense = 15) => {
      state = learnFrom(statBlocks, state, [{
        type: "attackRolled", creatureId: "fighter", targetId: "g1", powerId: "longsword",
        roll, total, vs: "ac", defense, outcome, kind: "normal", advantage: null, bonuses: [],
      }]);
      return knownDefense(state, statBlocks[RAIDER], "ac");
    };
    expect(after(1, 9, "miss")).toEqual({}); // a 1 always misses
    expect(after(12, 20, "hit")).toEqual({ max: 20 });
    expect(after(4, 12, "miss")).toEqual({ min: 13, max: 20 });
    expect(after(14, 22, "hit")).toEqual({ min: 13, max: 20 });
    expect(after(10, 18, "hit", 17)).toEqual({ min: 13, max: 16 }); // it had +2 at the time
    expect(after(20, 13, "hit")).toEqual({ min: 14, max: 16 }); // a 20 that isn't a critical
    expect(after(7, 15, "hit")).toEqual({ min: 14, max: 15 });
    expect(knowsDefense(state, statBlocks[RAIDER], "ac")).toBe(false);
    expect(after(6, 14, "miss")).toEqual({ min: 15, max: 15 });
    expect(knowsDefense(state, statBlocks[RAIDER], "ac")).toBe(true);
  });

  it("has a skill and a type for every monster", () => {
    for (const block of Object.values(statBlocks)) {
      if (!block.skills) expect([block.id, Boolean(block.knowledge && block.type)]).toEqual([block.id, true]);
    }
  });
});
