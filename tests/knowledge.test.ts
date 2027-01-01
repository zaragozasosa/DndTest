import { describe, expect, it } from "vitest";
import { battles } from "../src/data/battles";
import { heroes } from "./testParty";
import { statBlocks } from "./testParty";
import { startBattle } from "../src/rules/combat/turns";
import { bestCheck, bestResult, knownDefense, knowsDamageType, knowsDefense, knowsPower, knowsType, learnFrom } from "../src/rules/knowledge";
import type { GameEvent, GameState } from "../src/rules/types";
import { act, battle, end, use } from "./testBattle";

const RAIDER = "goblin-raider";
const withCheck = (state: GameState, best: number): GameState => ({ ...state, knowledge: { [RAIDER]: { best, powers: [], defenses: {}, damageTypes: [] } } });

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
    expect(checks.map((e) => [e.statBlockId, ...e.rolls.map((roll) => roll.skill)])).toEqual([
      ["cult-brute", "dungeoneering", "dungeoneering"], ["cult-slinger", "dungeoneering", "dungeoneering"],
      ["cult-initiate", "dungeoneering", "dungeoneering"],
    ]);
    for (const { statBlockId, rolls } of checks) {
      expect(bestCheck(state, statBlockId)).toBe(bestResult(rolls));
    }
  });

  it("lets each hero use their best skill for it", () => {
    const { map, spawns } = battles.find((battle) => battle.id === "crypt")!;
    const { events } = startBattle(statBlocks, map, spawns, 7);
    const skills = (id: string) => events.flatMap((e) => (e.type === "knowledgeChecked" && e.statBlockId === id ? e.rolls.map((roll) => roll.skill) : []));
    // The cleric is trained in Religion, but dwarves have a bonus to Dungeoneering.
    expect(skills("cult-necromancer")).toEqual(["dungeoneering", "dungeoneering", "dungeoneering"]);
    // Tied, so it is the first one the monster lists.
    expect(skills("crumbling-skeleton")).toEqual(["religion", "religion", "religion"]);
  });

  it("covers the prophet's crystals, once for both", () => {
    const { map, spawns } = battles.find((battle) => battle.id === "ritual")!;
    const { events } = startBattle(statBlocks, map, spawns, 7);
    const checks = events.flatMap((e) => (e.type === "knowledgeChecked" && e.statBlockId === "cult-crystal" ? [e] : []));
    expect(checks.map(({ rolls }) => rolls.map((roll) => [roll.creatureId, roll.skill]))).toEqual([
      [["fighter", "dungeoneering"], ["rogue", "dungeoneering"], ["cleric", "dungeoneering"], ["wizard", "arcana"]],
    ]);
  });

  it("tells you what it is at 15, its powers at 20, and its weaknesses at 25, but never its defenses", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3] });
    const known = (best: number) => {
      const state = withCheck(start, best);
      return [knowsType(state, RAIDER), knowsPower(state, RAIDER, "notched-blade"), knowsDefense(state, statBlocks[RAIDER], "ac"), knowsDamageType(state, RAIDER, "fire")];
    };
    expect([14, 15, 19, 20, 24, 25].map(known)).toEqual([
      [false, false, false, false], [true, false, false, false], [true, false, false, false],
      [true, true, false, false], [true, true, false, false], [true, true, false, true],
    ]);
  });

  it("tells you all a check can on a natural 20, however low the bonus", () => {
    const { map, spawns } = battles.find((battle) => battle.id === "crypt")!;
    for (let seed = 1; seed < 500; seed++) {
      const { state, events } = startBattle(statBlocks, map, spawns, seed);
      const [check] = events.flatMap((e) => (e.type === "knowledgeChecked" && e.statBlockId === "skeleton-guard" ? [e] : []));
      const { rolls } = check;
      // The rogue has -1, so only a natural 20 can make 19.
      const lucky = rolls.some((roll) => roll.creatureId === "rogue" && roll.total === 19);
      if (!lucky || rolls.some(({ creatureId, natural20 }) => natural20 && creatureId !== "rogue")) continue;
      expect(knowsDamageType(state, "skeleton-guard", "radiant")).toBe(true);
      return;
    }
    throw new Error("The rogue never rolled a 20");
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
      if (!block.skills && block.powers.length > 0) expect([block.id, Boolean(block.knowledge && block.type)]).toEqual([block.id, true]);
    }
  });
});
