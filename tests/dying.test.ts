import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/rules/ai";
import { legalMoves, legalTargets } from "../src/rules/combat/legal";
import { getCreature, getWinner, isAlive, isDying, surgeValue } from "../src/rules/creatures";
import type { GameEvent, GameState } from "../src/rules/types";
import { BattleStore } from "../src/store";
import { act, battle, go, patch, posOf, until, use } from "./testBattle";
import { statBlocks } from "./testParty";

const end = { type: "endTurn", creatureId: "cleric" } as const;
const saves = (events: GameEvent[]) => events.flatMap((e) => (e.type === "deathSave" ? [e] : []));
const fallen = (changes = {}): GameState =>
  patch(battle({ cleric: [1, 1], fighter: [3, 1], g1: [8, 6] }), "fighter", { hp: 0, ...changes });
const fighter = (state: GameState) => getCreature(state, "fighter");

describe("death saves", () => {
  it("are rolled at the end of a dying hero's turn: 10 or more changes nothing, less is a failure", () => {
    const failed = until(fallen(), end, ({ events }) => saves(events)[0].roll < 10);
    expect(fighter(failed.state)).toMatchObject({ hp: 0, deathFailures: 1 });
    const held = until(fallen(), end, ({ events }) => saves(events)[0].roll >= 10 && saves(events)[0].roll < 20);
    expect(fighter(held.state)).toMatchObject({ hp: 0, deathFailures: 0 });
  });

  it("get the hero back up on a 20", () => {
    const { state, events } = until(fallen({ deathFailures: 2 }), end, (r) => saves(r.events)[0].roll === 20);
    expect(fighter(state)).toMatchObject({ hp: surgeValue(statBlocks.fighter.maxHp), deathFailures: 2 });
    expect(events).toContainEqual(expect.objectContaining({ type: "healed", revived: true }));
  });

  it("kill on the third failure, and nothing helps after that", () => {
    const { state } = until(fallen({ deathFailures: 2 }), end, ({ events }) => saves(events)[0].roll < 10);
    expect(isDying(fighter(state))).toBe(false);
    const dead = fallen({ deathFailures: 3 });
    expect(legalTargets(statBlocks, dead, statBlocks.cleric.powers.find((p) => p.id === "healing-word")!).map((c) => c.id)).toEqual(["cleric"]);
    expect(saves(act(dead, end).events)).toEqual([]);
  });
});

describe("a dying hero", () => {
  it("gets back up with Healing Word, which the AI uses too", () => {
    const { state, events } = act(fallen(), use("healing-word", "fighter", "cleric"));
    expect(isAlive(fighter(state))).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({ type: "healed", creatureId: "fighter", revived: true }));
    expect(chooseAction(statBlocks, fallen())).toMatchObject({ powerId: "healing-word", targetId: "fighter" });
  });

  it("can be walked past, but nobody can stop there", () => {
    const corridor = patch(battle({ cleric: [1, 0], fighter: [2, 0], g1: [8, 0] }, ["........."]), "fighter", { hp: 0 });
    const squares = (state: GameState) => legalMoves(statBlocks, state).map(({ pos }) => pos.x);
    expect(squares(corridor)).toContain(3);
    expect(squares(corridor)).not.toContain(2);
    const monster = { ...corridor, turnIndex: corridor.turnOrder.indexOf("g1") };
    expect(squares(monster)).not.toContain(2);
  });

  it("gets up in the closest free square if it fell in an ally's", () => {
    const shared = patch(fallen(), "fighter", { pos: { x: 1, y: 1 } });
    const { state } = act(shared, use("healing-word", "fighter", "cleric"));
    expect(posOf(state, "fighter")).not.toEqual(posOf(state, "cleric"));
  });

  it("doesn't keep the battle going alone", () => {
    expect(getWinner(patch(fallen(), "cleric", { hp: 0 }))).toBe("monsters");
  });
});

describe("undoing a move", () => {
  const quiet = battle({ fighter: [1, 1], g1: [8, 6] });

  it("goes back to where the move began, even if it was taken in parts", () => {
    const store = new BattleStore(statBlocks, quiet);
    store.dispatch(go("fighter", 2, 1));
    store.dispatch(go("fighter", 3, 1));
    store.undoMove();
    expect(store.state).toEqual(quiet);
    expect(store.canUndoMove).toBe(false);
  });

  it("isn't possible after an opportunity attack, even for the rest of that move", () => {
    const store = new BattleStore(statBlocks, battle({ rogue: [1, 1], g1: [1, 2] }));
    store.dispatch(go("rogue", 1, 0)); // leaves the goblin's reach
    if (store.offer) store.answer(false);
    expect(store.canUndoMove).toBe(false);
    if (isAlive(getCreature(store.state, "rogue"))) {
      store.dispatch(go("rogue", 2, 0));
      expect(store.canUndoMove).toBe(false);
    }
  });

  it("isn't possible after doing something else", () => {
    const store = new BattleStore(statBlocks, quiet);
    store.dispatch(go("fighter", 2, 1));
    store.dispatch(use("second-wind", "fighter"));
    expect(store.canUndoMove).toBe(false);
    store.dispatch({ type: "endTurn", creatureId: "fighter" });
    expect(store.canUndoMove).toBe(false);
  });
});
