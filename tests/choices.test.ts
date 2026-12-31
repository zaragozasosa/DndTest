import { expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { buildHero } from "../src/rules/character/buildHero";
import {
  applyChoices, canChange, defaultChoices, pointsLeft, problemsWith, readChoices, type HeroChoices,
} from "../src/rules/character/choices";

const { fighter, rogue } = heroOptions;
const build = (changes: Partial<HeroChoices>) => buildHero(applyChoices(fighter, { ...defaultChoices(fighter), ...changes }));

it("starts every hero as the default character, with all 22 points spent", () => {
  for (const options of Object.values(heroOptions)) {
    const choices = defaultChoices(options);
    expect(applyChoices(options, choices)).toEqual(options.character);
    expect(problemsWith(options, choices)).toEqual([]);
    expect(pointsLeft(choices.scores)).toBe(0);
    expect(readChoices(options, JSON.parse(JSON.stringify(choices)))).toEqual(choices);
  }
});

it("only allows scores that fit the points, with one below 10", () => {
  const { scores } = defaultChoices(fighter);
  expect(canChange(scores, "str", 1)).toBe(false);
  expect(canChange(scores, "int", -1)).toBe(false); // Charisma is already 8
  const lower = { ...scores, con: 13 };
  expect([pointsLeft(lower), canChange(lower, "cha", 1), canChange(lower, "str", 1)]).toEqual([2, true, false]);
});

it("swaps the weapon in every power, and drops the shield for a two-handed one", () => {
  const { statBlock } = build({ weapon: "Greatsword", atWills: ["cleave", "footwork-lure", "sure-strike"], feats: ["action-surge", "weapon-focus"] });
  expect([statBlock.defenses.ac, statBlock.powers.some((power) => power.id === "tide-of-iron")]).toEqual([17, false]);
  expect(statBlock.powers[0]).toMatchObject({ weapon: "Greatsword", attack: { bonus: 8 }, hit: [{ dice: "1d10", bonus: 5 }] });
  expect(statBlock.powers.find((power) => power.id === "brute-strike")!.hit).toMatchObject([{ dice: "3d10" }]);
  const dagger = buildHero(applyChoices(rogue, { ...defaultChoices(rogue), weapon: "Dagger" })).statBlock;
  expect(dagger.powers[0]).toMatchObject({ weapon: "Dagger", attack: { bonus: 8 }, hit: [{ dice: "1d4" }] });
});

it("explains what is wrong, and ignores saved choices that make no sense", () => {
  const choices = defaultChoices(fighter);
  expect(problemsWith(fighter, { ...choices, weapon: "Greatsword" })).toEqual([
    "Shield Push needs a shield", "Tide of Iron needs a shield",
  ]);
  expect(problemsWith(fighter, { ...choices, atWills: ["cleave"] })).toEqual(["Choose 2 more at-will powers"]);
  expect(problemsWith(fighter, { ...choices, atWills: fighter.atWills.map(({ id }) => id) })).toHaveLength(1);
  // Saved before at-wills could be chosen.
  expect(readChoices(fighter, { ...choices, atWills: undefined })).toEqual(choices);
  expect(problemsWith(fighter, { ...choices, feats: ["toughness", "shield-push", "action-surge"] })).toHaveLength(1);
  for (const saved of [undefined, null, {}, { ...choices, weapon: "Spoon" }, { ...choices, scores: { str: 99 } }]) {
    expect(readChoices(fighter, saved)).toBeNull();
  }
});
