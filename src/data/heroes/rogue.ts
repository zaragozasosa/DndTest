import type { Character } from "../../rules/character/types";
import { rogue as rogueClass } from "../classes";
import { backstabber } from "../feats";
import { handCrossbow, leatherArmor, shortSword } from "../gear";
import { halfling } from "../races";
import { secondWind } from "./secondWind";

export const rogue: Character = {
  id: "rogue",
  name: "Rogue",
  level: 1,
  race: halfling,
  class: rogueClass,
  // Includes the halfling's +2 Dexterity and +2 Charisma.
  abilities: { str: 10, con: 13, dex: 18, int: 8, wis: 11, cha: 18 },
  racialBonus: "cha",
  trainedSkills: ["acrobatics", "athletics", "dungeoneering", "perception"],
  armor: leatherArmor,
  feats: [backstabber],
  powers: [
    {
      id: "short-sword",
      name: "Melee basic attack",
      action: "standard",
      basic: true,
      // By the book, melee basic attacks use Strength.
      attack: { weapon: shortSword, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }],
    },
    {
      id: "crossbow",
      name: "Ranged basic attack",
      action: "standard",
      rangedBasic: true,
      attack: { weapon: handCrossbow, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }],
    },
    {
      id: "sly-flourish",
      name: "Sly Flourish",
      action: "standard",
      attack: { weapon: shortSword, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex", "cha"] }],
    },
    {
      id: "sly-flourish-crossbow",
      name: "Sly Flourish (bow)",
      action: "standard",
      attack: { weapon: handCrossbow, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex", "cha"] }],
    },
    {
      id: "deft-strike",
      name: "Deft Strike",
      action: "standard",
      moveFirst: 2,
      attack: { weapon: shortSword, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }],
    },
    {
      id: "deft-strike-crossbow",
      name: "Deft Strike (bow)",
      action: "standard",
      moveFirst: 2,
      attack: { weapon: handCrossbow, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }],
    },
    {
      id: "dazing-strike",
      name: "Dazing Strike",
      action: "standard",
      usage: "encounter",
      attack: { weapon: shortSword, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }, { type: "condition", condition: "dazed" }],
    },
    {
      id: "blinding-barrage",
      name: "Blinding Barrage",
      action: "standard",
      usage: "daily",
      blast: 3,
      halfOnMiss: true,
      attack: { weapon: handCrossbow, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 2, abilities: ["dex"] }, { type: "condition", condition: "blinded" }],
    },
    secondWind,
  ],
};
