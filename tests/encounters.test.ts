// Encounter powers no hero has by default. Cause Fear is in cleric.test.ts.
import { describe, expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocksWith } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices, defaultChoices, problemsWith, readChoices, type HeroChoices } from "../src/rules/character/choices";
import { applyAction } from "../src/rules/combat/engine";
import { legalTargets, stepSquares } from "../src/rules/combat/legal";
import { getCreature } from "../src/rules/creatures";
import type { Action, GameState } from "../src/rules/types";
import { attacks, battle, end, patch, posOf, use, withBow, type Applied } from "./testBattle";
import { testChoices } from "./testParty";

const make = (id: string, changes: Partial<HeroChoices>) =>
  buildHero(applyChoices(heroOptions[id], { ...testChoices[id], ...changes }));
const statBlocks = statBlocksWith({ fighter: make("fighter", { encounter: "hack-and-hew" }), rogue: make("rogue", { encounter: "kings-castle" }) });
const power = (hero: string, id: string) => statBlocks[hero].powers.find((p) => p.id === id)!;
const run = (state: GameState, action: Action) => {
  const result = applyAction(statBlocks, state, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
};
/** Try seeds until the attacks turn out like this. */
function until(state: GameState, action: Action, ...outcomes: string[]): Applied {
  for (let rng = 0; rng < 3000; rng++) {
    const result = run({ ...state, rng }, action);
    if (attacks(result.events).map((e) => e.outcome).join() === outcomes.join()) return result;
  }
  throw new Error("No seed gave the wanted result");
}

it.each([["fighter", "steel-serpent-strike", "hack-and-hew"], ["rogue", "dazing-strike", "kings-castle"]])(
  "the %s picks one encounter power", (id, usual, other) => {
    const options = heroOptions[id];
    const choices = defaultChoices(options);
    expect(choices.encounter).toBe(usual);
    expect(problemsWith(options, { ...choices, encounter: other })).toEqual([]);
    expect(readChoices(options, { ...choices, encounter: other })?.encounter).toBe(other);
    const ids = statBlocks[id].powers.map((p) => p.id);
    expect([ids.includes(usual), ids.includes(other)]).toEqual([false, true]);
  },
);

describe("Hack and Hew", () => {
  let start = battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4], rogue: [8, 6] });
  for (const id of ["g1", "g2"]) start = patch(start, id, { hp: 500 });
  const both: Action = { type: "usePower", creatureId: "fighter", powerId: "hack-and-hew", targetId: "g1", alsoTargetId: "g2" };
  const damage = ({ events }: Applied) => events.flatMap((e) => (e.type === "damaged" ? [e.amount] : []));

  it("makes two separate attacks, even if the first one misses, and marks both targets", () => {
    const { state, events } = until(start, both, "miss", "hit");
    expect(attacks(events).map((e) => e.targetId)).toEqual(["g1", "g2"]);
    expect(["g1", "g2"].map((id) => getCreature(state, id).conditions.map((c) => c.type))).toEqual([["marked"], ["marked"]]);
    const rolls = Array.from({ length: 200 }, (_, rng) => run({ ...start, rng }, both)).map(damage).filter((d) => d.length === 2);
    expect(rolls.some(([a, b]) => a !== b)).toBe(true);
  });

  it("gives temporary HP equal to Constitution once, on a hit, if trained in Endurance", () => {
    const gained = ({ events }: Applied) => events.flatMap((e) => (e.type === "tempHpGained" ? [e.amount] : []));
    expect(gained(until(start, both, "hit", "hit"))).toEqual([2]);
    expect(getCreature(until(start, both, "miss", "hit").state, "fighter").tempHp).toBe(2);
    expect(gained(until(start, both, "miss", "miss"))).toEqual([]);
    expect(gained(until(patch(start, "fighter", { tempHp: 5 }), both, "hit", "hit"))).toEqual([]);
    const untrained = make("fighter", { encounter: "hack-and-hew", trainedSkills: ["athletics", "intimidate", "heal", "nature"] });
    expect(untrained.statBlock.powers.find((p) => p.id === "hack-and-hew")!.invigorating).toBeUndefined();
  });

  it("is used by the AI on two enemies at once", () => {
    const fight = battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4], rogue: [8, 6] });
    // Without the daily, which it likes even more.
    const action = chooseAction(statBlocks, { ...fight, pools: { ...fight.pools, heroes: { ...fight.pools.heroes, dailies: 0 } } });
    expect(action).toMatchObject({ powerId: "hack-and-hew" });
    expect(new Set(action.type === "usePower" ? [action.targetId, action.alsoTargetId] : [])).toEqual(new Set(["g1", "g2"]));
  });
});

describe("King's Castle", () => {
  const start = patch(battle({ rogue: [3, 3], fighter: [2, 3], g1: [4, 3] }), "g1", { hp: 500 });

  it("attacks Reflex with two weapon dice", () => {
    expect(power("rogue", "kings-castle")).toMatchObject({ attack: { vs: "reflex" }, hit: [{ dice: "2d6" }] });
    expect(power("rogue", "kings-castle-crossbow")).toMatchObject({ target: { type: "ranged" }, attack: { vs: "reflex" } });
  });

  it("switches places with the chosen ally, hit or miss", () => {
    const squares = stepSquares(statBlocks, start, power("rogue", "kings-castle"), "g1").map((s) => s.pos);
    expect(squares).toEqual([{ x: 3, y: 3 }, { x: 2, y: 3 }]);
    for (const outcome of ["hit", "miss"]) {
      const { state } = until(start, use("kings-castle", "g1", "rogue", { x: 2, y: 3 }), outcome);
      expect([posOf(state, "rogue"), posOf(state, "fighter")]).toEqual([{ x: 2, y: 3 }, { x: 3, y: 3 }]);
    }
  });

  it("can stay put, and needs an ally close by who can move", () => {
    const { state } = run(start, use("kings-castle", "g1", "rogue", { x: 3, y: 3 }));
    expect(posOf(state, "rogue")).toEqual({ x: 3, y: 3 });
    const squares = (s: GameState) => stepSquares(statBlocks, s, power("rogue", "kings-castle"), "g1");
    expect(squares(patch(start, "fighter", { pos: { x: 0, y: 3 } }))).toEqual([]);
    expect(squares(patch(start, "fighter", { conditions: [{ type: "immobilized", sourceId: "g1", until: null }] }))).toEqual([]);
  });

  it("is used up for both weapons", () => {
    const later = end(end(end(run(start, use("kings-castle", "g1", "rogue")).state)));
    for (const [state, id] of [[later, "kings-castle"], [withBow(later), "kings-castle-crossbow"]] as const) {
      expect(legalTargets(statBlocks, state, power("rogue", id))).toEqual([]);
    }
    expect(legalTargets(statBlocks, withBow(start), power("rogue", "kings-castle-crossbow")).map((c) => c.id)).toEqual(["g1"]);
  });
});
