// At-will powers no hero has by default. The default ones are in each hero's file.
import type { HeroPower } from "../../rules/character/types";
import { dagger, longsword } from "../gear";

// The weapon is swapped for the hero's own.

export const scorchingBurst: HeroPower = {
  id: "scorching-burst",
  name: "Scorching Burst",
  action: "standard",
  area: { radius: 1, range: 10 },
  everyone: true,
  attack: { implement: true, ability: "int", vs: "reflex" },
  hit: [{ type: "abilityDamage", dice: "1d6", ability: "int", damageType: "fire" }],
};

export const thunderwave: HeroPower = {
  id: "thunderwave",
  name: "Thunderwave",
  action: "standard",
  blast: 3,
  everyone: true,
  attack: { implement: true, ability: "int", vs: "fortitude" },
  hit: [{ type: "abilityDamage", dice: "1d6", ability: "int", damageType: "thunder" }, { type: "push", squares: 0, plus: "wis" }],
};

export const footworkLure: HeroPower = {
  id: "footwork-lure",
  name: "Footwork Lure",
  action: "standard",
  attack: { weapon: longsword, ability: "str", vs: "ac" },
  hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }, { type: "lure" }],
};

export const reapingStrike: HeroPower = {
  id: "reaping-strike",
  name: "Reaping Strike",
  action: "standard",
  missDamage: "str",
  attack: { weapon: longsword, ability: "str", vs: "ac" },
  hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
};

export const sureStrike: HeroPower = {
  id: "sure-strike",
  name: "Sure Strike",
  action: "standard",
  accuracy: 2,
  attack: { weapon: longsword, ability: "str", vs: "ac" },
  hit: [{ type: "weaponDamage", times: 1, abilities: [] }],
};

export const piercingStrike: HeroPower = {
  id: "piercing-strike",
  name: "Piercing Strike",
  action: "standard",
  attack: { weapon: dagger, ability: "dex", vs: "reflex" },
  hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }],
};

export const riposteStrike: HeroPower = {
  id: "riposte-strike",
  name: "Riposte Strike",
  action: "standard",
  riposte: "str",
  attack: { weapon: dagger, ability: "dex", vs: "ac" },
  hit: [{ type: "weaponDamage", times: 1, abilities: ["dex"] }, { type: "riposte" }],
};

export const lanceOfFaith: HeroPower = {
  id: "lance-of-faith",
  name: "Lance of Faith",
  action: "standard",
  range: 5,
  attack: { implement: true, ability: "wis", vs: "reflex" },
  hit: [{ type: "abilityDamage", dice: "1d8", ability: "wis", damageType: "radiant" }, { type: "expose" }],
};

/** By the book, the ally can make a saving throw instead. That choice isn't in the game yet. */
export const sacredFlame: HeroPower = {
  id: "sacred-flame",
  name: "Sacred Flame",
  action: "standard",
  range: 5,
  attack: { implement: true, ability: "wis", vs: "reflex" },
  hit: [{ type: "abilityDamage", dice: "1d6", ability: "wis", damageType: "radiant" }, { type: "tempHp", ability: "cha" }],
};
