import { describe, expect, it } from "vitest";
import { statBlocks } from "./testParty";
import { chooseAction } from "../src/rules/ai";
import { isReady, getCreature, getWinner } from "../src/rules/creatures";
import { targetDefense } from "../src/rules/combat/modifiers";
import { bestCheck, bestResult, knownDefense, knowsPower } from "../src/rules/knowledge";
import type { GameState } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, patch, posOf, until, use } from "./testBattle";

const PROPHET = statBlocks["cult-prophet"];
const [ERUPTION] = PROPHET.powers;
const { damage } = ERUPTION.zone!;
/** Crystals are things, so they get no turns. */
const withCrystal = (state: GameState): GameState => ({
  ...state,
  creatures: state.creatures.map((c) => (c.id === "crystal" ? { ...c, object: true } : c)),
  turnOrder: state.turnOrder.filter((id) => id !== "crystal"),
});

describe("eruption", () => {
  const start = battle({ prophet: [0, 3], fighter: [6, 3], rogue: [7, 3], runt: [6, 4] });
  const { state, events } = act(start, use("eruption", "fighter", "prophet", { x: 6, y: 3 }));

  it("does nothing at first, except show the party what is coming", () => {
    expect(events).toMatchObject([{ type: "zoneCreated", erupts: true }]);
    expect(getCreature(state, "fighter").hp).toBe(getCreature(start, "fighter").hp);
    expect(knowsPower(state, "cult-prophet", "eruption")).toBe(true);
    expect(isReady(patch(state, "prophet", { actions: getCreature(start, "prophet").actions }), getCreature(start, "prophet"), ERUPTION)).toBe(false);
  });

  it("hurts whoever is still inside at the start of the prophet's next turn, except his allies", () => {
    let now = end(state);
    now = patch(end(now), "rogue", { pos: { x: 8, y: 6 } });
    const last = act(end(now), { type: "endTurn", creatureId: "runt" });
    expect(last.events.map((e) => e.type)).toEqual(["turnStarted", "zoneErupted", "zoneHurt", "damaged"]);
    expect(getCreature(last.state, "fighter").hp).toBe(getCreature(start, "fighter").hp - damage);
    expect(getCreature(last.state, "rogue").hp).toBe(getCreature(start, "rogue").hp);
    expect(getCreature(last.state, "runt").hp).toBe(1);
    expect(last.state.zones).toEqual([]);
  });

  it("never goes off if the prophet falls first", () => {
    let now = patch(end(state), "prophet", { hp: 0 });
    for (let i = 0; i < 3; i++) now = end(now);
    expect(now.zones).toEqual([]);
    expect(getCreature(now, "fighter").hp).toBe(getCreature(start, "fighter").hp);
  });

  it("is something the AI starts with, and walks out of", () => {
    expect(chooseAction(statBlocks, start)).toMatchObject({ powerId: "eruption" });
    const tired = patch(patch(end(state), "runt", { pos: { x: 0, y: 6 } }), "fighter", { actions: { standard: false, move: true, minor: false } });
    const action = chooseAction(statBlocks, { ...tired, pools: { ...tired.pools, heroes: { dailies: 0, actionPoints: 0 } } });
    expect(action.type).toBe("move");
    const { to } = action as { to: { x: number; y: number } };
    expect(tired.zones[0].squares).not.toContainEqual(to);
  });
});

it("the tentacle pulls its target 3 squares, or until something is in the way", () => {
  const pull = (x: number) => until(battle({ prophet: [0, 3], fighter: [x, 3] }), use("grasping-tentacle", "fighter", "prophet"), firstHits);
  expect(posOf(pull(6).state, "fighter")).toEqual({ x: 3, y: 3 });
  expect(posOf(pull(3).state, "fighter")).toEqual({ x: 1, y: 3 });
});

it("the prophet gets two standard actions, or one if he starts his turn dazed", () => {
  const start = battle({ fighter: [8, 6], prophet: [0, 3] });
  expect(getCreature(end(start), "prophet").extraStandard).toBe(true);
  const dazed = patch(start, "prophet", { conditions: [{ type: "dazed", sourceId: "fighter", until: null }] });
  expect(getCreature(end(dazed), "prophet").extraStandard).toBe(false);
});

describe("crystals", () => {
  const start = withCrystal(battle({ fighter: [3, 3], prophet: [8, 6], crystal: [4, 3] }));

  it("add to all the prophet's defenses while they stand", () => {
    const will = (state: GameState) => targetDefense(statBlocks, state, getCreature(state, "prophet"), "will", "normal");
    expect(will(start)).toBe(PROPHET.defenses.will + PROPHET.features!.ward!.bonus);
    expect(will(patch(start, "crystal", { hp: 0 }))).toBe(PROPHET.defenses.will);
  });

  it("can be attacked, but not moved or marked", () => {
    const { state } = until(start, use("tide-of-iron", "crystal"), firstHits);
    expect(getCreature(state, "crystal").hp).toBeLessThan(getCreature(start, "crystal").hp);
    expect(posOf(state, "crystal")).toEqual({ x: 4, y: 3 });
    expect(getCreature(state, "crystal").conditions).toEqual([]);
  });

  it("don't keep the battle going on their own", () => {
    expect(getWinner(start)).toBeNull();
    expect(getWinner(patch(start, "prophet", { hp: 0 }))).toBe("heroes");
  });
});

describe("the transformation", () => {
  const half = PROPHET.maxHp / 2;
  const start = patch(battle({ fighter: [4, 3], rogue: [5, 2], prophet: [5, 3] }), "prophet", {
    hp: half + 1, conditions: [{ type: "slowed", sourceId: "rogue", until: null }],
  });
  const { state, events } = until(start, use("longsword", "prophet"), firstHits);

  it("happens once he is bloodied: he shakes off effects and pushes everyone next to him", () => {
    expect(events.map((e) => e.type)).toContain("transformed");
    expect(getCreature(state, "prophet")).toMatchObject({ statBlockId: "cult-prophet-transformed", conditions: [] });
    expect(posOf(state, "fighter")).toEqual({ x: 2, y: 3 });
    expect(posOf(state, "rogue")).toEqual({ x: 5, y: 0 });
    expect(statBlocks["cult-prophet-transformed"].maxHp).toBe(PROPHET.maxHp);
  });

  it("makes the heroes who are still standing check what he has become, whatever they knew before", () => {
    const INTO = "cult-prophet-transformed";
    const checks = (from: GameState) => {
      const known = { ...from, knowledge: { "cult-prophet": { best: 30, powers: [], defenses: {}, damageTypes: [] } } };
      const result = until(known, use("longsword", "prophet"), firstHits);
      return { ...result, rolls: result.events.flatMap((e) => (e.type === "knowledgeChecked" ? [e] : [])) };
    };
    const both = checks(start);
    expect(both.rolls.map((e) => [e.statBlockId, e.rolls.map((roll) => roll.creatureId)])).toEqual([[INTO, ["fighter", "rogue"]]]);
    expect(bestCheck(both.state, INTO)).toBe(bestResult(both.rolls[0].rolls));
    expect(bestCheck(both.state, INTO)).toBeLessThan(30);
    expect(knownDefense(both.state, statBlocks[INTO], "ac")).toEqual({});
    expect(checks(patch(start, "rogue", { hp: 0 })).rolls.map((e) => e.rolls.map((roll) => roll.creatureId))).toEqual([["fighter"]]);
  });

  it("doesn't happen before that, or twice", () => {
    const early = until(patch(start, "prophet", { hp: PROPHET.maxHp }), use("longsword", "prophet"), firstHits);
    expect(early.events.map((e) => e.type)).not.toContain("transformed");
    expect(act(state, { type: "endTurn", creatureId: "fighter" }).events.map((e) => e.type)).not.toContain("transformed");
  });

  it("lets him attack everyone around him, which respects a mark if the marker is one of them", () => {
    const around = patch(
      { ...patch(patch(state, "fighter", { pos: { x: 4, y: 3 } }), "rogue", { pos: { x: 5, y: 2 } }), turnIndex: 2 },
      "prophet", { conditions: [{ type: "marked", sourceId: "fighter", until: null }] },
    );
    const rolls = (from: GameState, targetId: string) => attacks(act(from, use("lashing-tentacles", targetId, "prophet")).events)
      .flatMap((e) => (e.type === "attackRolled" ? [[e.creatureId, e.kind, e.bonuses.map(({ label }) => label).includes("the mark")]] : []));
    expect(rolls(around, "fighter")).toEqual([["prophet", "normal", false], ["prophet", "normal", false]]);
    expect(rolls(patch(around, "fighter", { pos: { x: 0, y: 6 } }), "rogue")).toEqual([["prophet", "normal", true]]);
  });
});
