import type { Armor, Shield, Weapon } from "../rules/character/types";

export const clothArmor: Armor = { name: "Cloth armor", ac: 0, heavy: false, speedPenalty: 0, checkPenalty: 0 };
export const leatherArmor: Armor = { name: "Leather armor", ac: 2, heavy: false, speedPenalty: 0, checkPenalty: 0 };
export const chainmail: Armor = { name: "Chainmail", ac: 6, heavy: true, speedPenalty: 1, checkPenalty: 1 };
export const scaleArmor: Armor = { name: "Scale armor", ac: 7, heavy: true, speedPenalty: 1, checkPenalty: 0 };

export const lightShield: Shield = { name: "Light shield", bonus: 1, checkPenalty: 0 };
export const heavyShield: Shield = { name: "Heavy shield", bonus: 2, checkPenalty: 2 };

export const longsword: Weapon = { name: "Longsword", proficiency: 3, dice: "1d8", group: "heavy blade" };
export const shortSword: Weapon = { name: "Short sword", proficiency: 3, dice: "1d6", group: "light blade" };
/** Heavier than a longsword, but less accurate. */
export const battleaxe: Weapon = { name: "Battleaxe", proficiency: 2, dice: "1d10", group: "axe" };
export const greatsword: Weapon = { name: "Greatsword", proficiency: 3, dice: "1d10", group: "heavy blade", twoHanded: true };
export const dagger: Weapon = { name: "Dagger", proficiency: 3, dice: "1d4", group: "light blade", lightThrown: true };
/** Also a polearm, but no feat here needs that. */
export const greatspear: Weapon = { name: "Greatspear", proficiency: 3, dice: "1d10", group: "spear", twoHanded: true, reach: 2, needsFeat: "Weapon Proficiency" };
export const warhammer: Weapon = { name: "Warhammer", proficiency: 2, dice: "1d10", group: "hammer", versatile: true };
export const quarterstaff: Weapon = { name: "Quarterstaff", proficiency: 2, dice: "1d8", group: "staff", twoHanded: true };
export const executionAxe: Weapon = {
  name: "Execution axe", proficiency: 2, dice: "1d12", group: "axe", twoHanded: true, brutal: 2, highCrit: true, needsFeat: "Dwarven Weapon Training",
};
export const thrownHandaxe: Weapon = { name: "Handaxe", proficiency: 2, dice: "1d6", range: 5, group: "axe" };
export const handCrossbow: Weapon = { name: "Hand crossbow", proficiency: 2, dice: "1d6", range: 10, group: "crossbow" };
