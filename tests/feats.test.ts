import { describe, expect, it } from "vitest";
import { dwarvenWeaponTraining, heavyBladeExpertise, lightBladeExpertise, nimbleBlade, staffExpertise, toughness, versatileExpertise, weaponFocus } from "../src/data/feats";
import { cleric } from "./testParty";
import { fighter } from "./testParty";
import { rogue } from "./testParty";
import { heroOptions } from "../src/data/heroes/options";
import { wizard } from "./testParty";
import { statBlocks } from "./testParty";
import { expectedDamage } from "../src/rules/ai";
import { buildHero } from "../src/rules/character/buildHero";
import type { Character, Feat } from "../src/rules/character/types";
import { applyChoices, defaultChoices, problemsWith } from "../src/rules/character/choices";
import { applyAction } from "../src/rules/combat/engine";
import { defenseOf, getCreature, isAttack } from "../src/rules/creatures";
import type { Action, Effect, GameState, StatBlocks } from "../src/rules/types";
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
    expect(rogueAttack("dagger").bonuses).toContainEqual(nimble);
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
    expect(attack(hero, "dagger")).toEqual([8, 4]);
    expect(attack(hero, "sly-flourish-crossbow")).toEqual(attack(build(rogue), "sly-flourish-crossbow"));

    const critical = (blocks: StatBlocks, state: GameState) => {
      for (let rng = 0; rng < 2000; rng++) {
        const result = applyAction(blocks, { ...state, rng }, use("dagger", "g1", "rogue"));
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
    const power = hero.statBlock.powers.filter(isAttack).find((p) => p.id === "dagger")!;
    const noBonus = { ...withFeat, rogue: { ...hero.statBlock, features: { ...hero.statBlock.features, lightBladeDamage: 0 } } };
    const estimate = (blocks: StatBlocks) =>
      expectedDamage(blocks, advantage, getCreature(advantage, "rogue"), power, getCreature(advantage, "g1"));
    expect(estimate(withFeat)).toBeGreaterThan(estimate(noBonus));
  });

  it("Staff Expertise adds 1 to hit with the staff and with spells, and more at higher tiers", () => {
    const hero = build(wizard, staffExpertise);
    for (const { id, attack } of build(wizard).statBlock.powers) {
      if (attack) expect([id, hero.statBlock.powers.find((p) => p.id === id)!.attack!.bonus]).toEqual([id, attack.bonus + 1]);
    }
    expect(hero.attackParts["freezing-burst"]).toContainEqual({ label: "Staff Expertise", type: "feat", value: 1 });
    expect(build({ ...wizard, level: 11 }, staffExpertise).attackParts["arc-lightning"]).toContainEqual({ label: "Staff Expertise", type: "feat", value: 2 });
    expect(hero.statBlock.powers.find((p) => p.id === "quarterstaff")!.target).toEqual({ type: "melee", reach: 2 });
  });

  it("Staff Expertise keeps ranged and area spells from provoking", () => {
    const start = patch(battle({ wizard: [3, 3], g1: [4, 3] }), "g1", { hp: 500 });
    const provoked = (blocks: StatBlocks, action: Action) => {
      const result = applyAction(blocks, start, action);
      if (!result.ok) throw new Error(result.reason);
      return attacks(result.events).some((e) => e.type === "attackRolled" && e.kind === "opportunity");
    };
    const withFeat = { ...statBlocks, wizard: build(wizard, staffExpertise).statBlock };
    for (const action of [use("arc-lightning", "g1", "wizard"), use("freezing-burst", "g1", "wizard", { x: 5, y: 3 })]) {
      expect([provoked(statBlocks, action), provoked(withFeat, action)]).toEqual([true, false]);
    }
  });

  it("Staff Expertise can be picked with a staff, but not with a dagger", () => {
    const options = heroOptions.wizard;
    const choices = { ...defaultChoices(options), feats: ["staff-expertise"] };
    expect(problemsWith(options, choices)).toEqual([]);
    expect(problemsWith(options, { ...choices, weapon: "Dagger" })).toEqual(["Staff Expertise needs a staff"]);
    expect(applyChoices(options, choices).feats).toEqual([staffExpertise]);
  });

  it("Versatile Expertise adds 1 to hit with the weapon and the holy symbol, whichever weapon the cleric picks", () => {
    const options = heroOptions.cleric;
    const all = { ...defaultChoices(options), atWills: ["righteous-brand", "sacred-flame"] };
    for (const { name, group } of options.weapons.filter(({ needsFeat }) => !needsFeat)) {
      const plain = buildHero(applyChoices(options, { ...all, weapon: name, feats: [] })).statBlock.powers;
      const choices = { ...all, weapon: name, feats: ["versatile-expertise"] };
      expect(problemsWith(options, choices)).toEqual([]);
      const hero = buildHero(applyChoices(options, choices));
      const attacking = hero.statBlock.powers.filter(isAttack);
      expect(attacking.map(({ id }) => id)).toEqual(expect.arrayContaining(["righteous-brand", "sacred-flame"]));
      for (const { id, attack } of attacking) expect([id, attack.bonus - plain.find((p) => p.id === id)!.attack!.bonus]).toEqual([id, 1]);
      expect(hero.character.feats).toMatchObject([{ name: `Versatile Expertise (${group}, holy symbol)` }]);
    }
    expect(() => build(cleric, versatileExpertise("axe", "holy symbol"))).toThrow("axe group");
  });

  it("Dwarven Weapon Training adds 2 damage with axes and hammers, at any level, and allows the execution axe", () => {
    const options = heroOptions.cleric;
    const hero = (weapon: string, feats: string[], level = 1) =>
      buildHero({ ...applyChoices(options, { ...defaultChoices(options), weapon, feats }), level }).statBlock.powers[0].hit[0];
    const bonus = (effect: Effect) => (effect.type === "damage" ? effect.bonus : NaN);
    const training = ["dwarven-weapon-training"];
    for (const level of [1, 11]) expect(bonus(hero("Warhammer", training, level))).toBe(bonus(hero("Warhammer", [], level)) + 2);
    expect(hero("Execution axe", training)).toMatchObject({ dice: "1d12", brutal: 2, critDice: "1d12" });
    expect(hero("Execution axe", training, 11)).toMatchObject({ critDice: "2d12" });
    const axe = { ...defaultChoices(options), weapon: "Execution axe" };
    expect(problemsWith(options, { ...axe, feats: training })).toEqual([]);
    expect(problemsWith(options, axe)).toEqual(["Execution axe needs the Dwarven Weapon Training feat"]);
    expect(problemsWith(options, { ...axe, weapon: "Greatspear", feats: training })).toHaveLength(2);
    expect(() => build(fighter, dwarvenWeaponTraining)).toThrow("needs a dwarf");
  });

  it("the execution axe rerolls 1s and 2s, and adds a die on a critical hit", () => {
    const options = heroOptions.cleric;
    const choices = { ...defaultChoices(options), weapon: "Execution axe", feats: ["dwarven-weapon-training"] };
    const { statBlock } = buildHero(applyChoices(options, choices));
    const blocks = { ...statBlocks, cleric: statBlock };
    const basic = statBlock.powers.filter(isAttack).find((p) => p.basic)!;
    const { bonus } = basic.hit[0] as Extract<Effect, { type: "damage" }>;
    const start = patch(patch(battle({ cleric: [3, 3], g1: [4, 3] }), "g1", { hp: 500 }), "cleric", { wielding: "Execution axe" });
    const rolled = { hit: new Set<number>(), critical: new Set<number>() };
    let [total, count] = [0, 4000];
    for (let i = 0; i < count; i++) {
      const result = applyAction(blocks, { ...start, rng: i * 7919 }, use(basic.id, "g1", "cleric"));
      if (!result.ok) throw new Error(result.reason);
      const attack = result.events.find((e) => e.type === "attackRolled")!;
      const damage = result.events.find((e) => e.type === "damaged");
      if (attack.outcome === "miss" || !damage) continue;
      rolled[attack.outcome].add(damage.amount - bonus);
      total += damage.amount;
    }
    const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);
    expect(sorted(rolled.hit)).toEqual(range(3, 12));
    expect(sorted(rolled.critical)).toEqual(range(12 + 3, 12 + 12));
    // The AI's estimate agrees.
    const [cleric, goblin] = [getCreature(start, "cleric"), getCreature(start, "g1")];
    expect(Math.abs(total / count - expectedDamage(blocks, start, cleric, basic, goblin))).toBeLessThan(0.5);
  });

  it("needs the right weapon", () => {
    expect(() => build(cleric, heavyBladeExpertise)).toThrow("needs a heavy blade");
    expect(() => build(fighter, lightBladeExpertise)).toThrow("needs a light blade");
    expect(() => build(rogue, weaponFocus("mace"))).toThrow("mace group");
  });
});
