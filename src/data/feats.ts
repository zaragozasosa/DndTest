import type { Character, Feat, WeaponGroup } from "../rules/character/types";

// The ones in the game. docs/feats.md lists more that would suit these heroes.

export const shieldPush: Feat = {
  name: "Shield Push",
  prerequisite: "a shield",
  allows: (character) => character.class.name === "Fighter" && character.shield !== undefined,
  text: "A hit with Combat Challenge also pushes the target 1 square. If that puts it out of reach, its attack is lost.",
  grants: { shieldPush: 1 },
};

export const actionSurge: Feat = {
  name: "Action Surge",
  prerequisite: "human",
  allows: (character) => character.race.name === "Human",
  text: "+3 to attack rolls with the extra action from an action point.",
  grants: { actionSurge: 3 },
};

export const backstabber: Feat = {
  name: "Backstabber",
  prerequisite: "rogue",
  allows: (character) => character.class.name === "Rogue",
  text: "Sneak Attack rolls d8s: +2d8 damage instead of +2d6.",
  // Replaces the dice from the class feature.
  grants: { sneakAttack: "2d8" },
};

export const nimbleBlade: Feat = {
  name: "Nimble Blade",
  prerequisite: "Dexterity 15",
  allows: (character) => character.abilities.dex >= 15,
  text: "+1 to attack rolls with a light blade, such as a short sword, when you have combat advantage.",
  grants: { nimbleBlade: 1 },
};

export const toughness: Feat = {
  name: "Toughness",
  text: "+5 hit points.",
  bonuses: { maxHp: 5 },
};

// By the book anyone can take these three. Here you need the weapon, or they would do nothing.
const uses = (group: WeaponGroup) => (character: Character) =>
  character.powers.some((power) => power.attack?.weapon?.group === group);

export const weaponFocus = (group: WeaponGroup): Feat => ({
  name: `Weapon Focus (${group})`,
  prerequisite: `a weapon from the ${group} group`,
  allows: uses(group),
  text: "+1 damage with this group of weapons.",
  bonuses: { weapon: { group, damage: 1 } },
});

export const heavyBladeExpertise: Feat = {
  name: "Heavy Blade Expertise",
  prerequisite: "a heavy blade",
  allows: uses("heavy blade"),
  text: "+1 to attack rolls with a heavy blade, such as a longsword, and +2 to all defenses against opportunity attacks.",
  bonuses: { weapon: { group: "heavy blade", attack: 1 } },
  grants: { opportunityDefense: 2 },
};

export const lightBladeExpertise: Feat = {
  name: "Light Blade Expertise",
  prerequisite: "a light blade",
  allows: uses("light blade"),
  text: "+1 to attack rolls with a light blade, such as a short sword, and +1 damage with it when you have combat advantage.",
  bonuses: { weapon: { group: "light blade", attack: 1 }, lightBladeDamage: 1 },
};

export const improvedInitiative: Feat = {
  name: "Improved Initiative",
  text: "+4 initiative, so you act earlier in the battle.",
  bonuses: { initiative: 4 },
};

export const defensiveMobility: Feat = {
  name: "Defensive Mobility",
  text: "+2 AC against opportunity attacks.",
  grants: { defensiveMobility: 2 },
};

export const battleHealer: Feat = {
  name: "Battle Healer",
  prerequisite: "cleric",
  allows: (character) => character.class.name === "Cleric",
  text: "Healing Word also heals you for your Strength modifier.",
  grantsFrom: ({ str }) => ({ battleHealer: Math.max(0, str) }),
};

export const unarmoredAgility: Feat = {
  name: "Unarmored Agility",
  prerequisite: "cloth armor or none",
  allows: (character) => character.armor.ac === 0,
  text: "+2 AC while you wear cloth armor or none.",
  bonuses: { ac: 2 },
};
