// What a player can choose for a hero, and whether the choices are legal.
import type { Skill } from "../types";
import { SKILLS, buildOf, talentOf } from "./buildHero";
import type { Ability, AbilityScores, Character, Feat, HeroPower, Race, Weapon } from "./types";

export interface FeatOption {
  id: string;
  /** Some feats depend on the main weapon. */
  feat: (weapon: Weapon) => Feat;
}

/** An at-will or encounter power to choose. */
export interface PowerOption {
  id: string;
  /** Usually one. Powers that work with a melee or a ranged weapon have one for each. */
  powers: HeroPower[];
}

/** What one hero can choose from. The character itself is the default. */
export interface HeroOptions {
  character: Character;
  /** The first is the one the default character uses. */
  weapons: Weapon[];
  /** Every at-will power this hero could pick, in the order the powers are listed in combat. */
  atWills: PowerOption[];
  /** Encounter powers to pick one from, for heroes who have a choice. */
  encounters?: PowerOption[];
  feats: FeatOption[];
}

/** Plain data, so it can be saved. */
export interface HeroChoices {
  /** Before the race's bonuses. */
  scores: AbilityScores;
  racialBonus: Ability;
  weapon: string;
  atWills: string[];
  /** Id of the chosen encounter power, for heroes who have a choice. */
  encounter?: string;
  feats: string[];
  /** Id of the class's build, such as a cleric's lore. */
  build?: string;
  /** Id of the class's talent, such as a rogue's. */
  talent?: string;
  /** Heroic Effort instead of the bonus at-will, for humans. */
  heroicEffort: boolean;
  /** Without the ones that everyone in the class has. */
  trainedSkills: Skill[];
}

const ABILITIES: Ability[] = ["str", "con", "dex", "int", "wis", "cha"];
const RACIAL_BONUS = 2;
export const MIN_SCORE = 8;
export const MAX_SCORE = 18;
/**
 * The price of each score, from 8 up. By the book you get 22 points, and start with one 8
 * and five 10s. Starting from all 8s costs the same if you get the 10s' 10 points too.
 */
const COSTS = [0, 1, 2, 3, 4, 5, 7, 9, 11, 14, 18];
const POINTS = 22 + 10;

const costOf = (score: number): number => COSTS[score - MIN_SCORE];

/** Points still to spend. Negative if the scores cost too much. */
export const pointsLeft = (scores: AbilityScores): number =>
  POINTS - ABILITIES.reduce((total, ability) => total + costOf(scores[ability]), 0);

const lowScores = (scores: AbilityScores): number => ABILITIES.filter((ability) => scores[ability] < 10).length;

/** Can this score go up or down by one, as far as point buy is concerned? */
export function canChange(scores: AbilityScores, ability: Ability, by: 1 | -1): boolean {
  const score = scores[ability] + by;
  if (score < MIN_SCORE || score > MAX_SCORE) return false;
  const changed = { ...scores, [ability]: score };
  return pointsLeft(changed) >= 0 && lowScores(changed) <= 1;
}

/** What the race adds to one ability. */
export const racialBonusTo = (race: Race, chosen: Ability, ability: Ability): number =>
  race.abilityBonus.always.includes(ability) || chosen === ability ? RACIAL_BONUS : 0;

export const featSlots = (race: Race): number => 1 + (race.bonusFeats ?? 0);

export const atWillSlots = (race: Race, heroicEffort = false): number => 2 + (heroicEffort ? 0 : (race.bonusAtWills ?? 0));

export const skillSlots = ({ race, class: { skills } }: Character): number => skills.picks + (race.bonusSkill ? 1 : 0);

/** Skills that aren't on the class's list. Only some races can have one. */
const outsideClass = ({ class: { skills } }: Character, chosen: Skill[]): Skill[] =>
  chosen.filter((skill) => !skills.choose.includes(skill));

/** Can this skill be added to the chosen ones? */
export function canTrain(character: Character, chosen: Skill[], skill: Skill): boolean {
  const { race, class: { skills } } = character;
  if (skills.trained.includes(skill) || chosen.includes(skill) || chosen.length >= skillSlots(character)) return false;
  return outsideClass(character, [...chosen, skill]).length <= (race.bonusSkill ? 1 : 0);
}

const mapScores = (change: (ability: Ability) => number): AbilityScores =>
  Object.fromEntries(ABILITIES.map((ability) => [ability, change(ability)])) as AbilityScores;

export function defaultChoices({ character, weapons, atWills, encounters, feats }: HeroOptions): HeroChoices {
  const { racialBonus } = character;
  const known = character.powers.map((power) => power.id);
  const names = (character.feats ?? []).map((feat) => feat.name);
  return {
    scores: mapScores((ability) => character.abilities[ability] - racialBonusTo(character.race, racialBonus, ability)),
    racialBonus,
    build: buildOf(character)?.id,
    talent: talentOf(character)?.id,
    heroicEffort: character.heroicEffort === true,
    trainedSkills: character.trainedSkills,
    weapon: weapons[0].name,
    atWills: atWills.filter(({ powers }) => powers.every((power) => known.includes(power.id))).map(({ id }) => id),
    encounter: encounters?.find(({ powers }) => powers.every((power) => known.includes(power.id)))?.id,
    feats: feats.filter(({ feat }) => names.includes(feat(weapons[0]).name)).map(({ id }) => id),
  };
}

export const weaponOf = ({ weapons }: HeroOptions, choices: HeroChoices): Weapon =>
  weapons.find((weapon) => weapon.name === choices.weapon) ?? weapons[0];

/** The character with these choices made. It may still break a rule: see problemsWith. */
export function applyChoices(options: HeroOptions, choices: HeroChoices): Character {
  const { character, weapons, atWills, encounters = [], feats } = options;
  const optional = [...atWills, ...encounters].flatMap((option) => option.powers).map((power) => power.id);
  const chosen = atWills.filter(({ id }) => choices.atWills.includes(id)).flatMap((option) => option.powers);
  const encounter = encounters.filter(({ id }) => id === choices.encounter).flatMap((option) => option.powers);
  const fixed = character.powers.filter((power) => !optional.includes(power.id));
  const isBasic = (power: HeroPower) => power.basic || power.rangedBasic;
  const weapon = weaponOf(options, choices);
  const shield = weapon.twoHanded ? undefined : character.shield;
  const build = buildOf({ class: character.class, build: choices.build });
  return {
    ...character,
    build: build?.id,
    talent: talentOf({ class: character.class, talent: choices.talent })?.id,
    armor: build?.armor ?? character.armor,
    abilities: mapScores(
      (ability) => choices.scores[ability] + racialBonusTo(character.race, choices.racialBonus, ability),
    ),
    racialBonus: choices.racialBonus,
    heroicEffort: choices.heroicEffort || undefined,
    trainedSkills: choices.trainedSkills,
    shield,
    feats: feats.filter(({ id }) => choices.feats.includes(id)).map(({ feat }) => feat(weapon)),
    powers: [...fixed.filter(isBasic), ...chosen, ...encounter, ...fixed.filter((power) => !isBasic(power))]
      .filter((power) => shield || !power.needsShield)
      .filter((power) => weapon.lightThrown || !power.needsThrown)
      .map((power) => {
        if (power.attack?.weapon !== weapons[0]) return power;
        return { ...power, attack: { ...power.attack, weapon } };
      }),
  };
}

/** Some weapons need a feat. */
export const isProficient = (weapon: Weapon, { feats = [] }: Character): boolean =>
  !weapon.needsFeat || feats.some((feat) => feat.proficiency?.(weapon));

/** Why these choices aren't allowed. Empty if they are. */
export function problemsWith(options: HeroOptions, choices: HeroChoices): string[] {
  const character = applyChoices(options, choices);
  const slots = featSlots(character.race);
  const atWillLimit = atWillSlots(character.race, choices.heroicEffort);
  const missing = atWillLimit - choices.atWills.length;
  const untrained = skillSlots(character) - choices.trainedSkills.length;
  const chosen = options.atWills.filter(({ id }) => choices.atWills.includes(id));
  const weapon = weaponOf(options, choices);
  return [
    ...(pointsLeft(choices.scores) < 0 ? ["The ability scores cost too many points"] : []),
    ...(lowScores(choices.scores) > 1 ? ["Only one ability score can start below 10"] : []),
    ...(choices.feats.length > slots ? [`Too many feats: the limit is ${slots}`] : []),
    ...(character.feats ?? [])
      .filter((feat) => feat.allows && !feat.allows(character))
      .map((feat) => `${feat.name} needs ${feat.prerequisite}`),
    ...(isProficient(weapon, character) ? [] : [`${weapon.name} needs the ${weapon.needsFeat} feat`]),
    ...(missing > 0 ? [`Choose ${missing} more at-will ${missing === 1 ? "power" : "powers"}`] : []),
    ...(missing < 0 ? [`Too many at-will powers: the limit is ${atWillLimit}`] : []),
    ...(untrained > 0 ? [`Choose ${untrained} more trained ${untrained === 1 ? "skill" : "skills"}`] : []),
    ...chosen
      .filter(({ powers }) => !character.shield && powers.some((power) => power.needsShield))
      .map(({ powers }) => `${powers[0].name} needs a shield`),
  ];
}

/** Check choices that were saved, since the game may have changed. Null if they don't make sense any more. */
export function readChoices(options: HeroOptions, saved: unknown): HeroChoices | null {
  const { scores, racialBonus, weapon, feats, ...others } = (saved ?? {}) as Partial<HeroChoices>;
  // Parties saved before at-will powers could be chosen had the default ones.
  const atWills = others.atWills ?? defaultChoices(options).atWills;
  const validScores = scores && ABILITIES.every(
    (ability) => Number.isInteger(scores[ability]) && scores[ability] >= MIN_SCORE && scores[ability] <= MAX_SCORE,
  );
  const validAtWills = Array.isArray(atWills) && atWills.every((id) => options.atWills.some((option) => option.id === id));
  if (!validScores || !Array.isArray(feats) || !validAtWills) return null;
  if (!racialBonus || !options.character.race.abilityBonus.choose.includes(racialBonus)) return null;
  return {
    scores: mapScores((ability) => scores[ability]), racialBonus,
    // The default one, if theirs is no longer in the game.
    weapon: options.weapons.find(({ name }) => name === weapon)?.name ?? defaultChoices(options).weapon,
    atWills: [...new Set(atWills)],
    // Without any that are no longer in the game.
    feats: [...new Set(feats)].filter((id) => options.feats.some((option) => option.id === id)),
    encounter: options.encounters?.find(({ id }) => id === others.encounter)?.id ?? defaultChoices(options).encounter,
    build: buildOf({ class: options.character.class, build: others.build })?.id,
    talent: talentOf({ class: options.character.class, talent: others.talent })?.id,
    // Whoever gets the default powers needs the bonus that goes with them.
    heroicEffort: (others.atWills ? others.heroicEffort === true : defaultChoices(options).heroicEffort) && options.character.race.heroicEffort !== undefined,
    trainedSkills: readSkills(options.character, others.trainedSkills),
  };
}

/** Saved skills, or the default ones if they are missing or not allowed. */
function readSkills(character: Character, saved: unknown): Skill[] {
  if (!Array.isArray(saved)) return character.trainedSkills;
  const chosen: Skill[] = [];
  for (const skill of saved) {
    if (!SKILLS.includes(skill) || !canTrain(character, chosen, skill)) return character.trainedSkills;
    chosen.push(skill);
  }
  return chosen;
}
