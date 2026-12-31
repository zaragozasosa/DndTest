import { describe, expect, it } from "vitest";
import { heroes } from "../src/data/heroes";
import { heroOptions } from "../src/data/heroes/options";
import { applyChoices, canTrain, defaultChoices, problemsWith, readChoices, skillSlots } from "../src/rules/character/choices";
import { buildHero } from "../src/rules/character/buildHero";

const { fighter, rogue, wizard } = heroOptions;

describe("skills", () => {
  it("adds up ability, training, race, armor and shield", () => {
    // The heavy shield's -2 only counts for physical skills.
    expect(heroes.fighter.statBlock.skills).toMatchObject({ athletics: 7, stealth: -1, heal: 7, bluff: -1 });
    expect(heroes.rogue.statBlock.skills).toMatchObject({ acrobatics: 11, stealth: 9, thievery: 11, bluff: 4 });
    expect(heroes.cleric.statBlock.skills).toMatchObject({ endurance: 3, dungeoneering: 5, heal: 8 });
    expect(heroes.wizard.statBlock.skills).toMatchObject({ history: 11, perception: 7 });
    const twoHanded = buildHero(applyChoices(fighter, { ...defaultChoices(fighter), weapon: "Greatsword", feats: [] }));
    expect(twoHanded.statBlock.skills?.athletics).toBe(9);
  });

  it("limits training to the class's picks, plus the race's", () => {
    expect([fighter, rogue, wizard].map(({ character }) => skillSlots(character))).toEqual([4, 4, 4]);
    expect(canTrain(fighter.character, [], "streetwise")).toBe(true);
    expect(canTrain(rogue.character, [], "arcana")).toBe(false);
    expect(canTrain(rogue.character, [], "stealth")).toBe(false); // every rogue has it already
    expect(canTrain(rogue.character, rogue.character.trainedSkills, "bluff")).toBe(false);
    // Humans and eladrin can have one skill from outside the class's list.
    expect(canTrain(fighter.character, ["athletics"], "dungeoneering")).toBe(true);
    expect(canTrain(wizard.character, ["nature"], "stealth")).toBe(true);
    expect(canTrain(wizard.character, ["perception"], "stealth")).toBe(false);
  });

  it("asks for every pick, and ignores saved skills that aren't allowed", () => {
    const choices = defaultChoices(rogue);
    expect(problemsWith(rogue, { ...choices, trainedSkills: ["bluff", "insight"] })).toEqual(["Choose 2 more trained skills"]);
    expect(readChoices(rogue, { ...choices, trainedSkills: ["bluff"] })?.trainedSkills).toEqual(["bluff"]);
    for (const trainedSkills of [undefined, ["arcana"], ["nonsense"]]) {
      expect(readChoices(rogue, { ...choices, trainedSkills })).toEqual(choices);
    }
  });
});
