import type { Character } from "../../rules/character/types";
import { wizard as wizardClass } from "../classes";
import { unarmoredAgility } from "../feats";
import { clothArmor, quarterstaff } from "../gear";
import { eladrin } from "../races";
import { secondWind } from "./secondWind";

export const wizard: Character = {
  id: "wizard",
  name: "Wizard",
  level: 1,
  race: eladrin,
  class: wizardClass,
  // Includes the eladrin's +2 Intelligence and +2 Dexterity.
  abilities: { str: 8, con: 13, dex: 16, int: 18, wis: 14, cha: 10 },
  racialBonus: "dex",
  trainedSkills: ["dungeoneering", "history", "nature", "perception"],
  armor: clothArmor,
  feats: [unarmoredAgility],
  powers: [
    {
      id: "quarterstaff",
      name: "Melee basic attack",
      action: "standard",
      basic: true,
      attack: { weapon: quarterstaff, ability: "str", vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
    },
    {
      id: "freezing-burst",
      name: "Freezing Burst",
      action: "standard",
      area: { radius: 1, range: 10 },
      everyone: true,
      attack: { ability: "int", vs: "reflex" },
      hit: [{ type: "abilityDamage", dice: "1d6", ability: "int" }, { type: "slide" }],
    },
    {
      id: "arc-lightning",
      name: "Arc Lightning",
      action: "standard",
      range: 20,
      maxTargets: 2,
      attack: { ability: "int", vs: "reflex" },
      hit: [{ type: "abilityDamage", dice: "1d6", ability: "int" }],
    },
    {
      id: "grasping-shadows",
      name: "Grasping Shadows",
      action: "standard",
      usage: "encounter",
      area: { radius: 1, range: 10 },
      everyone: true,
      attack: { ability: "int", vs: "will" },
      // Printed as 2d8 in Arcane Power, and corrected to 1d8 later.
      hit: [{ type: "abilityDamage", dice: "1d8", ability: "int" }, { type: "condition", condition: "slowed" }],
      zone: { damage: "int", slows: true, lasts: "nextTurn" },
    },
    {
      id: "fountain-of-flame",
      name: "Fountain of Flame",
      action: "standard",
      usage: "daily",
      area: { radius: 1, range: 10 },
      halfOnMiss: true,
      attack: { ability: "int", vs: "reflex" },
      hit: [{ type: "abilityDamage", dice: "3d8", ability: "int" }],
      zone: { damage: 5, endTurn: true, enemiesOnly: true, lasts: "battle" },
    },
    { id: "fey-step", name: "Fey Step", action: "move", usage: "encounter", teleport: 5, hit: [] },
    secondWind,
  ],
};
