import { expect, it } from "vitest";
import { describePower } from "../src/ui/describe";
import { splitKeywords } from "../src/ui/keywords";
import { statBlocks } from "./testParty";

const bold = (text: string) => splitKeywords(text).filter((_, i) => i % 2 === 1);
const power = (block: string, id: string, detail: "known" | "seen") => describePower(statBlocks[block].powers.find((p) => p.id === id)!, detail);

it("picks out the damage, the defense and the effects of a power, without changing the text", () => {
  const text = power("cult-necromancer", "withering-bolt", "known");
  expect(bold(text)).toEqual(["Fortitude", "1d6+3 necrotic damage", "weakened"]);
  expect(splitKeywords(text).join("")).toBe(text);
  expect(bold(power("cult-necromancer", "withering-bolt", "seen"))).toEqual(["necrotic damage", "weakened"]);
  expect(bold(power("cult-brute", "leg-sweep", "known"))).toEqual(["Fortitude", "1d10+5 damage", "knock prone"]);
  expect(bold(power("goblin-slinger", "sling", "known"))).toEqual(["AC", "1d6+3 damage", "push 1"]);
});

it("leaves ordinary words alone", () => {
  expect(bold("You don't know what this is.")).toEqual([]);
});
