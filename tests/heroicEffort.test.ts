import { describe, expect, it } from "vitest";
import { heroes, testChoices } from "./testParty";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocksWith } from "../src/data/statBlocks";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, defaultChoices, problemsWith, readChoices } from "../src/rules/character/choices";
import { applyAction } from "../src/rules/combat/engine";
import { getCreature } from "../src/rules/creatures";
import type { Action, GameState, Offer } from "../src/rules/types";
import { attacks, battle, end, go, patch, use } from "./testBattle";

const { fighter } = heroOptions;
const choices = { ...testChoices.fighter, heroicEffort: true, atWills: ["cleave", "tide-of-iron"] };
const hero = buildHero(applyChoices(fighter, choices));
const statBlocks = statBlocksWith({ ...heroes, fighter: hero });
const swing = use("longsword", "g1"); // +8 or so against the raider's AC of 15

/** Act with every die roll, and keep the results where Heroic Effort was offered. */
function tries(state: GameState, action: Action, answer: boolean) {
  return Array.from({ length: 300 }, (_, rng) => {
    const offers: Offer[] = [];
    const result = applyAction(statBlocks, { ...state, rng }, action, (offer) => offers.push(offer) > 0 && answer);
    if (!result.ok) throw new Error(result.reason);
    return { ...result, offers, rolls: attacks(result.events) };
  });
}

describe("Heroic Effort", () => {
  const start = battle({ fighter: [3, 3], g1: [4, 3] });

  it("replaces the third at-will", () => {
    expect(problemsWith(fighter, choices)).toEqual([]);
    expect(problemsWith(fighter, { ...testChoices.fighter, heroicEffort: true })).toEqual(["Too many at-will powers: the limit is 2"]);
    expect(readChoices(fighter, JSON.parse(JSON.stringify(choices)))).toEqual(choices);
    expect(hero.statBlock.features?.heroicEffort).toBe(true);
    expect(heroes.fighter.statBlock.features?.heroicEffort).toBeUndefined();
    expect(readChoices(heroOptions.rogue, { ...defaultChoices(heroOptions.rogue), heroicEffort: true })?.heroicEffort).toBe(false);
  });

  it("adds 4 to the same roll, whether or not that is enough", () => {
    const used = tries(start, swing, true).filter(({ offers }) => offers.length > 0);
    for (const { rolls: [first, second], events, state } of used) {
      expect(first.outcome).toBe("miss");
      expect([second.roll, second.total]).toEqual([first.roll, first.total + 4]);
      expect(second.outcome).toBe(second.total >= 15 ? "hit" : "miss");
      expect(events.some((e) => e.type === "damaged")).toBe(second.total >= 15);
      expect(getCreature(state, "fighter").usedPowers).toContain("heroic-effort");
    }
    expect(new Set(used.map(({ rolls }) => rolls[1].outcome))).toEqual(new Set(["hit", "miss"]));
  });

  it("is offered on misses except a 1, and only once per battle", () => {
    for (const { rolls, offers, state } of tries(start, swing, false)) {
      expect(offers).toHaveLength(rolls[0].outcome === "miss" && rolls[0].roll !== 1 ? 1 : 0);
      expect(getCreature(state, "fighter").usedPowers).not.toContain("heroic-effort");
    }
    const spent = patch(start, "fighter", { usedPowers: ["heroic-effort"] });
    expect(tries(spent, swing, true).every(({ offers }) => offers.length === 0)).toBe(true);
  });

  it("isn't offered when you already know it can't help", () => {
    const known = { ...start, knowledge: { "goblin-raider": { best: 0, powers: [], defenses: { ac: { min: 15, max: 15 } }, damageTypes: [] } } };
    for (const { rolls, offers } of tries(known, swing, false)) {
      expect(offers).toHaveLength(rolls[0].roll !== 1 && rolls[0].total >= 11 && rolls[0].total < 15 ? 1 : 0);
    }
  });

  it("works on opportunity attacks, and then Combat Superiority stops the enemy", () => {
    const used = tries(end(start), go("g1", 7, 3), true).filter(({ offers }) => offers.length > 0);
    const hits = used.filter(({ rolls }) => rolls[1].outcome === "hit");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every(({ rolls, events }) => rolls[1].kind === "opportunity" && events.some((e) => e.type === "stopped" || e.type === "defeated"))).toBe(true);
  });
});
