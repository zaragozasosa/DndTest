import { expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { buildHero } from "../src/rules/character/buildHero";
import {
  applyChoices, canChange, defaultChoices, pointsLeft, problemsWith, readChoices, type HeroChoices,
} from "../src/rules/character/choices";

const { fighter, rogue } = heroOptions;
const build = (changes: Partial<HeroChoices>) => buildHero(applyChoices(fighter, { ...defaultChoices(fighter), ...changes }));

it("starts every hero as the default character, which follows the rules", () => {
  for (const options of Object.values(heroOptions)) {
    const choices = defaultChoices(options);
    expect(buildHero(applyChoices(options, choices)).statBlock).toEqual(buildHero(options.character).statBlock);
    expect(problemsWith(options, choices)).toEqual([]);
    expect(readChoices(options, JSON.parse(JSON.stringify(choices)))).toEqual(choices);
  }
});

it("lists the default choices first", () => {
  for (const options of Object.values(heroOptions)) {
    const { weapon, atWills, encounter, feats, build } = defaultChoices(options);
    const first = (list: { id: string }[], count: number) => list.slice(0, count).map(({ id }) => id);
    expect(first(options.atWills, atWills.length)).toEqual(atWills);
    expect(first(options.feats, feats.length)).toEqual(feats);
    expect(options.weapons[0].name).toBe(weapon);
    expect(options.encounters?.[0].id).toBe(encounter);
    expect(options.character.class.builds?.options[0].id).toBe(build);
  }
});

it("has the default party we chose", () => {
  const chosen = Object.fromEntries(Object.entries(heroOptions).map(([id, options]) => {
    const { scores, weapon, feats, build } = defaultChoices(options);
    return [id, [Object.values(scores).join(" "), weapon, build, ...feats]];
  }));
  expect(chosen).toEqual({
    fighter: ["16 14 13 10 14 8", "Longsword", undefined, "toughness", "weapon-focus"],
    rogue: ["10 14 16 8 13 14", "Dagger", "artful-dodger", "backstabber"],
    cleric: ["16 10 10 12 16 10", "Warhammer", "healers-lore", "battle-healer"],
    wizard: ["8 12 12 16 16 10", "Quarterstaff", undefined, "unarmored-agility"],
  });
});

it("lets the rogue choose between a talent for daggers and one for crossbows", () => {
  const make = (talent?: string) => buildHero(applyChoices(rogue, { ...defaultChoices(rogue), weapon: "Dagger", talent }));
  const power = (talent: string | undefined, id: string) => make(talent).statBlock.powers.find((p) => p.id === id)!;
  const [dagger, crossbow] = [power("weapon-talent", "dagger"), power("weapon-talent", "crossbow")];
  const bonus = (p: typeof dagger) => p.attack!.bonus;
  expect(bonus(power("sharpshooter-talent", "dagger"))).toBe(bonus(dagger) - 1);
  expect(bonus(power("sharpshooter-talent", "crossbow"))).toBe(bonus(crossbow) + 1);
  expect([crossbow.target, power("sharpshooter-talent", "crossbow").target]).toEqual([
    { type: "ranged", range: 10 }, { type: "ranged", range: 15 },
  ]);
  expect(make("sharpshooter-talent").features.map(({ name }) => name)).toContain("Sharpshooter Talent");
  // Parties saved before there was a choice keep what they had.
  const { talent, ...old } = defaultChoices(rogue);
  expect(readChoices(rogue, old)!.talent).toBe(talent);
  expect(make()).toEqual(make("weapon-talent"));
});

it("gives the fighter Heroic Effort by default, and two at-wills", () => {
  const { heroicEffort, atWills } = defaultChoices(fighter);
  expect([heroicEffort, atWills]).toEqual([true, ["cleave", "tide-of-iron"]]);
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
  const choices = { ...defaultChoices(fighter), feats: ["shield-push", "action-surge"] };
  expect(problemsWith(fighter, { ...choices, weapon: "Greatsword" })).toEqual([
    "Shield Push needs a shield", "Tide of Iron needs a shield",
  ]);
  expect(problemsWith(fighter, { ...choices, atWills: ["cleave"] })).toEqual(["Choose 1 more at-will power"]);
  expect(problemsWith(fighter, { ...choices, atWills: ["cleave"], heroicEffort: false })).toEqual(["Choose 2 more at-will powers"]);
  expect(problemsWith(fighter, { ...choices, atWills: fighter.atWills.map(({ id }) => id) })).toHaveLength(1);
  // Saved before at-wills could be chosen.
  expect(readChoices(fighter, { ...choices, atWills: undefined })).toEqual(choices);
  // Saved with a weapon or a feat that has been removed since.
  expect(readChoices(fighter, { ...choices, weapon: "Spoon" })).toEqual(choices);
  expect(readChoices(fighter, { ...choices, feats: ["toughness", "defensive-mobility"] })).toEqual({ ...choices, feats: ["toughness"] });
  expect(problemsWith(fighter, { ...choices, feats: ["toughness", "shield-push", "action-surge"] })).toHaveLength(1);
  for (const saved of [undefined, null, {}, { ...choices, scores: { str: 99 } }]) {
    expect(readChoices(fighter, saved)).toBeNull();
  }
});

it("starts every hero with legal choices and no points left to spend", () => {
  for (const options of Object.values(heroOptions)) {
    const choices = defaultChoices(options);
    expect([options.character.id, pointsLeft(choices.scores), problemsWith(options, choices)]).toEqual([options.character.id, 0, []]);
  }
});
