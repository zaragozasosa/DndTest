import type { CharacterClass } from "../rules/character/types";
import { chainmail, scaleArmor } from "./gear";

export const fighter: CharacterClass = {
  name: "Fighter",
  canCharge: true,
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
  canCharge: true,
  baseHp: 12,
  hpPerLevel: 5,
  surges: 6,
  skills: {
    trained: ["stealth", "thievery"],
    picks: 4,
    choose: ["acrobatics", "athletics", "bluff", "dungeoneering", "insight", "intimidate", "perception", "streetwise"],
  },
  defenses: { reflex: 2 },
  features: () => [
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
      name: "Hide",
      text:
        "Free action that ends your move: a Stealth check against enemies that walls almost completely block. -5 if you moved more than 2 squares. " +
        "You have combat advantage against enemies you're hidden from, and they get -5 to hit you.",
      grants: { canHide: true },
    },
  ],
  talents: {
    title: "Rogue talent",
    options: [
      {
        id: "weapon-talent",
        name: "Weapon Talent",
        text: "+1 to attack rolls with a dagger.",
        attack: ({ name }) => (name === "Dagger" ? 1 : 0),
      },
      {
        id: "sharpshooter-talent",
        name: "Sharpshooter Talent",
        // The range comes from Far Shot, which it gives for free.
        text: "+1 to attack rolls with a hand crossbow, and 5 more squares of range.",
        attack: ({ group }) => (group === "crossbow" ? 1 : 0),
        extraRange: ({ group }) => (group === "crossbow" ? 5 : 0),
      },
    ],
  },
  builds: {
    title: "Rogue tactics",
    options: [
      {
        id: "artful-dodger",
        feature: ({ cha }) => ({
          name: "Artful Dodger",
          text: `+${cha} AC against opportunity attacks (Charisma).`,
          grants: { artfulDodger: cha },
        }),
      },
      {
        id: "cunning-sneak",
        feature: () => ({
          name: "Cunning Sneak",
          text:
            "When a move ends 3 or more squares from where it started, you can hide from every enemy with a wall " +
            "or a thicket in the way. No penalty for moving more than 2 squares. Enemies can't target you in a thicket until they find you, and you make no opportunity attacks against them.",
          grants: { cunningSneak: true },
        }),
      },
    ],
  },
};

export const cleric: CharacterClass = {
  name: "Cleric",
  canCharge: true,
  baseHp: 12,
  hpPerLevel: 5,
  surges: 7,
  skills: { trained: ["religion"], picks: 3, choose: ["arcana", "diplomacy", "heal", "history", "insight"] },
  defenses: { will: 2 },
  implements: ["holy symbol"],
  features: () => [],
  builds: {
    title: "Cleric lore",
    options: [
      {
        id: "healers-lore",
        armor: chainmail,
        feature: ({ wis }) => ({
          name: "Healer's Lore",
          text: `+${wis} HP whenever one of your powers heals someone (Wisdom).`,
          grants: { healersLore: wis },
        }),
      },
      {
        id: "battle-clerics-lore",
        armor: scaleArmor,
        shieldBonus: 2,
        feature: () => ({
          name: "Battle Cleric's Lore",
          text: "Scale armor, and +2 AC without needing a shield. Whoever your powers heal gets +2 to attack rolls until the end of your next turn.",
          grants: { battleLore: 2 },
        }),
      },
    ],
  },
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
  implements: ["staff"],
  staffDefense: 1,
  // By the book, it can also raise a defense once per battle, after seeing the attack.
  features: () => [{ name: "Staff of Defense", text: "+1 AC while you hold a staff." }],
};
