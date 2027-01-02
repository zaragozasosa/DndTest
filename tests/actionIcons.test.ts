import { expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { buildHero } from "../src/rules/character/buildHero";
import { iconFor } from "../src/ui/actionIcons";
import { heroes } from "./testParty";

const iconsOf = (id: string) => Object.fromEntries(heroes[id].statBlock.powers.map((power) => [power.name, iconFor(power)]));

it("shows what each power does", () => {
  expect(iconsOf("cleric")).toMatchObject({ "Righteous Brand": "melee", "Turn Undead": "area", "Healing Word": "heal", "Second Wind": "heal", Charge: "melee" });
  expect(iconsOf("wizard")).toMatchObject({ "Freezing Burst": "area", "Arc Lightning": "ranged", "Fey Step": "move" });
});

it("only calls a power healing if it heals, or helps without attacking", () => {
  for (const { character } of Object.values(heroOptions)) {
    const healing = buildHero(character).statBlock.powers.filter((power) => iconFor(power) === "heal").map(({ id }) => id);
    expect(healing.every((id) => ["second-wind", "healing-word"].includes(id))).toBe(true);
  }
});
