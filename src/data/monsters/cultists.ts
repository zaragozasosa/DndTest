import type { StatBlock } from "../../rules/types";

/**
 * People who worship things from the Far Realm. By the book, humans take a Nature check.
 * Here it's Dungeoneering, the skill for the Far Realm, which the rogue can train.
 */
export const cultists: StatBlock[] = [
  {
    // Slow and easy to hit, but it takes and deals a lot of damage. A good target for Brute Strike.
    id: "cult-brute",
    name: "Cult brute",
    level: 2,
    type: "Natural humanoid (human), touched by the Far Realm",
    knowledge: "dungeoneering",
    role: "brute",
    maxHp: 38,
    defenses: { ac: 14, fortitude: 15, reflex: 12, will: 12 },
    speed: 5,
    initiativeMod: 1,
    powers: [
      {
        id: "maul",
        name: "Maul",
        action: "standard",
        basic: true,
        target: { type: "melee", reach: 1 },
        attack: { bonus: 5, vs: "ac" },
        hit: [{ type: "damage", dice: "1d10", bonus: 5 }],
      },
    ],
  },
  {
    id: "cult-initiate",
    name: "Cult initiate",
    level: 1,
    type: "Natural humanoid (human), touched by the Far Realm",
    knowledge: "dungeoneering",
    role: "skirmisher",
    minion: true,
    maxHp: 1,
    defenses: { ac: 15, fortitude: 12, reflex: 13, will: 11 },
    speed: 6,
    initiativeMod: 3,
    powers: [
      {
        id: "shiv",
        name: "Shiv",
        action: "standard",
        basic: true,
        target: { type: "melee", reach: 1 },
        attack: { bonus: 6, vs: "ac" },
        hit: [{ type: "damage", bonus: 4 }],
      },
    ],
  },
  {
    id: "cult-slinger",
    name: "Cult slinger",
    level: 1,
    type: "Natural humanoid (human), touched by the Far Realm",
    knowledge: "dungeoneering",
    role: "artillery",
    maxHp: 22,
    defenses: { ac: 13, fortitude: 12, reflex: 14, will: 12 },
    speed: 6,
    initiativeMod: 3,
    powers: [
      {
        id: "sling",
        name: "Sling",
        action: "standard",
        target: { type: "ranged", range: 10 },
        attack: { bonus: 7, vs: "ac" },
        hit: [{ type: "damage", dice: "1d6", bonus: 3 }],
      },
      {
        id: "knife",
        name: "Knife",
        action: "standard",
        basic: true,
        target: { type: "melee", reach: 1 },
        attack: { bonus: 5, vs: "ac" },
        hit: [{ type: "damage", dice: "1d4", bonus: 2 }],
      },
    ],
  },
];
