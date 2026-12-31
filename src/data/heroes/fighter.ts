import type { Character } from "../../rules/character/types";
import { fighter as fighterClass } from "../classes";
import { actionSurge, shieldPush } from "../feats";
import { heavyShield, longsword, scaleArmor, thrownHandaxe } from "../gear";
import { human } from "../races";
import { secondWind } from "./secondWind";

export const fighter: Character = {
  id: "fighter",
  name: "Fighter",
  level: 1,
  race: human,
  class: fighterClass,
  // Includes the human's +2, in Strength.
  abilities: { str: 18, con: 14, dex: 13, int: 10, wis: 14, cha: 8 },
  racialBonus: "str",
  trainedSkills: ["athletics", "endurance", "heal", "nature"],
  armor: scaleArmor,
  shield: heavyShield,
  // One for level 1, and one for being human.
  feats: [shieldPush, actionSurge],
  powers: [
    {
      id: "longsword",
      name: "Melee basic attack",
      action: "standard",
      basic: true,
      attack: { weapon: longsword, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
    },
    {
      id: "handaxe",
      name: "Ranged basic attack",
      action: "standard",
      rangedBasic: true,
      // Heavy thrown weapons use Strength.
      attack: { weapon: thrownHandaxe, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
    },
    {
      id: "cleave",
      name: "Cleave",
      action: "standard",
      attack: { weapon: longsword, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "damageAnother", ability: "str" }],
    },
    {
      id: "tide-of-iron",
      name: "Tide of Iron",
      needsShield: true,
      action: "standard",
      attack: { weapon: longsword, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "pushAndFollow" }],
    },
    {
      // The human bonus at-will.
      id: "footwork-lure",
      name: "Footwork Lure",
      action: "standard",
      attack: { weapon: longsword, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "lure" }],
    },
    {
      id: "steel-serpent-strike",
      name: "Steel Serpent Strike",
      action: "standard",
      usage: "encounter",
      attack: { weapon: longsword, ability: "str", vs: "ac" },
      hit: [
        { type: "weaponDamage", times: 2, abilities: ["str"] },
        { type: "condition", condition: "slowed" },
        { type: "condition", condition: "cantShift" },
      ],
    },
    {
      id: "brute-strike",
      name: "Brute Strike",
      action: "standard",
      usage: "daily",
      reliable: true,
      attack: { weapon: longsword, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 3, abilities: ["str"] }],
    },
    secondWind,
  ],
};
