import type { CharacterClass } from "../rules/character/types";

export const fighter: CharacterClass = {
  name: "Fighter",
  baseHp: 15,
  hpPerLevel: 6,
  surges: 9,
  skills: { trained: [], picks: 3, choose: ["athletics", "endurance", "heal", "intimidate", "streetwise"] },
  defenses: { fortitude: 2 },
  weaponTalent: () => 1,
  features: ({ wis }) => [
    {
      name: "Combat Challenge",
      text:
        "Attacking an enemy marks it, hit or miss: -2 to attack anyone else. If it is next to you and shifts, " +
        "or attacks someone else, you make a basic attack against it first.",
      grants: { combatChallenge: true },
    },
    {
      name: "Combat Superiority",
      text: `+${wis} to opportunity attacks (Wisdom), and a hit with one stops the enemy's movement.`,
      grants: { combatSuperiority: wis },
    },
    { name: "Weapon Talent", text: "+1 to weapon attack rolls." },
  ],
};

export const rogue: CharacterClass = {
  name: "Rogue",
  baseHp: 12,
  hpPerLevel: 5,
  surges: 6,
  skills: {
    trained: ["stealth", "thievery"],
    picks: 4,
    choose: ["acrobatics", "athletics", "bluff", "dungeoneering", "insight", "intimidate", "perception", "streetwise"],
  },
  defenses: { reflex: 2 },
  weaponTalent: (weapon) => (weapon.name === "Dagger" ? 1 : 0),
  features: ({ cha }) => [
    {
      name: "Sneak Attack",
      text: "Once per round, +2d6 damage on a hit with combat advantage.",
      grants: { sneakAttack: "2d6" },
    },
    {
      name: "First Strike",
      text: "Combat advantage against anyone who hasn't had a turn yet.",
      grants: { firstStrike: true },
    },
    {
      name: "Artful Dodger",
      text: `+${cha} AC against opportunity attacks (Charisma).`,
      grants: { artfulDodger: cha },
    },
    { name: "Weapon Talent", text: "+1 to attack rolls with a dagger." },
  ],
};

export const cleric: CharacterClass = {
  name: "Cleric",
  baseHp: 12,
  hpPerLevel: 5,
  surges: 7,
  skills: { trained: ["religion"], picks: 3, choose: ["arcana", "diplomacy", "heal", "history", "insight"] },
  defenses: { will: 2 },
  features: ({ wis }) => [
    {
      name: "Healer's Lore",
      text: `+${wis} HP whenever one of your powers heals someone (Wisdom).`,
      grants: { healersLore: wis },
    },
  ],
};

export const wizard: CharacterClass = {
  name: "Wizard",
  baseHp: 10,
  hpPerLevel: 4,
  surges: 6,
  skills: {
    trained: ["arcana"], picks: 3, choose: ["diplomacy", "dungeoneering", "history", "insight", "nature", "religion"],
  },
  defenses: { will: 2 },
  staffDefense: 1,
  // By the book, it can also raise a defense once per battle, after seeing the attack.
  features: () => [{ name: "Staff of Defense", text: "+1 AC while you hold a staff." }],
};
