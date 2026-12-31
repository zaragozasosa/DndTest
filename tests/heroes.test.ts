import { describe, expect, it } from "vitest";
import { backstabber } from "../src/data/feats";
import { heroes } from "../src/data/heroes";
import { fighter } from "../src/data/heroes/fighter";
import { abilityModifier, buildHero } from "../src/rules/character/buildHero";
import type { Bonus } from "../src/rules/types";

const total = (parts: Bonus[]) => parts.reduce((sum, part) => sum + part.value, 0);

describe("buildHero", () => {
  it("rounds ability modifiers down", () => {
    expect([8, 9, 10, 11, 18].map(abilityModifier)).toEqual([-1, -1, 0, 0, 4]);
  });

  it("works out the fighter, with heavy armor and a shield", () => {
    expect(heroes.fighter.statBlock).toMatchObject({
      maxHp: 29, speed: 5, initiativeMod: 1,
      defenses: { ac: 19, fortitude: 17, reflex: 14, will: 13 },
      features: { combatChallenge: true, combatSuperiority: 2, shieldPush: 1, actionSurge: 3 },
    });
    expect(heroes.fighter.surgesPerDay).toBe(11);
  });

  it("works out the rogue, with Dexterity added to light armor", () => {
    expect(heroes.rogue.statBlock).toMatchObject({
      maxHp: 25, speed: 6, initiativeMod: 4,
      defenses: { ac: 16, fortitude: 11, reflex: 16, will: 14 },
      features: { sneakAttack: "2d8", firstStrike: true, artfulDodger: 4, nimbleReaction: 2, secondChance: true },
    });
    expect(heroes.rogue.surgesPerDay).toBe(7);
  });

  it("works out attacks and damage from the weapon and abilities", () => {
    const power = (hero: string, id: string) => heroes[hero].statBlock.powers.find((p) => p.id === id);
    expect(power("fighter", "steel-serpent-strike")).toMatchObject({
      attack: { bonus: 8, vs: "ac" }, target: { type: "melee", reach: 1 },
      hit: [{ type: "damage", dice: "2d8", bonus: 4 }, { condition: "slowed" }, { condition: "cantShift" }],
    });
    expect(power("fighter", "cleave")!.hit[1]).toEqual({ type: "damageAnother", amount: 4 });
    expect(power("rogue", "sly-flourish-crossbow")).toMatchObject({
      attack: { bonus: 6 }, target: { type: "ranged", range: 10 }, hit: [{ dice: "1d6", bonus: 8 }],
    });
  });

  it("explains every number with parts that add up to it", () => {
    for (const { statBlock, parts, attackParts } of Object.values(heroes)) {
      const { ac, fortitude, reflex, will } = statBlock.defenses;
      expect([parts.ac, parts.fortitude, parts.reflex, parts.will].map(total)).toEqual([ac, fortitude, reflex, will]);
      expect([parts.maxHp, parts.speed, parts.initiative].map(total)).toEqual([
        statBlock.maxHp, statBlock.speed, statBlock.initiativeMod,
      ]);
      for (const power of statBlock.powers) {
        if (power.attack) expect(total(attackParts[power.id])).toBe(power.attack.bonus);
      }
    }
  });

  it("lists what the race gives", () => {
    const traits = (id: string) => heroes[id].traits.map(({ name, text }) => `${name}: ${text}`);
    expect(traits("rogue").slice(0, 3)).toEqual(["Ability scores: +2 Dexterity, +2 Charisma.", "Skills: +2 Acrobatics, +2 Thievery.", "Nimble Reaction: +2 AC against opportunity attacks."]);
    expect(traits("fighter")).toEqual([
      "Ability scores: +2 Strength.", "Defenses: +1 Fortitude, +1 Reflex, +1 Will.", "Extras: You get a bonus feat, a bonus at-will power and training in any one skill.",
    ]);
  });

  it("refuses a feat the character doesn't qualify for", () => {
    expect(() => buildHero({ ...fighter, feats: [backstabber] })).toThrow("can't take Backstabber");
    expect(() => buildHero({ ...fighter, shield: undefined })).toThrow("can't take Shield Push");
  });

  it("adds half level and HP per level", () => {
    const { statBlock } = buildHero({ ...fighter, level: 4 });
    expect([statBlock.maxHp, statBlock.defenses.ac, statBlock.powers[0].attack!.bonus]).toEqual([47, 21, 10]);
  });
});
