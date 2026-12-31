import { describe, expect, it } from "vitest";
import { heavyBladeExpertise, weaponFocus } from "../src/data/feats";
import { fighter } from "../src/data/heroes/fighter";
import { stackBonuses, totalBonus } from "../src/rules/bonuses";
import { buildHero } from "../src/rules/character/buildHero";
import type { Feat } from "../src/rules/character/types";
import type { Bonus } from "../src/rules/types";

const bonus = (label: string, value: number, type?: Bonus["type"]): Bonus => ({ label, value, ...(type && { type }) });
const counted = (...bonuses: Bonus[]) => stackBonuses(bonuses).map(({ label }) => label);

describe("stackBonuses", () => {
  it("counts only the highest bonus of each type", () => {
    expect(counted(bonus("a", 1, "feat"), bonus("b", 2, "feat"), bonus("c", 1, "power"))).toEqual(["b", "c"]);
    expect(counted(bonus("a", 2, "feat"), bonus("b", 2, "feat"))).toEqual(["a"]);
  });

  it("adds up untyped bonuses, unless they come from the same source", () => {
    expect(totalBonus([bonus("a", 1), bonus("b", 2), bonus("c", 1, "feat")])).toBe(4);
    expect(totalBonus([bonus("a", 1), bonus("a", 2)])).toBe(2);
  });

  it("adds up every penalty, and drops zeros", () => {
    expect(totalBonus([bonus("the mark", -2), bonus("being blinded", -5), bonus("a", 3, "power")])).toBe(-4);
    expect(counted(bonus("a", 0), bonus("b", 0, "feat"))).toEqual([]);
  });
});

it("doesn't stack two feat bonuses on a hero", () => {
  const better: Feat = {
    name: "Better Focus", text: "", bonuses: { weapon: { group: "heavy blade", attack: 1, damage: 2 } },
  };
  const { statBlock, attackParts } = buildHero({ ...fighter, feats: [weaponFocus("heavy blade"), heavyBladeExpertise, better] });
  const longsword = statBlock.powers.find((power) => power.id === "longsword")!;
  expect(longsword.attack!.bonus).toBe(9); // 8, and +1 only once
  expect(longsword.hit[0]).toMatchObject({ bonus: 6 }); // 4 from Strength, and 2 instead of 1 + 2
  expect(attackParts.longsword.filter((part) => part.type === "feat").map((part) => part.label)).toEqual(["Heavy Blade Expertise"]);
});
