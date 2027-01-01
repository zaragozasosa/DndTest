import { expect, it } from "vitest";
import { statBlocks } from "./testParty";
import { describePower, describeRoll } from "../src/ui/describe";
import type { DamageRoll } from "../src/rules/types";

const power = (id: string) => statBlocks["cult-necromancer"].powers.find((p) => p.id === id)!;

it("explains how damage adds up", () => {
  const roll = (parts: DamageRoll["parts"], more: Partial<DamageRoll> = {}): DamageRoll => ({ userId: "rogue", parts, critical: false, halved: 0, ...more });
  const weapon = [{ amount: 3, dice: "1d4" as const }, { amount: 5 }];
  expect(describeRoll(roll(weapon))).toBe("3 (1d4) + 5");
  expect(describeRoll(roll([...weapon, { amount: 9, dice: "2d8", from: "Sneak Attack" }]))).toBe("3 (1d4) + 5 + 9 (2d8 Sneak Attack)");
  expect(describeRoll(roll([{ amount: 12, dice: "1d12" }, { amount: 4 }, { amount: 7, dice: "1d12", from: "high crit" }], { critical: true })))
    .toBe("12 (max 1d12) + 4 + 7 (1d12 high crit)");
  expect(describeRoll(roll(weapon, { halved: 1 }), 5, "fire")).toBe("3 (1d4) + 5, halved, + 5 (weak to fire)");
  expect(describeRoll(roll(weapon), -5, "psychic")).toBe("3 (1d4) + 5 - 5 (resists psychic)");
  expect(describeRoll(roll([{ amount: 2 }]))).toBe("");
});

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
