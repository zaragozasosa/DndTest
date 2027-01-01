import { stackBonuses, totalBonus } from "../bonuses";
import type { AttackPower, Bonus, Defense, Dice, Effect, Features, Power, Skill, Targeting } from "../types";
import type { Ability, AbilityScores, Character, ClassBuild, ClassTalent, Feature, Hero, HeroEffect, HeroPower, ImplementGroup, Weapon, WeaponGroup } from "./types";

export const ABILITY_NAMES: Record<Ability, string> = {
  str: "Strength", con: "Constitution", dex: "Dexterity", int: "Intelligence", wis: "Wisdom", cha: "Charisma",
};

export const SKILL_NAMES: Record<Skill, string> = {
  acrobatics: "Acrobatics", arcana: "Arcana", athletics: "Athletics", bluff: "Bluff", diplomacy: "Diplomacy",
  dungeoneering: "Dungeoneering", endurance: "Endurance", heal: "Heal", history: "History", insight: "Insight",
  intimidate: "Intimidate", nature: "Nature", perception: "Perception", religion: "Religion", stealth: "Stealth",
  streetwise: "Streetwise", thievery: "Thievery",
};
export const SKILLS = Object.keys(SKILL_NAMES) as Skill[];
const SKILL_ABILITIES: Record<Skill, Ability> = {
  acrobatics: "dex", arcana: "int", athletics: "str", bluff: "cha", diplomacy: "cha", dungeoneering: "wis",
  endurance: "con", heal: "wis", history: "int", insight: "wis", intimidate: "cha", nature: "wis", perception: "wis",
  religion: "int", stealth: "dex", streetwise: "cha", thievery: "dex",
};
/** Armor and shields get in the way of skills that use these. */
const PHYSICAL: Ability[] = ["str", "con", "dex"];
const TRAINED_BONUS = 5;

/** The chosen build, for classes that have them. */
export const buildOf = ({ class: { builds }, build }: Pick<Character, "class" | "build">): ClassBuild | undefined =>
  builds?.options.find(({ id }) => id === build) ?? builds?.options[0];

/** The chosen talent, for classes that have them. */
export const talentOf = ({ class: { talents }, talent }: Pick<Character, "class" | "talent">): ClassTalent | undefined =>
  talents?.options.find(({ id }) => id === talent) ?? talents?.options[0];

/** How far this character can shoot with a weapon. Undefined for melee weapons. */
export const rangeOf = (character: Character, weapon: Weapon): number | undefined =>
  weapon.range === undefined ? undefined : weapon.range + (talentOf(character)?.extraRange?.(weapon) ?? 0);

const holds = ({ powers }: Character, group: WeaponGroup): boolean => powers.some((power) => power.attack?.weapon?.group === group);

/** What the character casts through, if it has something its class can use. */
export const implementOf = (character: Character): ImplementGroup | undefined =>
  character.class.implements?.find((group) => group === "holy symbol" || holds(character, group));

export const abilityModifier = (score: number): number => Math.floor((score - 10) / 2);

/** From the class, and the ones that were chosen. */
export const trainedSkillsOf = (character: Character): Skill[] => [...character.class.skills.trained, ...character.trainedSkills];

/** The melee basic attack, with a run first and +1 to hit. */
function chargeFor({ powers, class: { canCharge } }: Character): HeroPower[] {
  const attack = canCharge && powers.find((power) => power.basic);
  if (!attack) return [];
  const { basic, ...rest } = attack;
  return [{ ...rest, id: "charge", name: "Charge", charge: true, accuracy: (attack.accuracy ?? 0) + 1 }];
}

/** Work out all of a character's numbers. */
export function buildHero(character: Character): Hero {
  const { id, name, level, race, background, class: characterClass, abilities, armor, shield, feats = [] } = character;
  const notAllowed = feats.find((feat) => feat.allows && !feat.allows(character));
  if (notAllowed) throw new Error(`${name} can't take ${notAllowed.name}: needs ${notAllowed.prerequisite}`);
  // Feats grow at level 11 and again at level 21.
  const tier = level >= 21 ? 3 : level >= 11 ? 2 : 1;
  const weaponFeats = (weapon: Weapon | undefined, kind: "attack" | "damage"): Bonus[] =>
    feats.flatMap(({ name: label, bonuses }) =>
      weapon && bonuses?.weapon && [bonuses.weapon.group].flat().includes(weapon.group)
        ? [{ label, type: "feat" as const, value: (bonuses.weapon[kind] ?? 0) * (bonuses.weapon.fixed ? 1 : tier) }]
        : [],
    );
  const implement = implementOf(character);
  const implementFeats = feats.flatMap((feat) => (implement && feat.bonuses?.implement?.group === implement ? [{ ...feat.bonuses.implement, label: feat.name }] : []));
  const extraReach = (weapon: Weapon | undefined): number =>
    feats.reduce((total, { bonuses }) => total + (weapon && bonuses?.reach?.group === weapon.group ? bonuses.reach.squares : 0), 0);
  const lightBladeDamage = tier * feats.reduce((total, feat) => total + (feat.bonuses?.lightBladeDamage ?? 0), 0);
  const modifiers = Object.fromEntries(
    Object.entries(abilities).map(([ability, score]) => [ability, abilityModifier(score)]),
  ) as AbilityScores;

  const halfLevel: Bonus = { label: "half level", value: Math.floor(level / 2) };
  const ability = (key: Ability): Bonus => ({ label: ABILITY_NAMES[key], value: modifiers[key] });
  const best = (a: Ability, b: Ability): Bonus => ability(modifiers[b] > modifiers[a] ? b : a);

  const defense = (vs: Defense, ...parts: Bonus[]): Bonus[] =>
    stackBonuses([
      { label: "base", value: 10 },
      halfLevel,
      ...parts,
      { label: characterClass.name, value: characterClass.defenses[vs] ?? 0 },
      { label: race.name, value: race.defenses[vs] ?? 0 },
    ]);
  const shieldPart: Bonus = { label: shield?.name ?? "shield", type: "shield", value: shield?.bonus ?? 0 };

  const build = buildOf(character);
  const talent = talentOf(character);

  const parts: Hero["parts"] = {
    maxHp: stackBonuses([
      { label: characterClass.name, value: characterClass.baseHp },
      { label: "Constitution score", value: abilities.con },
      { label: "levels", value: characterClass.hpPerLevel * (level - 1) },
      ...feats.map((feat) => ({ label: feat.name, value: (feat.bonuses?.maxHp ?? 0) * tier })),
    ]),
    ac: defense(
      "ac",
      ...(armor.heavy ? [] : [best("dex", "int")]),
      { label: armor.name, type: "armor", value: armor.ac },
      shieldPart,
      { label: build?.feature(modifiers).name ?? "", type: "shield", value: build?.shieldBonus ?? 0 },
      { label: "Staff of Defense", value: holds(character, "staff") ? (characterClass.staffDefense ?? 0) : 0 },
      ...feats.map((feat): Bonus => ({ label: feat.name, type: "feat", value: feat.bonuses?.ac ?? 0 })),
    ),
    fortitude: defense("fortitude", best("str", "con")),
    reflex: defense("reflex", best("dex", "int"), shieldPart),
    will: defense("will", best("wis", "cha")),
    speed: stackBonuses([{ label: race.name, value: race.speed }, { label: armor.name, value: race.ignoresArmorSpeed ? 0 : -armor.speedPenalty }]),
    initiative: stackBonuses([
      ability("dex"),
      halfLevel,
      { label: background?.name ?? "", value: background?.initiative ?? 0 },
      ...feats.map((feat): Bonus => ({ label: feat.name, type: "feat", value: feat.bonuses?.initiative ?? 0 })),
    ]),
  };

  const attackPartsFor = (weapon: Weapon | undefined, key: Ability, power?: HeroPower): Bonus[] =>
    stackBonuses([
      ability(key),
      halfLevel,
      { label: `${weapon?.name} proficiency`, type: "proficiency", value: weapon?.proficiency ?? 0 },
      { label: "Weapon Talent", value: weapon ? (characterClass.weaponTalent?.(weapon) ?? 0) : 0 },
      { label: talent?.name ?? "", value: weapon ? (talent?.attack(weapon) ?? 0) : 0 },
      { label: power?.name ?? "", value: power?.accuracy ?? 0 },
      ...weaponFeats(weapon, "attack"),
      ...(power?.attack?.implement ? implementFeats.map(({ label, attack = 0 }): Bonus => ({ label, type: "feat", value: attack * tier })) : []),
    ]);
  const powers = [...character.powers, ...chargeFor(character)];
  const attackParts = Object.fromEntries(
    powers.flatMap((power) =>
      power.attack ? [[power.id, attackPartsFor(power.attack.weapon, power.attack.ability, power)]] : [],
    ),
  );

  const trained = trainedSkillsOf(character);
  const powerFor = (power: HeroPower): Power => {
    const { id: powerId, name: powerName, attack, riposte } = power;
    const bothHands = attack?.weapon?.versatile && !shield ? 1 : 0;
    const damage = totalBonus(weaponFeats(attack?.weapon, "damage")) + bothHands;
    const plain = buildPower(power, modifiers, totalBonus(attackParts[powerId] ?? []), damage, halfLevel.value, tier);
    const { target } = plain;
    const built: Power = {
      ...plain,
      ...(target.type === "melee" && { target: { ...target, reach: target.reach + extraReach(attack?.weapon) } }),
      ...(target.type === "ranged" && power.range === undefined && attack?.weapon && {
        target: { ...target, range: rangeOf(character, attack.weapon) ?? target.range },
      }),
      ...(attack?.implement && implementFeats.some(({ safe }) => safe) && ["ranged", "area"].includes(target.type) && { safe: true as const }),
      ...(power.invigorating && trained.includes("endurance") && modifiers.con > 0 && { invigorating: modifiers.con }),
    };
    if (!attack || !riposte) return built;
    const strike: HeroPower = {
      id: powerId, name: powerName, action: "standard",
      attack: { weapon: attack.weapon, ability: riposte, vs: "ac" },
      hit: [{ type: "weaponDamage", times: 1, abilities: [riposte] }],
    };
    const bonus = totalBonus(attackPartsFor(attack.weapon, riposte));
    return { ...built, riposte: buildPower(strike, modifiers, bonus, damage, halfLevel.value, tier) as AttackPower };
  };

  const skillPartsFor = (skill: Skill): Bonus[] => {
    const key = SKILL_ABILITIES[skill];
    const hindered = PHYSICAL.includes(key);
    return stackBonuses([
      ability(key),
      halfLevel,
      { label: "trained", value: trained.includes(skill) ? TRAINED_BONUS : 0 },
      { label: race.name, type: "racial", value: race.skills?.[skill] ?? 0 },
      { label: background?.name ?? "", value: background?.skills?.[skill] ?? 0 },
      { label: armor.name, value: hindered ? -armor.checkPenalty : 0 },
      { label: shield?.name ?? "shield", value: hindered ? -(shield?.checkPenalty ?? 0) : 0 },
    ]);
  };
  const skillParts = Object.fromEntries(SKILLS.map((skill) => [skill, skillPartsFor(skill)])) as Hero["skillParts"];

  const features = [...characterClass.features(modifiers), ...(talent ? [{ name: talent.name, text: talent.text }] : []), ...(build ? [build.feature(modifiers)] : [])];
  const traits = traitsOf(character);
  return {
    character,
    modifiers,
    parts,
    attackParts,
    skillParts,
    features,
    traits,
    surgesPerDay: characterClass.surges + modifiers.con,
    statBlock: {
      id,
      name,
      level,
      maxHp: totalBonus(parts.maxHp),
      ...(character.shield && { shield: character.shield.name }),
      defenses: {
        ac: totalBonus(parts.ac), fortitude: totalBonus(parts.fortitude), reflex: totalBonus(parts.reflex), will: totalBonus(parts.will),
      },
      speed: totalBonus(parts.speed),
      initiativeMod: totalBonus(parts.initiative),
      skills: Object.fromEntries(SKILLS.map((skill) => [skill, totalBonus(skillParts[skill])])) as Record<Skill, number>,
      features: Object.assign(
        {}, ...[...features, ...traits, ...feats, ...(background ? [background] : [])].map((feature) => feature.grants),
        ...feats.map((feat) => feat.grantsFrom?.(modifiers)), lightBladeDamage > 0 && { lightBladeDamage },
      ) as Features,
      powers: powers.map(powerFor),
    },
  };
}

const DEFENSES: [Defense, string][] = [["ac", "AC"], ["fortitude", "Fortitude"], ["reflex", "Reflex"], ["will", "Will"]];

/** Everything a race gives, for the character sheet: its plain bonuses, then its features. */
function traitsOf({ race, racialBonus, heroicEffort }: Character): Feature[] {
  const abilities = [...race.abilityBonus.always, racialBonus].map((ability) => `+2 ${ABILITY_NAMES[ability]}`);
  const defenses = DEFENSES.flatMap(([defense, name]) => (race.defenses[defense] ? [`+${race.defenses[defense]} ${name}`] : []));
  const extras = [
    ...(race.bonusFeats ? ["a bonus feat"] : []),
    ...(race.bonusAtWills && !heroicEffort ? ["a bonus at-will power"] : []),
    ...(race.bonusSkill ? ["training in any one skill"] : []),
  ];
  const plain: Feature[] = [
    { name: "Ability scores", text: `${abilities.join(", ")}.` },
    ...(defenses.length > 0 ? [{ name: "Defenses", text: `${defenses.join(", ")}.` }] : []),
    ...(race.skills ? [{ name: "Skills", text: `${Object.entries(race.skills).map(([skill, bonus]) => `+${bonus} ${SKILL_NAMES[skill as Skill]}`).join(", ")}.` }] : []),
    ...(extras.length > 0 ? [{ name: "Extras", text: `You get ${[extras.slice(0, -1).join(", "), ...extras.slice(-1)].filter(Boolean).join(" and ")}.` }] : []),
    ...(race.ignoresArmorSpeed ? [{ name: "Steady pace", text: "Armor doesn't slow you down." }] : []),
  ];
  return [...plain, ...(heroicEffort && race.heroicEffort ? [race.heroicEffort] : []), ...(race.features ?? [])];
}

function buildPower(
  power: HeroPower, modifiers: AbilityScores, attackBonus: number, damageBonus: number, halfLevel: number, tier: number,
): Power {
  const {
    attack, hit, effect, blast, burst, ally, needsShield, needsThrown, missDamage, riposte, accuracy, range: ownRange, area, everyone,
    zone, teleport, invigorating, ...rest
  } = power;
  const build = (list: HeroEffect[]) => list.map((item) => buildEffect(item, modifiers, attack?.weapon, damageBonus, halfLevel, tier));
  const built = { ...rest, hit: build(hit), ...(effect && { effect: build(effect) }) };
  if (teleport !== undefined) return { ...built, target: { type: "teleport", range: teleport } };
  if (!attack) return { ...built, target: ally === undefined ? { type: "self" } : { type: "ally", range: ally } };
  const range = ownRange ?? attack.weapon?.range;
  const onMiss = missDamage ? Math.floor(modifiers[missDamage] / (attack.weapon?.twoHanded ? 1 : 2)) : 0;
  let target: Targeting = range === undefined ? { type: "melee", reach: attack.weapon?.reach ?? 1 } : { type: "ranged", range };
  if (blast !== undefined) target = { type: "blast", size: blast, ...(everyone && { everyone }) };
  if (area) target = { type: "area", ...area, ...(everyone && { everyone }) };
  if (burst) target = { type: "burst", ...burst };
  return {
    ...built,
    target,
    ...(zone && { zone: { ...zone, damage: typeof zone.damage === "number" ? zone.damage : Math.max(0, modifiers[zone.damage]) } }),
    ...(onMiss > 0 && { missDamage: onMiss }),
    ...(attack.weapon && { weapon: attack.weapon.name }),
    ...(attack.weapon?.group === "light blade" && { lightBlade: true }),
    attack: { bonus: attackBonus, vs: attack.vs },
  };
}

function buildEffect(
  effect: HeroEffect, modifiers: AbilityScores, weapon: Weapon | undefined, damageBonus: number, halfLevel: number,
  tier: number,
): Effect {
  switch (effect.type) {
    case "weaponDamage": {
      if (!weapon) throw new Error("Weapon damage needs a power with a weapon attack");
      const [count, sides] = weapon.dice.split("d").map(Number);
      const dice: Dice = `${count * effect.times}d${sides}`;
      return {
        type: "damage", dice, bonus: effect.abilities.reduce((total, key) => total + modifiers[key], damageBonus),
        ...(weapon.brutal && { brutal: weapon.brutal }),
        ...(weapon.highCrit && { critDice: `${count * tier}d${sides}` as Dice }),
      };
    }
    case "abilityDamage":
      return { type: "damage", dice: effect.dice, bonus: modifiers[effect.ability], damageType: effect.damageType };
    case "push":
      return { type: "push", squares: effect.squares + modifiers[effect.plus] };
    case "flee":
      return { type: "flee", plus: modifiers[effect.plus] };
    case "tempHp":
      return { type: "tempHp", amount: Math.max(0, modifiers[effect.ability] + halfLevel) };
    case "damageAnother":
      return { type: "damageAnother", amount: modifiers[effect.ability] };
    default:
      return effect;
  }
}
