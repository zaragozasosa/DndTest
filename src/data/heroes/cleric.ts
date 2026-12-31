import type { Character } from "../../rules/character/types";
import { cleric as clericClass } from "../classes";
import { toughness } from "../feats";
import { chainmail, lightShield, mace } from "../gear";
import { shieldDwarf } from "../races";
import { secondWind } from "./secondWind";

export const cleric: Character = {
  id: "cleric",
  name: "Cleric",
  level: 1,
  race: shieldDwarf,
  class: clericClass,
  // Includes the dwarf's +2 Constitution and +2 Strength.
  abilities: { str: 18, con: 14, dex: 10, int: 8, wis: 16, cha: 12 },
  racialBonus: "str",
  trainedSkills: ["arcana", "heal", "insight"],
  armor: chainmail,
  shield: lightShield,
  feats: [toughness],
  powers: [
    {
      id: "mace",
      name: "Melee basic attack",
      action: "standard",
      basic: true,
      attack: { weapon: mace, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
    },
    {
      id: "righteous-brand",
      name: "Righteous Brand",
      action: "standard",
      attack: { weapon: mace, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "brand", range: 5 }],
    },
    {
      id: "priests-shield",
      name: "Priest's Shield",
      action: "standard",
      attack: { weapon: mace, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "shieldAlly" }],
    },
    {
      id: "healing-strike",
      name: "Healing Strike",
      action: "standard",
      usage: "encounter",
      attack: { weapon: mace, ability: "str", vs: "ac" },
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
      attack: { ability: "wis", vs: "will" },
      hit: [
        { type: "abilityDamage", dice: "1d10", ability: "wis" },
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
      attack: { ability: "wis", vs: "will" },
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
