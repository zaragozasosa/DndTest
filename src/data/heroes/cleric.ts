import type { Character } from "../../rules/character/types";
import { cleric as clericClass } from "../classes";
import { battleHealer } from "../feats";
import { chainmail, warhammer } from "../gear";
import { dwarf } from "../races";
import { cultSurvivor } from "../backgrounds";
import { secondWind } from "./secondWind";

export const cleric: Character = {
  id: "cleric",
  name: "Cleric",
  level: 1,
  race: dwarf,
  background: cultSurvivor,
  class: clericClass,
  // Includes the dwarf's +2 Constitution and +2 Strength.
  abilities: { str: 18, con: 12, dex: 10, int: 12, wis: 16, cha: 10 },
  racialBonus: "str",
  trainedSkills: ["arcana", "heal", "insight"],
  build: "healers-lore",
  armor: chainmail,
  feats: [battleHealer],
  powers: [
    {
      id: "melee-basic",
      name: "Melee basic attack",
      action: "standard",
      basic: true,
      attack: { weapon: warhammer, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
    },
    {
      id: "righteous-brand",
      name: "Righteous Brand",
      action: "standard",
      attack: { weapon: warhammer, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "brand", range: 5 }],
    },
    {
      id: "priests-shield",
      name: "Priest's Shield",
      action: "standard",
      attack: { weapon: warhammer, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "shieldAlly" }],
    },
    {
      id: "healing-strike",
      name: "Healing Strike",
      action: "standard",
      usage: "encounter",
      attack: { weapon: warhammer, ability: "str", vs: "ac" },
      hit: [
        { type: "weaponDamage", times: 2, abilities: ["str"] },
        { type: "condition", condition: "marked" },
        { type: "healAlly", range: 5 },
      ],
    },
    {
      id: "turn-undead",
      name: "Turn Undead",
      action: "standard",
      usage: "encounter",
      burst: { radius: 2, undeadOnly: true },
      halfOnMiss: true,
      attack: { implement: true, ability: "wis", vs: "will" },
      hit: [
        { type: "abilityDamage", dice: "1d10", ability: "wis", damageType: "radiant" },
        { type: "push", squares: 3, plus: "cha" },
        { type: "condition", condition: "immobilized" },
      ],
    },
    {
      id: "beacon-of-hope",
      name: "Beacon of Hope",
      action: "standard",
      usage: "daily",
      burst: { radius: 3 },
      attack: { implement: true, ability: "wis", vs: "will" },
      hit: [{ type: "condition", condition: "weakened" }],
      effect: [{ type: "beacon", radius: 3 }],
    },
    {
      id: "healing-word",
      name: "Healing Word",
      action: "minor",
      usage: "encounter",
      uses: 2,
      ally: 5,
      hit: [{ type: "heal", dice: "1d6" }],
    },
    // Dwarven Resilience.
    { ...secondWind, action: "minor" },
  ],
};
