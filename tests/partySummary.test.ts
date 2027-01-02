import { expect, it } from "vitest";
import { briefPower } from "../src/ui/partySummary";
import { heroes } from "./testParty";

const brief = (hero: string, powerId: string) => briefPower(heroes[hero].statBlock.powers.find(({ id }) => id === powerId)!);

it("sums up each kind of power in a few words", () => {
  expect(brief("fighter", "cleave")).toMatch(/^\+\d+ vs AC, 1d8\+\d+ damage$/);
  expect(brief("wizard", "arc-lightning")).toMatch(/^\+\d+ vs Reflex, 1d6\+\d+ lightning damage$/);
  expect(brief("cleric", "beacon-of-hope")).toMatch(/^\+\d+ vs Will$/);
  expect(brief("cleric", "healing-word")).toBe("heal an ally, 2 per battle");
  expect(brief("fighter", "second-wind")).toBe("heal yourself");
  expect(brief("wizard", "fey-step")).toBe("teleport 5 squares");
});
