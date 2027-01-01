import type { Character, Feat, Weapon, ImplementGroup, WeaponGroup } from "../rules/character/types";
import { greatspear } from "./gear";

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

// By the book anyone can take these. Here you need the weapon, or they would do nothing.
const uses = (group: WeaponGroup) => (character: Character) =>
  character.powers.some((power) => power.attack?.weapon?.group === group);

export const weaponFocus = (group: WeaponGroup): Feat => ({
  name: `Weapon Focus (${group})`,
  prerequisite: `a weapon from the ${group} group`,
  allows: uses(group),
  text: "+1 damage with this group of weapons.",
  bonuses: { weapon: { group, damage: 1 } },
});

export const dwarvenWeaponTraining: Feat = {
  name: "Dwarven Weapon Training",
  prerequisite: "a dwarf with an axe or a hammer",
  allows: (character) => character.race.name === "Dwarf" && (uses("axe")(character) || uses("hammer")(character)),
  text: "Lets you use any axe or hammer, and adds 2 to damage with them.",
  bonuses: { weapon: { group: ["axe", "hammer"], damage: 2, fixed: true } },
  proficiency: ({ group }) => group === "axe" || group === "hammer",
};

/** For a superior weapon, which nobody can use without it. */
export const weaponProficiency = (weapon: Weapon): Feat => ({
  name: `Weapon Proficiency (${weapon.name.toLowerCase()})`,
  prerequisite: `a ${weapon.name.toLowerCase()}`,
  allows: (character) => character.powers.some((power) => power.attack?.weapon?.name === weapon.name),
  text: `Lets you use a ${weapon.name.toLowerCase()}.`,
  proficiency: ({ name }) => name === weapon.name,
});

export const greatspearProficiency = weaponProficiency(greatspear);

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

export const staffExpertise: Feat = {
  name: "Staff Expertise",
  prerequisite: "a staff",
  allows: uses("staff"),
  text:
    "+1 to attack rolls with spells and melee attacks that use your staff. Your ranged and area spells don't provoke " +
    "opportunity attacks, and your staff reaches 1 square further.",
  bonuses: {
    weapon: { group: "staff", attack: 1 },
    implement: { group: "staff", attack: 1, safe: true },
    reach: { group: "staff", squares: 1 },
  },
};

/** For one group of weapons and one kind of implement. */
export const versatileExpertise = (group: WeaponGroup, implement: ImplementGroup): Feat => ({
  name: `Versatile Expertise (${group}, ${implement})`,
  prerequisite: `a weapon from the ${group} group`,
  allows: uses(group),
  text: `+1 to attack rolls with this group of weapons, and with powers that use your ${implement}.`,
  bonuses: { weapon: { group, attack: 1 }, implement: { group: implement, attack: 1 } },
});

export const nimbleDodge: Feat = {
  name: "Nimble Dodge",
  prerequisite: "a halfling of a martial class",
  allows: ({ race, class: { name } }) => race.name === "Halfling" && ["Fighter", "Rogue"].includes(name),
  text: "When you use Second Chance, the enemy takes -5 to the new roll, which can't be a critical hit.",
  grants: { nimbleDodge: 5 },
};

export const improvedInitiative: Feat = {
  name: "Improved Initiative",
  text: "+4 initiative, so you act earlier in the battle.",
  bonuses: { initiative: 4 },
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
