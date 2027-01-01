import type { PowerOption, FeatOption, HeroOptions } from "../../rules/character/choices";
import type { Character, HeroPower } from "../../rules/character/types";
import * as feats from "../feats";
import { battleaxe, dagger, executionAxe, greatspear, greatsword, longsword, quarterstaff, shortSword, warhammer } from "../gear";
import { footworkLure, lanceOfFaith, piercingStrike, reapingStrike, riposteStrike, sacredFlame, scorchingBurst, sureStrike, thunderwave } from "./atWills";
import { cleric } from "./cleric";
import { causeFear, hackAndHew, kingsCastle, kingsCastleCrossbow } from "./encounters";
import { fighter } from "./fighter";
import { rogue } from "./rogue";
import { wizard } from "./wizard";

/** Feats any hero can take. */
const general: FeatOption[] = [
  { id: "toughness", feat: () => feats.toughness },
  { id: "weapon-focus", feat: (weapon) => feats.weaponFocus(weapon.group) },
  { id: "improved-initiative", feat: () => feats.improvedInitiative },
];

const fighterDefaults = ["toughness", "weapon-focus"];

/** Powers the hero has by default. Those in `withBow` also have a version ending in "-crossbow". */
const own = (character: Character, ids: string[], withBow: string[] = []): PowerOption[] =>
  ids.map((id) => ({
    id,
    powers: [id, ...(withBow.includes(id) ? [`${id}-crossbow`] : [])].map((powerId) => {
      const power = character.powers.find((p) => p.id === powerId);
      if (!power) throw new Error(`${character.name} has no power with id "${powerId}"`);
      return power;
    }),
  }));
const extra = (...powers: HeroPower[]): PowerOption[] => powers.map((power) => ({ id: power.id, powers: [power] }));

/** What the player can choose for each hero, by hero id. The default choices come first in every list. */
export const heroOptions: Record<string, HeroOptions> = {
  fighter: {
    character: fighter,
    weapons: [longsword, battleaxe, greatsword],
    atWills: [...own(fighter, ["cleave", "tide-of-iron"]), ...extra(footworkLure, reapingStrike, sureStrike)],
    encounters: [...own(fighter, ["steel-serpent-strike"]), ...extra(hackAndHew)],
    feats: [
      ...general.filter(({ id }) => fighterDefaults.includes(id)),
      { id: "shield-push", feat: () => feats.shieldPush },
      { id: "action-surge", feat: () => feats.actionSurge },
      { id: "heavy-blade-expertise", feat: () => feats.heavyBladeExpertise },
      ...general.filter(({ id }) => !fighterDefaults.includes(id)),
    ],
  },
  rogue: {
    character: rogue,
    weapons: [dagger, shortSword],
    atWills: [
      ...own(rogue, ["sly-flourish", "deft-strike"], ["sly-flourish", "deft-strike"]),
      ...extra(piercingStrike, riposteStrike),
    ],
    encounters: [...own(rogue, ["dazing-strike"]), { id: kingsCastle.id, powers: [kingsCastle, kingsCastleCrossbow] }],
    feats: [
      { id: "backstabber", feat: () => feats.backstabber },
      { id: "nimble-blade", feat: () => feats.nimbleBlade },
      { id: "nimble-dodge", feat: () => feats.nimbleDodge },
      { id: "light-blade-expertise", feat: () => feats.lightBladeExpertise },
      ...general,
    ],
  },
  cleric: {
    character: cleric,
    // All for both hands. The warhammer is versatile, so it deals 1 more damage that way.
    weapons: [warhammer, greatspear, executionAxe],
    atWills: [...own(cleric, ["righteous-brand", "priests-shield"]), ...extra(lanceOfFaith, sacredFlame)],
    encounters: [...own(cleric, ["healing-strike"]), ...extra(causeFear)],
    feats: [
      { id: "battle-healer", feat: () => feats.battleHealer },
      { id: "versatile-expertise", feat: (weapon) => feats.versatileExpertise(weapon.group, "holy symbol") },
      { id: "dwarven-weapon-training", feat: () => feats.dwarvenWeaponTraining },
      { id: "weapon-proficiency", feat: () => feats.greatspearProficiency },
      ...general,
    ],
  },
  wizard: {
    character: wizard,
    weapons: [quarterstaff, dagger],
    atWills: [...own(wizard, ["freezing-burst", "arc-lightning"]), ...extra(scorchingBurst, thunderwave)],
    // Weapon Focus wouldn't help, since his spells don't use a weapon.
    feats: [
      { id: "unarmored-agility", feat: () => feats.unarmoredAgility },
      { id: "staff-expertise", feat: () => feats.staffExpertise },
      ...general.filter(({ id }) => id !== "weapon-focus"),
    ],
  },
};
