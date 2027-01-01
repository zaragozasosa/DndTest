// Encounter powers no hero has by default. The default ones are in each hero's file.
import type { HeroPower } from "../../rules/character/types";
import { dagger, handCrossbow, longsword } from "../gear";

// The main weapon is swapped for the hero's own.

export const hackAndHew: HeroPower = {
  id: "hack-and-hew",
  name: "Hack and Hew",
  action: "standard",
  usage: "encounter",
  maxTargets: 2,
  secondAttack: true,
  invigorating: true,
  attack: { weapon: longsword, ability: "str", vs: "ac" },
  hit: [{ type: "weaponDamage", times: 1, abilities: ["str"] }],
};

export const kingsCastle: HeroPower = {
  id: "kings-castle",
  name: "King's Castle",
  action: "standard",
  usage: "encounter",
  swap: true,
  attack: { weapon: dagger, ability: "dex", vs: "reflex" },
  hit: [{ type: "weaponDamage", times: 2, abilities: ["dex"] }],
};

export const kingsCastleCrossbow: HeroPower = {
  ...kingsCastle,
  id: "kings-castle-crossbow",
  name: "King's Castle (bow)",
  sharesUse: kingsCastle.id,
  attack: { weapon: handCrossbow, ability: "dex", vs: "reflex" },
};

export const causeFear: HeroPower = {
  id: "cause-fear",
  name: "Cause Fear",
  action: "standard",
  usage: "encounter",
  range: 10,
  attack: { implement: true, ability: "wis", vs: "will" },
  hit: [{ type: "flee", plus: "cha" }],
};
