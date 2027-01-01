import type { Race } from "../rules/character/types";

export const human: Race = {
  name: "Human",
  speed: 6,
  defenses: { fortitude: 1, reflex: 1, will: 1 },
  abilityBonus: { always: [], choose: ["str", "con", "dex", "int", "wis", "cha"] },
  bonusFeats: 1,
  bonusAtWills: 1,
  heroicEffort: {
    name: "Heroic Effort",
    text: "Once per battle, when one of your attacks misses, add 4 to the roll. Takes no action.",
    grants: { heroicEffort: true },
  },
  bonusSkill: true,
};

/** Their saving throw bonus against poison isn't in the game yet. */
export const dwarf: Race = {
  name: "Dwarf",
  speed: 5,
  defenses: {},
  abilityBonus: { always: ["con"], choose: ["str", "wis"] },
  skills: { dungeoneering: 2, endurance: 2 },
  ignoresArmorSpeed: true,
  features: [
    { name: "Dwarven Resilience", text: "Second Wind takes a minor action instead of a standard one." },
    {
      name: "Stand Your Ground",
      text: "Pushes and slides move you 1 square less.",
      grants: { standYourGround: 1 },
    },
    { name: "Dwarven Weapon Proficiency", text: "Can use a warhammer." },
  ],
};

/**
 * Being small only matters for big weapons, which no halfling here uses. Their
 * saving throw bonus against fear isn't in the game yet.
 */
export const halfling: Race = {
  name: "Halfling",
  speed: 6,
  defenses: {},
  abilityBonus: { always: ["dex"], choose: ["con", "cha"] },
  skills: { acrobatics: 2, thievery: 2 },
  features: [
    { name: "Nimble Reaction", text: "+2 AC against opportunity attacks.", grants: { nimbleReaction: 2 } },
    {
      name: "Second Chance",
      text: "Once per battle, when an attack hits you on someone else's turn, make the enemy roll again. The new roll counts, even if it's worse for you. Uses your immediate action.",
      grants: { secondChance: true },
    },
  ],
};

/** Their Fey Step is with the hero's powers. Saving throws against charms aren't in the game yet. */
export const eladrin: Race = {
  name: "Eladrin",
  speed: 6,
  defenses: { will: 1 },
  abilityBonus: { always: ["int"], choose: ["dex", "cha"] },
  bonusSkill: true,
  skills: { arcana: 2, history: 2 },
};
