import { describe, expect, it } from "vitest";
import { statBlocks } from "./testParty";
import { nimbleDodge } from "../src/data/feats";
import { heroOptions } from "../src/data/heroes/options";
import { defaultChoices, problemsWith } from "../src/rules/character/choices";
import { applyAction } from "../src/rules/combat/engine";
import { SECOND_CHANCE, getCreature } from "../src/rules/creatures";
import type { ActiveCondition, GameState, Offer } from "../src/rules/types";
import { BattleStore } from "../src/store";
import { attacks, battle, go, patch, use, type Applied } from "./testBattle";

const stab = use("notched-blade", "rogue", "g1");
const beside = battle({ g1: [4, 3], rogue: [3, 3] });

/** Attack the rogue, counting how often Second Chance is offered. */
function attack(state: GameState, answer: boolean, action = stab): Applied & { offers: Offer[] } {
  const offers: Offer[] = [];
  const result = applyAction(statBlocks, state, action, (offer) => {
    offers.push(offer);
    return answer;
  });
  if (!result.ok) throw new Error(result.reason);
  return { ...result, offers };
}
/** The first dice where the goblin's first roll hits, and the second does or doesn't. */
function dice(secondHits: boolean, state = beside): GameState {
  for (let rng = 0; rng < 2000; rng++) {
    const [first, second] = attacks(attack({ ...state, rng }, true).events);
    if (first.outcome === "hit" && second && (second.outcome !== "miss") === secondHits) return { ...state, rng };
  }
  throw new Error("No seed gave the wanted rolls");
}

describe("Second Chance", () => {
  it("makes an attack that hits roll again, and the new roll counts", () => {
    const { state, events, offers } = attack(dice(false), true);
    expect(offers).toHaveLength(1);
    expect(events.map((e) => e.type)).toEqual(["attackRolled", "secondChance", "attackRolled"]);
    expect(getCreature(state, "rogue")).toMatchObject({ hp: 25, immediateUsed: true, usedPowers: [SECOND_CHANCE] });
    expect(getCreature(attack(dice(true), true).state, "rogue").hp).toBeLessThan(25);
  });

  it("isn't used up if you take the hit, or offered on a miss", () => {
    const { state, events } = attack(dice(false), false);
    expect(attacks(events)).toHaveLength(1);
    expect(getCreature(state, "rogue").usedPowers).toEqual([]);
    for (let rng = 0; rng < 50; rng++) {
      const result = attack({ ...beside, rng }, false);
      expect(result.offers.length).toBe(attacks(result.events)[0].outcome === "miss" ? 0 : 1);
    }
  });

  it("needs an unused immediate action, no daze, and someone else's turn", () => {
    const hits = dice(false);
    const dazed: ActiveCondition = { type: "dazed", sourceId: "g1", until: { creatureId: "g1", when: "end", skip: 0 } };
    for (const changes of [{ usedPowers: [SECOND_CHANCE] }, { immediateUsed: true }, { conditions: [dazed] }]) {
      expect(attack(patch(hits, "rogue", changes), true).offers).toEqual([]);
    }
    const leaving = battle({ rogue: [3, 3], g1: [4, 3] });
    for (let rng = 0; rng < 50; rng++) expect(attack({ ...leaving, rng }, true, go("rogue", 0, 3)).offers).toEqual([]);
  });

  it("with Nimble Dodge, takes 5 off the new roll, which can't be a critical hit", () => {
    const blocks = { ...statBlocks, rogue: { ...statBlocks.rogue, features: { ...statBlocks.rogue.features, ...nimbleDodge.grants } } };
    const natural20s: string[] = [];
    for (let rng = 0; rng < 2000; rng++) {
      const result = applyAction(blocks, { ...beside, rng }, stab, () => true);
      const [first, second] = attacks(result.ok ? result.events : []);
      if (!second) continue;
      expect(second.total - second.roll).toBe(first.total - first.roll - 5);
      expect(second.bonuses).toContainEqual({ label: "Nimble Dodge", value: -5 });
      if (second.roll === 20) natural20s.push(second.outcome);
    }
    expect(new Set(natural20s)).toEqual(new Set(["hit"]));
    const choices = { ...defaultChoices(heroOptions.rogue), feats: ["nimble-dodge"] };
    expect(problemsWith(heroOptions.rogue, choices)).toEqual([]);
  });

  it("waits for the player's answer, without changing anything until then", () => {
    for (const use of [true, false]) {
      const start = dice(false);
      const store = new BattleStore(statBlocks, start);
      store.dispatch(stab);
      expect(store.offer).toMatchObject({ creatureId: "rogue", attackerId: "g1" });
      expect(store.state).toBe(start);
      store.dispatch({ type: "endTurn", creatureId: "g1" }); // ignored while waiting
      expect(store.state).toBe(start);
      store.answer(use);
      expect(store.offer).toBeNull();
      expect(store.state).toEqual(attack(start, use).state);
    }
  });
});
