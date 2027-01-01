import { expect, it } from "vitest";
import { statBlocks } from "./testParty";
import { describePower } from "../src/ui/describe";

const power = (id: string) => statBlocks["cult-necromancer"].powers.find((p) => p.id === id)!;

it("never tells a monster's attack bonus, and its damage only if it was identified", () => {
  expect(describePower(power("withering-bolt"), "known")).toBe("At-will, ranged 10, vs Fortitude, 1d6+3 necrotic damage, weakened.");
  expect(describePower(power("withering-bolt"), "seen")).toBe("At-will, ranged 10, necrotic damage, weakened.");
  expect(describePower(power("grave-ground"), "known")).toContain("(3 necrotic damage and slowed for enemies");
  // Only the size of the area, its range, and what it does.
  expect(describePower(power("grave-ground"), "seen").match(/\d+/g)).toEqual(["3", "3", "10"]);
});

it("hides those numbers for every monster power", () => {
  for (const block of Object.values(statBlocks)) {
    if (block.skills) continue;
    for (const p of block.powers) {
      expect(describePower(p, "known")).not.toMatch(/\+\d+ vs/);
      expect(describePower(p, "seen")).not.toMatch(/ vs |\dd\d|\d damage/);
    }
  }
});
