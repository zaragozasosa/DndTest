import { describe, expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, defaultChoices } from "../src/rules/character/choices";
import { statBlocks } from "./testParty";
import { applyAction } from "../src/rules/combat/engine";
import { legalBlasts, opportunityAttackers } from "../src/rules/combat/legal";
import { attackBonus, combatAdvantage, flankingPartner } from "../src/rules/combat/modifiers";
import { basicAttack, getCreature, hasCondition } from "../src/rules/creatures";
import type { ActiveCondition, GameEvent, GameState } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, firstMisses, patch, until, use, withBow } from "./testBattle";

const damageTo = (events: GameEvent[], id: string) =>
  events.flatMap((e) => (e.type === "damaged" && e.creatureId === id ? [e.amount] : []))[0];
const outcomeFor = (events: GameEvent[], id: string) => attacks(events).find((e) => e.targetId === id)?.outcome;

describe("Brute Strike", () => {
  const start = battle({ fighter: [3, 3], g1: [4, 3] });
  const used = (state: GameState) => getCreature(state, "fighter").usedPowers.includes("brute-strike");

  it("deals 3d8+4 and is used up on a hit", () => {
    const { state, events } = until(start, use("brute-strike", "g1"), firstHits);
    expect(damageTo(events, "g1")).toBeGreaterThanOrEqual(7);
    expect(damageTo(events, "g1")).toBeLessThanOrEqual(28);
    expect(used(state)).toBe(true);
  });

  it("can be used again after a miss, but still costs the action", () => {
    const { state } = until(start, use("brute-strike", "g1"), firstMisses);
    expect(used(state)).toBe(false);
    expect(getCreature(state, "fighter").actions.standard).toBe(false);
  });
});

describe("the party's daily", () => {
  const start = patch(withBow(battle({ fighter: [3, 3], rogue: [1, 3], g1: [4, 3] })), "g1", { hp: 500 });
  const barrage = use("blinding-barrage", "g1", "rogue", { x: 3, y: 3 });
  const canBarrage = (state: GameState) => applyAction(statBlocks, end(state), barrage).ok;

  it("is gone for everyone once a hero uses one", () => {
    const { state } = until(start, use("brute-strike", "g1"), firstHits);
    expect(state.pools.heroes.dailies).toBe(0);
    expect(canBarrage(state)).toBe(false);
  });

  it("comes back when Brute Strike misses", () => {
    const { state } = until(start, use("brute-strike", "g1"), firstMisses);
    expect(state.pools.heroes.dailies).toBe(1);
    expect(canBarrage(state)).toBe(true);
  });
});

describe("Blinding Barrage", () => {
  const barrage = (target: string, x?: number, y?: number) =>
    use("blinding-barrage", target, "rogue", x === undefined ? undefined : { x, y: y! });
  // Everyone has acted, so First Strike doesn't add Sneak Attack.
  const settled = (state: GameState): GameState =>
    ({ ...state, creatures: state.creatures.map((c) => ({ ...c, hasActed: true })) });
  const start = settled(withBow(battle({ rogue: [1, 3], g1: [3, 3], g2: [3, 4], s: [6, 3], fighter: [3, 2] })));

  it("attacks each enemy in the area once, and nobody else", () => {
    const { state, events } = act(start, barrage("g1", 3, 3));
    expect(attacks(events).map((e) => e.targetId)).toEqual(["g1", "g2"]);
    expect(getCreature(state, "rogue").usedPowers).toContain("blinding-barrage");
  });

  it("shares one damage roll, and does half without blinding on a miss", () => {
    const { state, events } = until(start, barrage("g1", 3, 3), ({ events: e }) =>
      outcomeFor(e, "g1") === "hit" && outcomeFor(e, "g2") === "miss");
    expect(damageTo(events, "g2")).toBe(Math.floor(damageTo(events, "g1") / 2));
    expect(hasCondition(getCreature(state, "g1"), "blinded")).toBe(true);
    expect(hasCondition(getCreature(state, "g2"), "blinded")).toBe(false);
  });

  it("blinds until the end of the rogue's next turn", () => {
    let { state } = until(start, barrage("g1", 3, 3), ({ events }) => outcomeFor(events, "g1") === "hit");
    const blinded = () => hasCondition(getCreature(state, "g1"), "blinded");
    for (let turn = 0; turn < 5; turn++) state = end(state); // back to the rogue
    expect(blinded()).toBe(true);
    state = end(state);
    expect(blinded()).toBe(false);
  });

  it("only uses Sneak Attack on one target", () => {
    const fresh = withBow(battle({ rogue: [1, 3], g1: [3, 3], g2: [3, 4] }));
    const { events } = until(fresh, barrage("g1", 3, 3), ({ events: e }) =>
      outcomeFor(e, "g1") === "hit" && outcomeFor(e, "g2") === "hit");
    expect(events.filter((e) => e.type === "damaged" && e.sneakAttack > 0)).toHaveLength(1);
  });

  it("must touch the rogue without covering them", () => {
    for (const [x, y] of [[2, 3], [4, 3]]) {
      expect(applyAction(statBlocks, start, barrage("g1", x, y)).ok).toBe(false);
    }
  });

  it("catches as many enemies as possible if nobody aims it", () => {
    expect(attacks(act(start, barrage("g2")).events)).toHaveLength(2);
  });

  it("doesn't provoke opportunity attacks", () => {
    const close = settled(withBow(battle({ rogue: [2, 3], g1: [3, 3] })));
    expect(attacks(act(close, barrage("g1")).events).map((e) => e.creatureId)).toEqual(["rogue"]);
  });

  it("also works with a dagger, but not with a short sword, which can't be thrown", () => {
    const powers = (weapon: string) => buildHero(applyChoices(heroOptions.rogue, { ...defaultChoices(heroOptions.rogue), weapon })).statBlock.powers;
    expect(powers("Dagger").find((p) => p.id === "blinding-barrage-dagger"))
      .toMatchObject({ weapon: "Dagger", usage: "daily", target: { type: "blast", size: 3 }, hit: [{ dice: "2d4" }, { condition: "blinded" }] });
    expect(powers("Short sword").map((p) => p.id)).not.toContain("blinding-barrage-dagger");
    expect(powers("Short sword").map((p) => p.id)).toContain("blinding-barrage");
  });

  it("is blocked by walls", () => {
    const walled = battle({ rogue: [1, 1], g1: [3, 1] }, ["..#..", "..#..", "..#.."]);
    const power = statBlocks.rogue.powers.find((p) => p.id === "blinding-barrage")!;
    expect(legalBlasts(statBlocks, walled, power)).toEqual([]);
  });
});

describe("blinded creatures", () => {
  const blinded: ActiveCondition = {
    type: "blinded", sourceId: "rogue", until: { creatureId: "rogue", when: "end", skip: 1 },
  };
  const before = battle({ fighter: [3, 3], g1: [4, 3], rogue: [5, 5], g2: [2, 3] });
  const after = patch(before, "g1", { conditions: [blinded] });

  it("take -5 to hit", () => {
    const bonus = (state: GameState) => {
      const g1 = getCreature(state, "g1");
      // Off to the side, so flanking doesn't change between the two.
      const apart = patch(state, "g2", { pos: { x: 0, y: 0 } });
      return attackBonus(statBlocks, apart, g1, basicAttack(statBlocks, g1)!, getCreature(state, "fighter"), "normal").bonus;
    };
    expect(bonus(after)).toBe(bonus(before) - 5);
  });

  it("can't make opportunity attacks or flank", () => {
    const threats = (state: GameState) => {
      const fighter = getCreature(state, "fighter");
      return opportunityAttackers(statBlocks, state, fighter, fighter.pos).map((c) => c.id);
    };
    expect(threats(before)).toEqual(["g1", "g2"]);
    expect(threats(after)).toEqual(["g2"]);

    const partner = (state: GameState) =>
      flankingPartner(statBlocks, state, getCreature(state, "g2"), getCreature(state, "fighter"))?.id;
    expect(partner(before)).toBe("g1");
    expect(partner(after)).toBeUndefined();
  });

  it("grant combat advantage", () => {
    const fighter = getCreature(after, "fighter");
    expect(combatAdvantage(statBlocks, after, fighter, basicAttack(statBlocks, fighter)!, getCreature(after, "g1")))
      .toBe("blinded");
  });
});
