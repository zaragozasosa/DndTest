import { describe, expect, it } from "vitest";
import { heroes, testChoices } from "./testParty";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocks } from "./testParty";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, legalTargets, opportunityAttackers } from "../src/rules/combat/legal";
import { attackBonus } from "../src/rules/combat/modifiers";
import { basicAttack, defenseOf, getCreature, hasCondition } from "../src/rules/creatures";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, problemsWith, readChoices } from "../src/rules/character/choices";
import type { GameEvent, GameState } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, firstMisses, patch, posOf, until, use } from "./testBattle";

const power = (id: string) => statBlocks.cleric.powers.find((p) => p.id === id)!;
const cast = (powerId: string, targetId: string) => use(powerId, targetId, "cleric");
const healed = (events: GameEvent[], id: string) =>
  events.flatMap((e) => (e.type === "healed" && e.creatureId === id ? [e.amount] : []))[0];
const damaged = (events: GameEvent[], id: string) =>
  events.flatMap((e) => (e.type === "damaged" && e.creatureId === id ? [e.amount] : []))[0];

it("works out the cleric: strong, armored and not slowed by it", () => {
  expect(heroes.cleric.statBlock).toMatchObject({
    maxHp: 26, speed: 5, initiativeMod: 0,
    defenses: { ac: 19, fortitude: 14, reflex: 10, will: 15 },
    features: { battleLore: 2, standYourGround: 1 },
  });
  expect(power("melee-basic")).toMatchObject({ target: { reach: 2 }, attack: { bonus: 7 }, hit: [{ dice: "1d10", bonus: 4 }] });
  expect(power("turn-undead")).toMatchObject({ attack: { bonus: 3, vs: "will" }, hit: [{ bonus: 3 }, { squares: 4 }, {}] });
});

describe("Healing Word", () => {
  const start = patch(battle({ cleric: [1, 1], fighter: [3, 1], rogue: [8, 6], g1: [8, 1] }), "fighter", { hp: 5 });

  it("heals a quarter of max HP plus 1d6, as a minor action", () => {
    const { state, events } = act(start, cast("healing-word", "fighter"));
    expect(healed(events, "fighter")).toBeGreaterThanOrEqual(7 + 1);
    expect(healed(events, "fighter")).toBeLessThanOrEqual(7 + 6);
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

describe("Battle Cleric's Lore", () => {
  it("gives whoever is healed +2 to hit until the end of the cleric's next turn", () => {
    const start = patch(battle({ cleric: [1, 1], fighter: [3, 1], g1: [4, 1] }), "fighter", { hp: 5 });
    const bonus = (s: GameState) => {
      const fighter = getCreature(s, "fighter");
      return attackBonus(statBlocks, s, fighter, basicAttack(statBlocks, fighter)!, getCreature(s, "g1"), "normal").bonus;
    };
    let { state } = act(start, cast("healing-word", "fighter"));
    expect(bonus(state) - bonus(start)).toBe(2);
    state = end(end(end(state))); // back to the cleric
    expect(bonus(state) - bonus(start)).toBe(2);
    expect(bonus(end(state)) - bonus(start)).toBe(0);
  });
});

describe("the greatspear", () => {
  it("attacks from 2 squares away, but only gets opportunity attacks next to the cleric", () => {
    const state = battle({ cleric: [2, 3], g1: [4, 3], fighter: [0, 0] });
    const goblinsTurn = { ...state, turnIndex: state.turnOrder.indexOf("g1") };
    expect(legalTargets(statBlocks, state, power("righteous-brand")).map((c) => c.id)).toEqual(["g1"]);
    expect(legalTargets(statBlocks, patch(state, "g1", { pos: { x: 5, y: 3 } }), power("righteous-brand"))).toEqual([]);
    const goblin = getCreature(state, "g1");
    expect(opportunityAttackers(statBlocks, goblinsTurn, goblin, goblin.pos)).toEqual([]);
    expect(opportunityAttackers(statBlocks, goblinsTurn, goblin, { x: 3, y: 3 }).map((c) => c.id)).toEqual(["cleric"]);
  });

  it("needs its feat, and other weapons and lores give other numbers", () => {
    const options = heroOptions.cleric;
    const choices = testChoices.cleric;
    expect(problemsWith(options, choices)).toEqual([]);
    expect(problemsWith(options, { ...choices, feats: ["toughness"] })).toEqual(["Greatspear needs the Weapon Proficiency feat"]);
    const other = { ...choices, weapon: "Warhammer", feats: ["toughness"], build: "healers-lore" };
    expect(problemsWith(options, other)).toEqual([]);
    const { statBlock } = buildHero(applyChoices(options, other));
    expect(statBlock).toMatchObject({ defenses: { ac: 16 }, features: { healersLore: 3 } });
    expect(statBlock.features?.battleLore).toBeUndefined();
    // +1 damage for holding it in both hands.
    expect(statBlock.powers[0]).toMatchObject({ target: { reach: 1 }, attack: { bonus: 6 }, hit: [{ dice: "1d10", bonus: 5 }] });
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
    expect(healed(hit.events, "rogue")).toBe(6);
    expect(until(hurt, cast("healing-strike", "g1"), firstMisses).events.some((e) => e.type === "healed")).toBe(false);
  });

  it("Beacon of Hope weakens on a hit, and always heals and boosts later healing", () => {
    const hurt = patch(start, "fighter", { hp: 5 });
    const miss = until(hurt, cast("beacon-of-hope", "g1"), firstMisses);
    expect(healed(miss.events, "fighter")).toBe(5);
    expect(healed(act(miss.state, cast("healing-word", "fighter")).events, "fighter")).toBeGreaterThanOrEqual(7 + 1 + 5);

    let { state } = until(hurt, cast("beacon-of-hope", "g1"), firstHits);
    state = end(end(state)); // the goblin's turn
    const { state: after, events } = until(state, use("notched-blade", "fighter", "g1"), firstHits);
    expect(damaged(events, "fighter")).toBeLessThanOrEqual(5); // half of 1d8+3
    expect(hasCondition(getCreature(end(after), "g1"), "weakened")).toBe(false);
  });
});

describe("Cause Fear", () => {
  const options = heroOptions.cleric;
  const choices = { ...testChoices.cleric, encounter: "cause-fear" };
  const { statBlock } = buildHero(applyChoices(options, choices));
  const blocks = { ...statBlocks, cleric: statBlock };
  const scare = (state: GameState, wanted: "hit" | "miss", also?: (events: GameEvent[]) => boolean) => {
    for (let rng = 0; rng < 2000; rng++) {
      const result = applyAction(blocks, { ...state, rng }, cast("cause-fear", "g1"));
      if (!result.ok) throw new Error(result.reason);
      if (attacks(result.events).find((e) => e.powerId === "cause-fear")?.outcome === wanted && (!also || also(result.events))) return result;
    }
    throw new Error("No seed gave the wanted result");
  };

  it("takes the place of Healing Strike, and is remembered", () => {
    const ids = statBlock.powers.map((p) => p.id);
    expect(ids).toContain("cause-fear");
    expect(ids).not.toContain("healing-strike");
    expect(ids).toContain("turn-undead");
    expect(problemsWith(options, choices)).toEqual([]);
    expect(readChoices(options, choices)?.encounter).toBe("cause-fear");
    expect(readChoices(options, { ...choices, encounter: undefined })?.encounter).toBe("healing-strike");
  });

  it("makes the target run its speed + 1 on a hit, and nothing on a miss", () => {
    const start = battle({ cleric: [0, 3], g1: [2, 3] }, Array.from({ length: 7 }, () => ".".repeat(15)));
    const speed = statBlocks["goblin-raider"].speed;
    expect(posOf(scare(start, "hit").state, "g1").x).toBe(2 + speed + 1);
    expect(posOf(scare(start, "miss").state, "g1")).toEqual({ x: 2, y: 3 });
    const cornered = patch(patch(start, "cleric", { pos: { x: 5, y: 3 } }), "g1", { pos: { x: 14, y: 3 } });
    expect(posOf(scare(cornered, "hit").state, "g1")).toEqual({ x: 14, y: 3 });
  });

  it("gives allies next to the target opportunity attacks, but not the cleric, whose turn it is", () => {
    const start = patch(battle({ cleric: [2, 3], g1: [3, 3], fighter: [4, 4], rogue: [0, 0] }), "g1", { hp: 500 });
    const free = (all: GameEvent[]) => attacks(all).filter((e) => e.kind === "opportunity" && e.targetId === "g1");
    const { state, events } = scare(start, "hit", (all) => free(all)[0]?.outcome === "hit");
    expect(free(events).map((e) => e.creatureId)).toEqual(["fighter"]);
    // The fighter's Combat Superiority stops it before it gets away.
    expect(posOf(state, "g1")).toEqual({ x: 3, y: 3 });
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
