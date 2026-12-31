import { describe, expect, it } from "vitest";
import { statBlocks } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { activeCreature, defenseOf, getCreature, hasCondition, isReady, markerOf } from "../src/rules/creatures";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, legalShifts } from "../src/rules/combat/legal";
import { act, attacks, battle, end, firstHits, firstMisses, go, patch, posOf, until, use } from "./testBattle";
import type { GameState } from "../src/rules/types";
/** The fighter at (3,3) has marked g1 at (4,3), the rogue is also next to g1, and it is g1's turn. */
function markedGoblinsTurn(): GameState {
  const start = battle({ fighter: [3, 3], g1: [4, 3], rogue: [5, 3], g2: [8, 6] });
  return end(until(start, use("longsword", "g1"), firstMisses).state);
}

describe("Combat Challenge", () => {
  it("marks on a hit or a miss, until the end of the fighter's next turn", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3] });
    expect(hasCondition(getCreature(until(start, use("longsword", "g1"), firstHits).state, "g1"), "marked")).toBe(true);
    let { state } = until(start, use("longsword", "g1"), firstMisses);
    const marked = () => hasCondition(getCreature(state, "g1"), "marked");
    expect(marked()).toBe(true);
    state = end(state); // the fighter's turn ends
    expect(marked()).toBe(true);
    state = end(state); // the goblin's turn ends, and the fighter's next turn begins
    expect(marked()).toBe(true);
    state = end(state); // the fighter's next turn ends
    expect(marked()).toBe(false);
  });

  it("gives a marked enemy -2 against anyone but the fighter", () => {
    const state = patch(markedGoblinsTurn(), "fighter", { immediateUsed: true });
    const [onRogue] = attacks(act(state, use("notched-blade", "rogue", "g1")).events);
    expect([onRogue.total - onRogue.roll, onRogue.bonuses]).toEqual([4, [{ label: "the mark", value: -2 }]]);
    const [onFighter] = attacks(act(state, use("notched-blade", "fighter", "g1")).events);
    expect([onFighter.total - onFighter.roll, onFighter.bonuses]).toEqual([6, []]);
  });

  it("strikes first when a marked enemy attacks someone else, once per round", () => {
    const { state, events } = act(markedGoblinsTurn(), use("notched-blade", "rogue", "g1"));
    expect(attacks(events).map((e) => [e.creatureId, e.targetId, e.kind])).toEqual([
      ["fighter", "g1", "challenge"],
      ["g1", "rogue", "normal"],
    ]);
    expect(getCreature(state, "fighter").immediateUsed).toBe(true);
    expect(attacks(act(markedGoblinsTurn(), use("notched-blade", "fighter", "g1")).events)).toHaveLength(1);
  });

  it("cancels the attack if the marked enemy is killed first", () => {
    const weak = patch(markedGoblinsTurn(), "g1", { hp: 1 });
    const { state, events } = until(weak, use("notched-blade", "rogue", "g1"), firstHits);
    expect(attacks(events)).toHaveLength(1);
    expect(getCreature(state, "rogue").hp).toBe(25);
    expect(activeCreature(state).id).toBe("rogue"); // the goblin's turn is over
  });

  it("strikes when a marked enemy shifts, but a miss doesn't stop it", () => {
    const { state, events } = until(markedGoblinsTurn(), go("g1", 4, 2, "shift"), firstMisses);
    expect(attacks(events).map((e) => e.kind)).toEqual(["challenge"]);
    expect(posOf(state, "g1")).toEqual({ x: 4, y: 2 });
  });

  it("can also interrupt an opportunity attack against an ally", () => {
    // It is the rogue's turn, and it walks away from the marked goblin.
    const { events } = until(end(markedGoblinsTurn()), go("rogue", 8, 2), firstMisses);
    expect(attacks(events).map((e) => [e.creatureId, e.kind])).toEqual([["fighter", "challenge"], ["g1", "opportunity"]]);
  });
});

describe("Combat Superiority", () => {
  const leaving = () => end(battle({ fighter: [3, 3], g1: [4, 3], rogue: [0, 6] }));

  it("stops a moving enemy on a hit, at +2", () => {
    const { state, events } = until(leaving(), go("g1", 8, 3), firstHits);
    const [attack] = attacks(events);
    expect([attack.kind, attack.total - attack.roll]).toEqual(["opportunity", 10]);
    expect(events.at(-1)).toEqual({ type: "stopped", creatureId: "g1" });
    expect(posOf(state, "g1")).toEqual({ x: 4, y: 3 });
    expect(activeCreature(state).actions).toMatchObject({ move: false, standard: true });
  });

  it("lets it go on a miss", () => {
    expect(posOf(until(leaving(), go("g1", 8, 3), firstMisses).state, "g1")).toEqual({ x: 8, y: 3 });
  });
});

describe("fighter powers", () => {
  it("Cleave also hurts the weakest other enemy next to the fighter", () => {
    const start = patch(battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4], s: [2, 2] }), "s", { hp: 10 });
    const { state } = until(start, use("cleave", "g1"), firstHits);
    expect([getCreature(state, "s").hp, getCreature(state, "g2").hp]).toEqual([6, 27]);
    expect(markerOf(state, getCreature(state, "s"))).toBeUndefined();
    expect(until(start, use("cleave", "g1"), firstMisses).events.some((e) => e.type === "damaged")).toBe(false);
  });

  it("Cleave still reaches the second enemy when it kills the first", () => {
    const start = patch(battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4] }), "g1", { hp: 1 });
    const { state } = until(start, use("cleave", "g1"), firstHits);
    expect([getCreature(state, "g1").hp, getCreature(state, "g2").hp]).toEqual([0, 23]);
  });

  it("Tide of Iron pushes straight back and follows, without provoking", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4] });
    const { state, events } = until(start, use("tide-of-iron", "g1"), firstHits);
    expect([posOf(state, "g1"), posOf(state, "fighter")]).toEqual([{ x: 5, y: 3 }, { x: 4, y: 3 }]);
    expect(attacks(events)).toHaveLength(1);
  });

  it("Tide of Iron goes around an obstacle, and nobody moves with nowhere to go", () => {
    const angled = until(battle({ fighter: [3, 3], g1: [4, 3], g2: [5, 3] }), use("tide-of-iron", "g1"), firstHits).state;
    expect(posOf(angled, "g1").x).toBe(5);
    expect(posOf(angled, "g1").y).not.toBe(3);

    const stuck = until(battle({ fighter: [0, 0], g1: [1, 0] }, ["..#"]), use("tide-of-iron", "g1"), firstHits).state;
    expect([posOf(stuck, "g1").x, posOf(stuck, "fighter").x]).toEqual([1, 0]);
  });

  it("Footwork Lure swaps places: you step where you chose, and the target takes your square", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4] });
    const lure = use("footwork-lure", "g1", "fighter", { x: 2, y: 2 });
    const { state, events } = until(start, lure, firstHits);
    expect([posOf(state, "fighter"), posOf(state, "g1")]).toEqual([{ x: 2, y: 2 }, { x: 3, y: 3 }]);
    expect(attacks(events)).toHaveLength(1); // nobody provokes

    const missed = until(start, lure, firstMisses).state;
    expect([posOf(missed, "fighter"), posOf(missed, "g1")]).toEqual([{ x: 3, y: 3 }, { x: 4, y: 3 }]);
  });

  it("Footwork Lure steps back by default, and stays put if it can't or if the target drops", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3] });
    // Both corners behind the fighter are further from the target than the square straight back.
    expect(posOf(until(start, use("footwork-lure", "g1"), firstHits).state, "fighter").x).toBe(2);

    const cornered = battle({ fighter: [0, 0], g1: [1, 0] }, ["..#"]);
    expect(posOf(until(cornered, use("footwork-lure", "g1"), firstHits).state, "g1")).toEqual({ x: 1, y: 0 });

    const weak = patch(battle({ fighter: [3, 3], g1: [4, 3], g2: [8, 6] }), "g1", { hp: 1 });
    expect(posOf(until(weak, use("footwork-lure", "g1"), firstHits).state, "fighter")).toEqual({ x: 3, y: 3 });
  });

  it("Footwork Lure rejects squares you couldn't shift to", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3], g2: [3, 4] }, [".....", ".....", "..~..", ".....", "....."]);
    for (const to of [{ x: 1, y: 3 }, { x: 3, y: 4 }, { x: 4, y: 3 }, { x: 2, y: 2 }]) {
      expect(applyAction(statBlocks, start, use("footwork-lure", "g1", "fighter", to)).ok).toBe(false);
    }
  });

  it("Steel Serpent Strike slows, stops shifting, and works once", () => {
    const start = battle({ fighter: [3, 3], g1: [4, 3] });
    let { state } = until(start, use("steel-serpent-strike", "g1"), firstHits);
    const spent = getCreature(state, "fighter");
    expect(spent.usedPowers).toEqual(["steel-serpent-strike"]);
    state = end(state);
    expect(Math.max(...legalMoves(statBlocks, state).map((m) => m.cost))).toBe(2);
    expect(legalShifts(state)).toEqual([]);
    state = end(state);
    expect(applyAction(statBlocks, state, use("steel-serpent-strike", "g1")).ok).toBe(false);
    const fighter = statBlocks.fighter.powers;
    // Everything else, except the handaxe, which isn't in hand.
    expect(fighter.filter((p) => isReady(state, getCreature(state, "fighter"), p)).length).toBe(fighter.length - 2);
  });
});

describe("Second Wind", () => {
  it("heals a quarter, up to the maximum, with +2 defenses until the next turn", () => {
    const hurt = patch(battle({ fighter: [3, 3], g1: [4, 3] }), "fighter", { hp: 10 });
    let { state } = act(hurt, use("second-wind", "fighter"));
    const ac = () => defenseOf(statBlocks, getCreature(state, "fighter"), "ac");
    expect(getCreature(state, "fighter").hp).toBe(17);
    expect(ac()).toBe(21);
    state = end(state);
    expect(ac()).toBe(21);
    state = end(state);
    expect(ac()).toBe(19);
    expect(applyAction(statBlocks, state, use("second-wind", "fighter")).ok).toBe(false);

    const scratched = patch(hurt, "fighter", { hp: 30 });
    expect(getCreature(act(scratched, use("second-wind", "fighter")).state, "fighter").hp).toBe(29);
  });
});

describe("goblins facing a mark", () => {
  it("attack the fighter who marked them rather than the easier rogue", () => {
    expect(chooseAction(statBlocks, markedGoblinsTurn())).toMatchObject({ type: "usePower", targetId: "fighter" });
    const unmarked = patch(markedGoblinsTurn(), "g1", { conditions: [] });
    expect(chooseAction(statBlocks, unmarked)).toMatchObject({ type: "usePower", targetId: "rogue" });
  });
});
