import type { AtWillOption, FeatOption, HeroOptions } from "../../rules/character/choices";
import type { Character, HeroPower } from "../../rules/character/types";
import * as feats from "../feats";
import { battleaxe, dagger, greatsword, longsword, mace, morningstar, quarterstaff, shortSword, spear } from "../gear";
import { lanceOfFaith, piercingStrike, reapingStrike, riposteStrike, sacredFlame, scorchingBurst, sureStrike, thunderwave } from "./atWills";
import { cleric } from "./cleric";
import { fighter } from "./fighter";
import { rogue } from "./rogue";
import { wizard } from "./wizard";

/** Feats any hero can take. */
const general: FeatOption[] = [
  { id: "toughness", feat: () => feats.toughness },
  { id: "weapon-focus", feat: (weapon) => feats.weaponFocus(weapon.group) },
  { id: "improved-initiative", feat: () => feats.improvedInitiative },
  { id: "defensive-mobility", feat: () => feats.defensiveMobility },
];

/** At-wills the hero has by default. Those in `withBow` also have a version ending in "-crossbow". */
const own = (character: Character, ids: string[], withBow: string[] = []): AtWillOption[] =>
  ids.map((id) => ({
    id,
    powers: [id, ...(withBow.includes(id) ? [`${id}-crossbow`] : [])].map((powerId) => {
      const power = character.powers.find((p) => p.id === powerId);
      if (!power) throw new Error(`${character.name} has no power with id "${powerId}"`);
      return power;
    }),
  }));
const extra = (...powers: HeroPower[]): AtWillOption[] => powers.map((power) => ({ id: power.id, powers: [power] }));

/** What the player can choose for each hero, by hero id. */
export const heroOptions: Record<string, HeroOptions> = {
  fighter: {
    character: fighter,
    weapons: [longsword, battleaxe, greatsword],
    atWills: [...own(fighter, ["cleave", "tide-of-iron", "footwork-lure"]), ...extra(reapingStrike, sureStrike)],
    feats: [
      { id: "shield-push", feat: () => feats.shieldPush },
      { id: "action-surge", feat: () => feats.actionSurge },
      { id: "heavy-blade-expertise", feat: () => feats.heavyBladeExpertise },
      ...general,
    ],
  },
  rogue: {
    character: rogue,
    weapons: [shortSword, dagger],
    atWills: [
      ...own(rogue, ["sly-flourish", "deft-strike"], ["sly-flourish", "deft-strike"]),
      ...extra(piercingStrike, riposteStrike),
    ],
    feats: [
      { id: "backstabber", feat: () => feats.backstabber },
      { id: "nimble-blade", feat: () => feats.nimbleBlade },
      { id: "light-blade-expertise", feat: () => feats.lightBladeExpertise },
      ...general,
    ],
  },
  cleric: {
    character: cleric,
    weapons: [mace, spear, morningstar],
    atWills: [...own(cleric, ["righteous-brand", "priests-shield"]), ...extra(lanceOfFaith, sacredFlame)],
    feats: [{ id: "battle-healer", feat: () => feats.battleHealer }, ...general],
  },
  wizard: {
    character: wizard,
    weapons: [quarterstaff, dagger],
    atWills: [...own(wizard, ["freezing-burst", "arc-lightning"]), ...extra(scorchingBurst, thunderwave)],
    // Weapon Focus wouldn't help, since his spells don't use a weapon.
    feats: [
      { id: "unarmored-agility", feat: () => feats.unarmoredAgility },
      ...general.filter(({ id }) => id !== "weapon-focus"),
    ],
  },
};
