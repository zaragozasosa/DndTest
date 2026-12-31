import { describe, expect, it } from "vitest";
import { heavyBladeExpertise, lightBladeExpertise, nimbleBlade, toughness, weaponFocus } from "../src/data/feats";
import { cleric } from "../src/data/heroes/cleric";
import { fighter } from "../src/data/heroes/fighter";
import { rogue } from "../src/data/heroes/rogue";
import { statBlocks } from "../src/data/statBlocks";
import { expectedDamage } from "../src/rules/ai";
import { buildHero } from "../src/rules/character/buildHero";
import type { Character, Feat } from "../src/rules/character/types";
import { applyAction } from "../src/rules/combat/engine";
import { defenseOf, getCreature, isAttack } from "../src/rules/creatures";
import type { Action, GameState, StatBlocks } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, firstMisses, go, patch, posOf, until, use, withBow } from "./testBattle";

const surge: Action = { type: "spendActionPoint", creatureId: "fighter" };

describe("Shield Push", () => {
  /** The fighter at (3,3) has marked g1 at (4,3), and it is g1's turn. */
  const marked = (rogue: [number, number]) => {
    const start = patch(battle({ fighter: [3, 3], g1: [4, 3], rogue }), "g1", { hp: 500 });
    return end(until(start, use("longsword", "g1"), firstMisses).state);
  };

  it("pushes on a hit with Combat Challenge, and the attack is lost if that is out of reach", () => {
    // The rogue is next to the goblin, but on the fighter's side of it.
    const { state, events } = until(marked([3, 2]), use("notched-blade", "rogue", "g1"), firstHits);
    expect(posOf(state, "g1")).toEqual({ x: 5, y: 3 });
    expect(attacks(events).map((e) => e.creatureId)).toEqual(["fighter"]);
    expect(events.at(-1)).toEqual({ type: "attackLost", creatureId: "g1", targetId: "rogue" });
    expect(getCreature(state, "g1").actions.standard).toBe(false);
  });

  it("lets the attack go ahead if the target is still in reach, or on a miss", () => {
    const beside = until(marked([5, 2]), use("notched-blade", "rogue", "g1"), firstHits);
    expect(posOf(beside.state, "g1")).toEqual({ x: 5, y: 3 });
    expect(attacks(beside.events).map((e) => e.creatureId)).toEqual(["fighter", "g1"]);
    const missed = until(marked([3, 2]), use("notched-blade", "rogue", "g1"), firstMisses);
    expect(attacks(missed.events).map((e) => e.creatureId)).toEqual(["fighter", "g1"]);
  });

  it("ends a shift", () => {
    const { state, events } = until(marked([0, 6]), go("g1", 4, 2, "shift"), firstHits);
    expect(posOf(state, "g1")).toEqual({ x: 5, y: 3 });
    expect(events.at(-1)).toEqual({ type: "stopped", creatureId: "g1" });
  });

  it("doesn't push on other attacks", () => {
    const start = patch(battle({ fighter: [3, 3], g1: [4, 3] }), "g1", { hp: 500 });
    expect(posOf(until(start, use("longsword", "g1"), firstHits).state, "g1")).toEqual({ x: 4, y: 3 });
  });
});

describe("Action Surge", () => {
  const start = patch(battle({ fighter: [3, 3], g1: [4, 3] }), "g1", { hp: 500 });
  const bonus = (state: typeof start) => {
    const [attack] = attacks(act(state, use("longsword", "g1")).events);
    return attack.total - attack.roll;
  };

  it("gives +3 with the action from an action point, and only that one", () => {
    expect(bonus(start)).toBe(8);
    const surging = act(act(start, use("longsword", "g1")).state, surge).state;
    expect(attacks(act(surging, use("longsword", "g1")).events)[0].bonuses).toEqual([{ label: "Action Surge", value: 3 }]);
    expect(bonus(surging)).toBe(11);
    expect(getCreature(act(surging, use("longsword", "g1")).state, "fighter").surging).toBe(false);
  });

  it("covers the second attack when the point is spent first", () => {
    const early = act(start, surge).state;
    expect(bonus(early)).toBe(8);
    expect(bonus(act(early, use("longsword", "g1")).state)).toBe(11);
  });

  it("waits while the fighter uses its move action, and ends with the turn", () => {
    const surging = act(act(start, use("longsword", "g1")).state, surge).state;
    expect(bonus(act(surging, go("fighter", 3, 2, "shift")).state)).toBe(11);
    expect(bonus(end(end(surging)))).toBe(8);
  });
});

describe("Nimble Blade", () => {
  it("only helps with a light blade", () => {
    const state = battle({ rogue: [3, 3], g1: [4, 3] }); // First Strike gives combat advantage
    const blocks = { ...statBlocks, rogue: buildHero({ ...rogue, feats: [nimbleBlade] }).statBlock };
    const rogueAttack = (powerId: string, from = state) => {
      const result = applyAction(blocks, from, use(powerId, "g1", "rogue"));
      if (!result.ok) throw new Error(result.reason);
      return attacks(result.events).find((e) => e.creatureId === "rogue")!;
    };
    const nimble = { label: "Nimble Blade", value: 1 };
    expect(rogueAttack("short-sword").bonuses).toContainEqual(nimble);
    expect(rogueAttack("sly-flourish-crossbow", withBow(state)).bonuses).not.toContainEqual(nimble);
  });
});

describe("feats that change a hero's numbers", () => {
  const build = (character: Character, ...feats: Feat[]) => buildHero({ ...character, feats });
  const attack = (hero: ReturnType<typeof build>, id: string) => {
    const power = hero.statBlock.powers.find((p) => p.id === id)!;
    const [damage] = power.hit;
    return [power.attack!.bonus, damage.type === "damage" && damage.bonus];
  };

  it("Toughness adds 5 HP, and more at higher tiers", () => {
    const gain = (level: number) =>
      build({ ...cleric, level }, toughness).statBlock.maxHp - build({ ...cleric, level }).statBlock.maxHp;
    expect([1, 10, 11, 21].map(gain)).toEqual([5, 5, 10, 15]);
    expect(build(cleric, toughness).parts.maxHp).toContainEqual({ label: "Toughness", value: 5 });
  });

  it("Weapon Focus adds 1 damage with one group of weapons, once per hit", () => {
    const hero = build(fighter, weaponFocus("heavy blade"));
    expect(attack(hero, "longsword")).toEqual([8, 5]);
    expect(attack(hero, "brute-strike")).toEqual([8, 5]);
    expect(attack(hero, "handaxe")).toEqual(attack(build(fighter), "handaxe"));
    expect(hero.statBlock.powers.find((p) => p.id === "cleave")!.hit[1]).toEqual({ type: "damageAnother", amount: 4 });
  });

  it("Heavy Blade Expertise adds 1 to hit, and 2 to defenses against opportunity attacks", () => {
    const hero = build(fighter, heavyBladeExpertise);
    expect(attack(hero, "longsword")).toEqual([9, 4]);
    expect(attack(hero, "handaxe")).toEqual(attack(build(fighter), "handaxe"));
    expect(hero.attackParts.longsword).toContainEqual({ label: "Heavy Blade Expertise", type: "feat", value: 1 });
    const creature = getCreature(battle({ fighter: [3, 3], g1: [4, 3] }), "fighter");
    const blocks: StatBlocks = { ...statBlocks, fighter: hero.statBlock };
    const against = (kind: "normal" | "opportunity") =>
      (["ac", "reflex"] as const).map((vs) => defenseOf(blocks, creature, vs, kind));
    expect(against("normal")).toEqual([19, 14]);
    expect(against("opportunity")).toEqual([21, 16]);
  });

  it("Light Blade Expertise adds 1 to hit, and 1 damage with combat advantage", () => {
    const hero = build(rogue, lightBladeExpertise);
    expect(attack(hero, "short-sword")).toEqual([8, 4]);
    expect(attack(hero, "sly-flourish-crossbow")).toEqual(attack(build(rogue), "sly-flourish-crossbow"));

    const critical = (blocks: StatBlocks, state: GameState) => {
      for (let rng = 0; rng < 2000; rng++) {
        const result = applyAction(blocks, { ...state, rng }, use("short-sword", "g1", "rogue"));
        if (!result.ok) throw new Error(result.reason);
        if (attacks(result.events)[0].outcome !== "critical") continue;
        return result.events.flatMap((e) => (e.type === "damaged" ? [e.amount] : []))[0];
      }
    };
    const withFeat = { ...statBlocks, rogue: hero.statBlock };
    const without = { ...statBlocks, rogue: build(rogue).statBlock };
    const advantage = patch(battle({ rogue: [3, 3], g1: [4, 3] }), "g1", { hp: 500 });
    const none = patch(advantage, "g1", { hasActed: true });
    expect([critical(withFeat, advantage), critical(without, advantage)]).toEqual([23, 22]); // 6 + 4 + 12 Sneak Attack
    expect([critical(withFeat, none), critical(without, none)]).toEqual([10, 10]);

    // The AI knows about it too.
    const power = hero.statBlock.powers.filter(isAttack).find((p) => p.id === "short-sword")!;
    const noBonus = { ...withFeat, rogue: { ...hero.statBlock, features: { ...hero.statBlock.features, lightBladeDamage: 0 } } };
    const estimate = (blocks: StatBlocks) =>
      expectedDamage(blocks, advantage, getCreature(advantage, "rogue"), power, getCreature(advantage, "g1"));
    expect(estimate(withFeat)).toBeGreaterThan(estimate(noBonus));
  });

  it("needs the right weapon", () => {
    expect(() => build(cleric, heavyBladeExpertise)).toThrow("needs a heavy blade");
    expect(() => build(fighter, lightBladeExpertise)).toThrow("needs a light blade");
    expect(() => build(rogue, weaponFocus("mace"))).toThrow("mace group");
  });
});
