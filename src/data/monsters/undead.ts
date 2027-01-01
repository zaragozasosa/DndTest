import type { StatBlock } from "../../rules/types";

/** The numbers are our own, not from the Monster Manual. */
export const undead: StatBlock[] = [
  {
    id: "skeleton-guard",
    name: "Skeleton guard",
    level: 2,
    type: "Natural animate (undead)",
    knowledge: ["religion", "arcana"],
    role: "soldier",
    undead: true,
    maxHp: 36,
    defenses: { ac: 16, fortitude: 14, reflex: 14, will: 13 },
    vulnerable: { radiant: 5 },
    speed: 5,
    initiativeMod: 3,
    features: { shieldWall: 2 },
    powers: [
      {
        id: "rusty-sword",
        name: "Rusty sword",
        action: "standard",
        basic: true,
        target: { type: "melee", reach: 1 },
        attack: { bonus: 7, vs: "ac" },
        hit: [{ type: "damage", dice: "1d8", bonus: 4 }, { type: "condition", condition: "marked" }],
      },
    ],
  },
  {
    // Weak alone, but it leaves bones that can be raised again.
    id: "crumbling-skeleton",
    name: "Crumbling skeleton",
    level: 1,
    type: "Natural animate (undead)",
    knowledge: ["religion", "arcana"],
    role: "skirmisher",
    undead: true,
    minion: true,
    leavesBones: true,
    maxHp: 1,
    defenses: { ac: 14, fortitude: 12, reflex: 13, will: 11 },
    speed: 6,
    initiativeMod: 2,
    powers: [
      {
        id: "bony-fist",
        name: "Bony fist",
        action: "standard",
        basic: true,
        target: { type: "melee", reach: 1 },
        attack: { bonus: 6, vs: "ac" },
        hit: [{ type: "damage", bonus: 4 }],
      },
    ],
  },
];
