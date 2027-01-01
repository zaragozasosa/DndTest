import { expect, it } from "vitest";
import { heroes, statBlocks } from "./testParty";
import { shortPower } from "../src/ui/attackText";
import { describePower, powerParts } from "../src/ui/describe";
import { powerCard } from "../src/ui/powerCard";

const card = (hero: string, id: string, now?: string) => {
  const { statBlock, attackParts } = heroes[hero];
  return powerCard(statBlock.powers.find((p) => p.id === id)!, attackParts[id], now);
};

it("tells everything about a power", () => {
  const { summary, rows, conditions, usage } = card("rogue", "blinding-barrage", "Slinger: +2 to hit.");
  const text = Object.fromEntries(rows);
  expect([summary, usage]).toEqual(["Daily. Standard action.", "daily"]);
  expect(rows.map(([name]) => name)).toEqual(["Weapon", "Target", "Attack", "Your bonus", "Hit", "Critical", "Miss", "Right now"]);
  expect(text.Target).toBe("Every enemy in a 3×3 area next to you.");
  expect(text.Critical).toMatch(/^\d+ damage\.$/);
  expect(text.Miss).toBe("Half damage on a miss.");
  expect(conditions).toEqual([expect.objectContaining({ name: "blinded", text: expect.stringContaining("-5 to melee") })]);
});

it("leaves nothing out for any hero", () => {
  for (const { statBlock, attackParts } of Object.values(heroes)) {
    for (const power of statBlock.powers) {
      const shown = [powerCard(power, attackParts[power.id])].map(({ summary, rows }) => [summary, ...rows.flat()].join(" ").toLowerCase())[0];
      for (const [section, text] of powerParts(power)) if (section !== "Weapon") expect(shown).toContain(text.toLowerCase());
      expect(describePower(power)).toBe(`${powerParts(power).map(([, text]) => text).join(", ")}.`);
    }
  }
});

it("sums up a power in one line for phones", () => {
  const text = (hero: string, id: string) => shortPower(heroes[hero].statBlock.powers.find((p) => p.id === id)!);
  expect(text("fighter", "tide-of-iron")).toMatch(/^Tide of Iron: \+\d+ vs AC, 1d8\+\d+ damage, push 1/);
  expect(text("fighter", "second-wind")).toMatch(/^Second Wind: recover/);
});

it("has a card for every stat block's powers without crashing", () => {
  for (const block of Object.values(statBlocks)) for (const power of block.powers) expect(powerCard(power).name).toBe(power.name);
});
