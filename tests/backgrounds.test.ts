import { expect, it } from "vitest";
import { heroes } from "../src/data/heroes";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocksWith } from "../src/data/statBlocks";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, defaultChoices } from "../src/rules/character/choices";
import { startBattle } from "../src/rules/combat/turns";
import { parseMap } from "../src/rules/grid";

const without = (id: string) => buildHero({ ...heroes[id].character, background: undefined }).statBlock;
const gained = (id: string) => {
  const [before, after] = [without(id).skills!, heroes[id].statBlock.skills!];
  return Object.fromEntries(Object.entries(after).map(([skill, value]) => [skill, value - before[skill as keyof typeof before]]).filter(([, bonus]) => bonus !== 0));
};

it("gives each hero a background that helps with their skills", () => {
  expect(Object.values(heroes).map(({ character }) => character.background?.name)).toEqual(["Dalelands", "Luskan", "Cult Survivor", "Great Dale"]);
  expect(gained("fighter")).toEqual({});
  expect(heroes.fighter.statBlock.initiativeMod).toBe(without("fighter").initiativeMod + 1);
  expect(gained("rogue")).toEqual({ stealth: 1, thievery: 1 });
  expect(gained("cleric")).toEqual({ religion: 2 });
  expect(gained("wizard")).toEqual({ arcana: 1, nature: 1 });
});

it("keeps the background whatever the player chooses", () => {
  for (const option of Object.values(heroOptions)) {
    expect(applyChoices(option, defaultChoices(option)).background).toBe(option.character.background);
  }
});

it("rerolls the fighter's Nature checks that tell nothing, and only those", () => {
  const blocks = statBlocksWith(heroes);
  const nature = heroes.fighter.statBlock.skills!.nature;
  const rollsAgainst = (statBlockId: string) => Array.from({ length: 200 }, (_, seed) => startBattle(blocks, parseMap(["...."]), [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 0, y: 0 } },
    { id: "enemy", name: "Enemy", statBlockId, team: "monsters", pos: { x: 3, y: 0 } },
  ], seed).events.flatMap((e) => (e.type === "knowledgeChecked" ? e.rolls : []))).flat();
  const goblins = rollsAgainst("goblin-raider");
  const again = goblins.filter(({ rerolled }) => rerolled !== undefined);
  expect(again.length).toBeGreaterThan(20);
  expect(again.every(({ rerolled }) => rerolled! < 15)).toBe(true);
  // Whoever still has less than 15 already used the reroll, and it counts even if it's worse.
  expect(goblins.filter(({ total }) => total < 15).every(({ rerolled }) => rerolled !== undefined)).toBe(true);
  expect(again.some(({ total, rerolled }) => total < rerolled!)).toBe(true);
  expect(Math.min(...goblins.map(({ total }) => total))).toBeGreaterThan(nature);
  expect(rollsAgainst("cult-brute").some(({ rerolled }) => rerolled !== undefined)).toBe(false);
});
