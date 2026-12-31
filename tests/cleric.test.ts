import { describe, expect, it } from "vitest";
import { heroes } from "../src/data/heroes";
import { statBlocks } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, legalTargets } from "../src/rules/combat/legal";
import { attackBonus } from "../src/rules/combat/modifiers";
import { basicAttack, defenseOf, getCreature, hasCondition } from "../src/rules/creatures";
import type { GameEvent, GameState } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, firstMisses, patch, posOf, until, use } from "./testBattle";

const power = (id: string) => statBlocks.cleric.powers.find((p) => p.id === id)!;
const cast = (powerId: string, targetId: string) => use(powerId, targetId, "cleric");
const healed = (events: GameEvent[], id: string) =>
  events.flatMap((e) => (e.type === "healed" && e.creatureId === id ? [e.amount] : []))[0];
const damaged = (events: GameEvent[], id: string) =>
  events.flatMap((e) => (e.type === "damaged" && e.creatureId === id ? [e.amount] : []))[0];

it("works out the cleric: strong, tough, armored and not slowed by it", () => {
  expect(heroes.cleric.statBlock).toMatchObject({
    maxHp: 31, speed: 5, initiativeMod: 0,
    defenses: { ac: 17, fortitude: 14, reflex: 11, will: 15 },
    features: { healersLore: 3, standYourGround: 1 },
  });
  expect(power("mace")).toMatchObject({ attack: { bonus: 6 }, hit: [{ dice: "1d8", bonus: 4 }] });
  expect(power("turn-undead")).toMatchObject({ attack: { bonus: 3, vs: "will" }, hit: [{ bonus: 3 }, { squares: 4 }, {}] });
});

describe("Healing Word", () => {
  const start = patch(battle({ cleric: [1, 1], fighter: [3, 1], rogue: [8, 6], g1: [8, 1] }), "fighter", { hp: 5 });

  it("heals a quarter of max HP plus 1d6+3, as a minor action", () => {
    const { state, events } = act(start, cast("healing-word", "fighter"));
    expect(healed(events, "fighter")).toBeGreaterThanOrEqual(7 + 1 + 3);
    expect(healed(events, "fighter")).toBeLessThanOrEqual(7 + 6 + 3);
    expect(getCreature(state, "cleric").actions).toEqual({ standard: true, move: true, minor: false });
  });

  it("works on the cleric and allies in range, but not on enemies or allies too far away", () => {
    expect(legalTargets(statBlocks, start, power("healing-word")).map((c) => c.id)).toEqual(["cleric", "fighter"]);
  });

  it("works twice per battle, once per turn", () => {
    const again = (state: GameState) => applyAction(statBlocks, state, cast("healing-word", "fighter"));
    const nextTurn = (state: GameState) => end(end(end(end(state))));
    let { state } = act(start, cast("healing-word", "fighter"));
    expect(again(state).ok).toBe(false);
    state = act(nextTurn(state), cast("healing-word", "fighter")).state;
    expect(again(nextTurn(state)).ok).toBe(false);
  });

  it("is what the AI does first when an ally is bloodied", () => {
    expect(chooseAction(statBlocks, start)).toMatchObject({ powerId: "healing-word", targetId: "fighter" });
  });
});

describe("cleric attacks", () => {
  const start = patch(battle({ cleric: [3, 3], fighter: [4, 2], g1: [4, 3], rogue: [0, 6] }), "g1", { hp: 500 });

  it("Righteous Brand gives the closest ally +3 to hit the target in melee", () => {
    const { state } = until(start, cast("righteous-brand", "g1"), firstHits);
    const bonus = (id: string, s: GameState) => {
      const attacker = getCreature(s, id);
      return attackBonus(statBlocks, s, attacker, basicAttack(statBlocks, attacker)!, getCreature(s, "g1"), "normal").bonus;
    };
    expect(bonus("fighter", state) - bonus("fighter", start)).toBe(3);
    expect(bonus("rogue", state) - bonus("rogue", start)).toBe(0);
  });

  it("Priest's Shield gives +1 AC to the cleric and an ally beside him", () => {
    const { state } = until(start, cast("priests-shield", "g1"), firstHits);
    const gain = (id: string) =>
      defenseOf(statBlocks, getCreature(state, id), "ac") - defenseOf(statBlocks, getCreature(start, id), "ac");
    expect(["cleric", "fighter", "rogue"].map(gain)).toEqual([1, 1, 0]);
  });

  it("Healing Strike marks the target and heals whoever is worst hurt, only on a hit", () => {
    const hurt = patch(patch(start, "fighter", { hp: 20 }), "rogue", { hp: 5 });
    const hit = until(hurt, cast("healing-strike", "g1"), firstHits);
    expect(hasCondition(getCreature(hit.state, "g1"), "marked")).toBe(true);
    expect(healed(hit.events, "rogue")).toBe(6 + 3);
    expect(until(hurt, cast("healing-strike", "g1"), firstMisses).events.some((e) => e.type === "healed")).toBe(false);
  });

  it("Beacon of Hope weakens on a hit, and always heals and boosts later healing", () => {
    const hurt = patch(start, "fighter", { hp: 5 });
    const miss = until(hurt, cast("beacon-of-hope", "g1"), firstMisses);
    expect(healed(miss.events, "fighter")).toBe(5 + 3);
    expect(healed(act(miss.state, cast("healing-word", "fighter")).events, "fighter")).toBeGreaterThanOrEqual(7 + 1 + 3 + 5);

    let { state } = until(hurt, cast("beacon-of-hope", "g1"), firstHits);
    state = end(end(state)); // the goblin's turn
    const { state: after, events } = until(state, use("notched-blade", "fighter", "g1"), firstHits);
    expect(damaged(events, "fighter")).toBeLessThanOrEqual(5); // half of 1d8+3
    expect(hasCondition(getCreature(end(after), "g1"), "weakened")).toBe(false);
  });
});

describe("Turn Undead", () => {
  const start = battle({ cleric: [3, 3], guard: [4, 3], bones: [3, 5], g1: [2, 3], fighter: [0, 0] });

  it("hits only undead, pushing and immobilizing them", () => {
    const { state, events } = until(start, cast("turn-undead", "guard"), firstHits);
    expect(attacks(events).map((e) => e.targetId).sort()).toEqual(["bones", "guard"]);
    expect(posOf(state, "guard")).toEqual({ x: 8, y: 3 });
    const guardsTurn = { ...state, turnIndex: state.turnOrder.indexOf("guard") };
    expect(legalMoves(statBlocks, guardsTurn)).toEqual([]);
  });

  it("does half damage on a miss, but never to minions", () => {
    const missed = until(start, cast("turn-undead", "guard"), ({ events }) => attacks(events).every((e) => e.outcome === "miss"));
    expect(damaged(missed.events, "guard")).toBeGreaterThan(0);
    expect(getCreature(missed.state, "bones").hp).toBe(1);
  });

  it("has no targets among the living", () => {
    const goblins = battle({ cleric: [3, 3], g1: [4, 3] });
    expect(legalTargets(statBlocks, goblins, power("turn-undead"))).toEqual([]);
  });
});

it("dwarves use Second Wind as a minor action and shrug off a 1-square push", () => {
  const { state } = act(battle({ cleric: [1, 1], g1: [5, 5] }), cast("second-wind", "cleric"));
  expect(getCreature(state, "cleric").actions).toEqual({ standard: true, move: true, minor: false });

  // Put the dwarf on the other side, to be pushed by the fighter.
  const foes = patch(battle({ fighter: [3, 3], cleric: [4, 3], g1: [8, 6] }), "cleric", { team: "monsters" });
  expect(posOf(until(foes, use("tide-of-iron", "cleric"), firstHits).state, "cleric")).toEqual({ x: 4, y: 3 });
});
