import type { Character, HeroPower } from "../../rules/character/types";
import { rogue as rogueClass } from "../classes";
import { backstabber } from "../feats";
import { dagger, handCrossbow, leatherArmor } from "../gear";
import { halfling } from "../races";
import { luskan } from "../backgrounds";
import { secondWind } from "./secondWind";

/** Needs a crossbow or a light thrown weapon, so a dagger works too. */
const blindingBarrage: HeroPower = {
  id: "blinding-barrage",
  name: "Blinding Barrage (bow)",
  action: "standard",
  usage: "daily",
  blast: 3,
  halfOnMiss: true,
  attack: { weapon: handCrossbow, ability: "dex", vs: "ac" },
  hit: [{ type: "weaponDamage", times: 2, abilities: ["dex"] }, { type: "condition", condition: "blinded" }],
};

export const rogue: Character = {
  id: "rogue",
  name: "Rogue",
  level: 1,
  race: halfling,
  background: luskan,
  class: rogueClass,
  // Includes the halfling's +2 Dexterity and +2 Charisma.
  abilities: { str: 10, con: 14, dex: 18, int: 8, wis: 13, cha: 16 },
  racialBonus: "cha",
  trainedSkills: ["acrobatics", "athletics", "dungeoneering", "perception"],
  build: "artful-dodger",
  armor: leatherArmor,
  feats: [backstabber],
  powers: [
    {
      id: "dagger",
      name: "Melee basic attack",
      action: "standard",
      basic: true,
      // By the book, melee basic attacks use Strength.
      attack: { weapon: dagger, ability: "dex", vs: "ac" },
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
      attack: { weapon: dagger, ability: "dex", vs: "ac" },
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
      attack: { weapon: dagger, ability: "dex", vs: "ac" },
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
      attack: { weapon: dagger, ability: "dex", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }, { type: "condition", condition: "dazed" }],
    },
    {
      ...blindingBarrage,
      id: "blinding-barrage-dagger",
      name: "Blinding Barrage",
      sharesUse: blindingBarrage.id,
      needsThrown: true,
      attack: { weapon: dagger, ability: "dex", vs: "ac" },
    },
    blindingBarrage,
    secondWind,
  ],
};
