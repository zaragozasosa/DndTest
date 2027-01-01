// The at-will powers that no hero has by default.
import { expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocksWith } from "../src/data/statBlocks";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, type HeroChoices } from "../src/rules/character/choices";
import { applyAction } from "../src/rules/combat/engine";
import { getCreature } from "../src/rules/creatures";
import type { Action, GameState } from "../src/rules/types";
import { attacks, battle, firstHits, firstMisses, patch, use, type Applied } from "./testBattle";
import { testChoices } from "./testParty";

const make = (id: string, changes: Partial<HeroChoices>) =>
  buildHero(applyChoices(heroOptions[id], { ...testChoices[id], ...changes }));
const blocksWith = (fighter: Partial<HeroChoices> = {}) => statBlocksWith({
  fighter: make("fighter", { atWills: ["reaping-strike", "sure-strike", "cleave"], ...fighter }),
  rogue: make("rogue", { atWills: ["riposte-strike", "deft-strike", "sly-flourish"] }),
  cleric: make("cleric", { atWills: ["lance-of-faith", "sacred-flame"] }),
});
const statBlocks = blocksWith();

function until(state: GameState, action: Action, accept: (result: Applied) => boolean, blocks = statBlocks): Applied {
  for (let rng = 0; rng < 2000; rng++) {
    const result = applyAction(blocks, { ...state, rng }, action);
    if (!result.ok) throw new Error(result.reason);
    if (accept(result)) return result;
  }
  throw new Error("No seed gave the wanted result");
}
const damages = ({ events }: Applied) => events.flatMap((e) => (e.type === "damaged" ? [e] : []));
const tough = (state: GameState) => patch(state, "g1", { hp: 500 });

it("Reaping Strike hurts on a miss, more with a two-handed weapon", () => {
  const start = tough(battle({ fighter: [3, 3], g1: [4, 3] }));
  expect(damages(until(start, use("reaping-strike", "g1"), firstMisses))[0].amount).toBe(2);
  const greatsword = blocksWith({ weapon: "Greatsword", feats: [] });
  expect(damages(until(patch(start, "fighter", { wielding: "Greatsword" }), use("reaping-strike", "g1"), firstMisses, greatsword))[0].amount).toBe(4);
});

it("Sure Strike trades damage for accuracy", () => {
  expect(statBlocks.fighter.powers.find((power) => power.id === "sure-strike"))
    .toMatchObject({ attack: { bonus: 10 }, hit: [{ type: "damage", dice: "1d8", bonus: 0 }] });
});

it("Riposte Strike lets the rogue strike first, once, if the target attacks them", () => {
  const start = tough(battle({ rogue: [3, 3], g1: [4, 3], fighter: [4, 4] }));
  const hit = until(start, use("riposte-strike", "g1", "rogue"), firstHits).state;
  const goblinTurn = until(hit, { type: "endTurn", creatureId: "rogue" }, () => true).state;
  const basic = statBlocks["goblin-raider"].powers.find((power) => power.basic)!.id;
  const kinds = (target: string) =>
    attacks(until(goblinTurn, use(basic, target, "g1"), () => true).events).map((e) => [e.creatureId, e.kind]);
  expect(kinds("rogue")).toEqual([["rogue", "riposte"], ["g1", "normal"]]);
  expect(kinds("fighter")).toEqual([["g1", "normal"]]);
});

it("Lance of Faith helps one ally's next attack", () => {
  const start = tough(battle({ cleric: [1, 3], fighter: [5, 3], g1: [4, 3] }));
  const hit = until(start, use("lance-of-faith", "g1", "cleric"), firstHits).state;
  const fighterTurn = until(hit, { type: "endTurn", creatureId: "cleric" }, () => true).state;
  const swing = until(fighterTurn, use("cleave", "g1"), () => true);
  expect(attacks(swing.events)[0].bonuses).toContainEqual({ label: "Lance of Faith", type: "power", value: 2 });
  expect(getCreature(swing.state, "g1").conditions.some((c) => c.type === "exposed")).toBe(false);
});

it("Sacred Flame gives temporary HP, which are lost first", () => {
  const start = tough(battle({ cleric: [1, 3], g1: [4, 3], fighter: [5, 3] }));
  const hit = until(start, use("sacred-flame", "g1", "cleric"), firstHits).state;
  expect(getCreature(hit, "fighter").tempHp).toBe(1);
  const goblinTurn = until(hit, { type: "endTurn", creatureId: "cleric" }, () => true).state;
  const basic = statBlocks["goblin-raider"].powers.find((power) => power.basic)!.id;
  const result = until(goblinTurn, use(basic, "fighter", "g1"), firstHits);
  const [{ amount, absorbed, hp }] = damages(result);
  expect([absorbed, hp, getCreature(result.state, "fighter").tempHp]).toEqual([1, 29 - (amount - 1), 0]);
});
