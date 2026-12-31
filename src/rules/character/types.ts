import type { ActionKind, Bonus, Defense, Dice, Effect, Features, Skill, StatBlock, Usage, ZoneSpec } from "../types";

export type Ability = "str" | "con" | "dex" | "int" | "wis" | "cha";
export type AbilityScores = Record<Ability, number>;

export interface Race {
  name: string;
  speed: number;
  defenses: Partial<Record<Defense, number>>;
  /** +2 to each of `always`, and to one of `choose`. */
  abilityBonus: { always: Ability[]; choose: Ability[] };
  /** Feats on top of the one everyone gets at level 1. */
  bonusFeats?: number;
  /** At-will powers on top of the two everyone gets at level 1. */
  bonusAtWills?: number;
  /** Can be taken instead of the bonus at-will. */
  heroicEffort?: Feature;
  /** Training in one more skill, which doesn't have to be on the class's list. */
  bonusSkill?: true;
  /** Racial bonuses to skills. */
  skills?: Partial<Record<Skill, number>>;
  /** Armor doesn't slow it down. */
  ignoresArmorSpeed?: true;
  features?: Feature[];
}

/** Something a class or race can do. */
export interface Feature {
  name: string;
  /** What it does, for the character sheet. */
  text: string;
  /** What it does in combat, for the rules engine. */
  grants?: Features;
}

export type WeaponGroup = "heavy blade" | "light blade" | "axe" | "mace" | "spear" | "staff" | "crossbow";

export interface Feat extends Feature {
  /** Bonuses to the character's numbers. All but initiative double at level 11 and triple at level 21. */
  bonuses?: {
    /** A feat bonus. */
    initiative?: number;
    maxHp?: number;
    /** A feat bonus that doesn't grow with level. */
    ac?: number;
    /** Feat bonuses, only for attacks with this group of weapons. */
    weapon?: { group: WeaponGroup; attack?: number; damage?: number };
    /** More damage with a light blade and combat advantage. */
    lightBladeDamage?: number;
  };
  /** Like grants, for numbers that depend on abilities. */
  grantsFrom?: (modifiers: AbilityScores) => Features;
  /** For people to read. Leave out if anyone can take it. */
  prerequisite?: string;
  /** Checks the prerequisite. */
  allows?: (character: Character) => boolean;
}

export interface CharacterClass {
  name: string;
  /** Added to the Constitution score at level 1. */
  baseHp: number;
  hpPerLevel: number;
  /** Healing surges per day, before the Constitution modifier. */
  surges: number;
  defenses: Partial<Record<Defense, number>>;
  /** Skills it always has training in, plus this many picks from a list. */
  skills: { trained: Skill[]; picks: number; choose: Skill[] };
  /** Bonus to attack rolls with this weapon. */
  weaponTalent?: (weapon: Weapon) => number;
  /** Bonus to AC while holding a staff. */
  staffDefense?: number;
  features: (modifiers: AbilityScores) => Feature[];
}

export interface Armor {
  name: string;
  ac: number;
  /** Heavy armor doesn't add Dexterity or Intelligence to AC. */
  heavy: boolean;
  speedPenalty: number;
  /** Taken off skills like Athletics and Stealth. */
  checkPenalty: number;
}

export interface Shield {
  name: string;
  /** Added to both AC and Reflex. */
  bonus: number;
  checkPenalty: number;
}

export interface Weapon {
  name: string;
  proficiency: number;
  dice: Dice;
  /** Squares. Leave out for melee weapons. */
  range?: number;
  /** Some feats only help with one group. */
  group: WeaponGroup;
  /** Leaves no hand for a shield. */
  twoHanded?: true;
}

/** Like Effect, but numbers that depend on the character are given as an ability. */
export type HeroEffect =
  | Exclude<Effect, { type: "damage" | "damageAnother" | "push" | "tempHp" }>
  /** Weapon dice, multiplied by `times`, plus the modifiers of these abilities. */
  | { type: "weaponDamage"; times: number; abilities: Ability[] }
  /** Damage that doesn't come from a weapon. */
  | { type: "abilityDamage"; dice: Dice; ability: Ability }
  | { type: "damageAnother"; ability: Ability }
  /** Plus half your level. */
  | { type: "tempHp"; ability: Ability }
  | { type: "push"; squares: number; plus: Ability };

export interface HeroPower {
  id: string;
  name: string;
  action: ActionKind;
  /** The melee basic attack. */
  basic?: true;
  rangedBasic?: true;
  usage?: Usage;
  /** How many times it can be used per battle, if more than once. */
  uses?: number;
  /** Left out when the character has no shield. */
  needsShield?: true;
  /** Not used up on a miss. */
  reliable?: true;
  /** Deals half its damage, and nothing else, on a miss. */
  halfOnMiss?: true;
  /** Damage on a miss: this ability's modifier with a two-handed weapon, or half of it with others. */
  missDamage?: Ability;
  /** For a "riposte" effect: strike back with the same weapon and this ability, against AC. */
  riposte?: Ability;
  /** Added to the attack roll. */
  accuracy?: number;
  /** For ranged powers without a weapon. */
  range?: number;
  /** Hits every enemy in an area centered up to `range` squares away. */
  area?: { radius: number; range: number };
  /** A blast or area also hits allies, and you if you are inside. */
  everyone?: true;
  /** Can attack a second creature too. */
  maxTargets?: 2;
  /** Left behind by an area. Its damage can be an ability modifier. */
  zone?: Omit<ZoneSpec, "damage"> & { damage: number | Ability };
  /** Teleport yourself up to this many squares. */
  teleport?: number;
  /** Hits every enemy in an area this wide next to you, instead of one target. */
  blast?: number;
  /** Hits every enemy this close to you, instead of one target. */
  burst?: { radius: number; undeadOnly?: true };
  /** Helps you or one ally within this many squares. */
  ally?: number;
  /** Squares you can move before attacking, as part of the same action. */
  moveFirst?: number;
  /** Leave out for powers without an attack roll, and the weapon for powers that don't use one. */
  attack?: { weapon?: Weapon; ability: Ability; vs: Defense };
  hit: HeroEffect[];
  /** Happens after the attack, hit or miss. */
  effect?: HeroEffect[];
}

/** Everything chosen when making a character. The numbers are worked out by buildHero. */
export interface Character {
  id: string;
  name: string;
  level: number;
  race: Race;
  class: CharacterClass;
  /** Final scores, with any racial bonus already added. */
  abilities: AbilityScores;
  /** Which of the race's choices got its +2. */
  racialBonus: Ability;
  /** Took the race's Heroic Effort instead of its bonus at-will. */
  heroicEffort?: true;
  /** The chosen ones, without those that everyone in the class has. */
  trainedSkills: Skill[];
  armor: Armor;
  shield?: Shield;
  feats?: Feat[];
  powers: HeroPower[];
}

export type SheetStat = "maxHp" | "speed" | "initiative" | Defense;

/** A finished character: a stat block for combat, plus what the character sheet explains. */
export interface Hero {
  character: Character;
  statBlock: StatBlock;
  modifiers: AbilityScores;
  /** Where each number comes from. The parts always add up to the number in the stat block. */
  parts: Record<SheetStat, Bonus[]>;
  /** The same for attack rolls, by power id. */
  attackParts: Record<string, Bonus[]>;
  skillParts: Record<Skill, Bonus[]>;
  surgesPerDay: number;
  /** From the class. */
  features: Feature[];
  /** From the race, starting with its plain bonuses. */
  traits: Feature[];
}
