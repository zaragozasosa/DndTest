// The party the rule tests use. It's separate from the game's defaults, so those can change freely.
import { heroOptions } from "../src/data/heroes/options";
import { statBlocksWith } from "../src/data/statBlocks";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, type HeroChoices } from "../src/rules/character/choices";
import type { Hero } from "../src/rules/character/types";

export const testChoices: Record<string, HeroChoices> = {
  fighter: {
    scores: { str: 16, con: 14, dex: 13, int: 10, wis: 14, cha: 8 }, racialBonus: "str", heroicEffort: false,
    trainedSkills: ["athletics", "endurance", "heal", "nature"], weapon: "Longsword",
    atWills: ["cleave", "tide-of-iron", "footwork-lure"], encounter: "steel-serpent-strike", feats: ["shield-push", "action-surge"],
  },
  rogue: {
    scores: { str: 10, con: 13, dex: 16, int: 8, wis: 11, cha: 16 }, racialBonus: "cha", heroicEffort: false,
    trainedSkills: ["acrobatics", "athletics", "dungeoneering", "perception"], weapon: "Short sword",
    atWills: ["sly-flourish", "deft-strike"], encounter: "dazing-strike", feats: ["backstabber"],
  },
  cleric: {
    scores: { str: 16, con: 12, dex: 10, int: 8, wis: 16, cha: 12 }, racialBonus: "str", build: "battle-clerics-lore", heroicEffort: false,
    trainedSkills: ["arcana", "heal", "insight"], weapon: "Greatspear",
    atWills: ["righteous-brand", "priests-shield"], encounter: "healing-strike", feats: ["weapon-proficiency"],
  },
  wizard: {
    scores: { str: 8, con: 13, dex: 14, int: 16, wis: 14, cha: 10 }, racialBonus: "dex", heroicEffort: false,
    trainedSkills: ["dungeoneering", "history", "nature", "perception"], weapon: "Quarterstaff",
    atWills: ["freezing-burst", "arc-lightning"], feats: ["unarmored-agility"],
  },
};

const make = (id: string) => ({ ...applyChoices(heroOptions[id], testChoices[id]), background: undefined });
export const fighter = make("fighter");
export const rogue = make("rogue");
export const cleric = make("cleric");
export const wizard = make("wizard");

export const heroes: Record<string, Hero> = Object.fromEntries(
  [fighter, rogue, cleric, wizard].map((character) => [character.id, buildHero(character)]),
);
export const statBlocks = statBlocksWith(heroes);
