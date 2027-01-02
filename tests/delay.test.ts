import { describe, expect, it } from "vitest";
import { applyAction } from "../src/rules/combat/engine";
import { delayOptions } from "../src/rules/combat/delay";
import { activeCreature, getCreature } from "../src/rules/creatures";
import type { Action, ActiveCondition, ConditionType, GameState } from "../src/rules/types";
import { act, battle, end, go, patch, use } from "./testBattle";
import { statBlocks } from "./testParty";

const wait = (afterId: string, creatureId = "fighter"): Action => ({ type: "delay", creatureId, afterId });
const start = battle({ fighter: [0, 3], g1: [5, 3], cleric: [0, 1], g2: [6, 3] });
const has = (type: ConditionType, creatureId: string, sourceId: string, when: "start" | "end" = "end"): ActiveCondition =>
  ({ type, sourceId, until: { creatureId, when, skip: 0 } });
const types = (state: GameState, id: string) => getCreature(state, id).conditions.map(({ type }) => type);
const reject = (state: GameState, action: Action) => expect(applyAction(statBlocks, state, action).ok).toBe(false);

describe("delaying", () => {
  it("moves the hero to right after someone, for the rest of the battle", () => {
    const { state, events } = act(start, wait("cleric"));
    expect(state.turnOrder).toEqual(["g1", "cleric", "fighter", "g2"]);
    expect(events).toMatchObject([{ type: "delayed", creatureId: "fighter", afterId: "cleric" }, { type: "turnStarted", creatureId: "g1", round: 1 }]);
    const turns = [state];
    while (turns.length < 7) turns.push(end(turns[turns.length - 1]));
    expect(turns.map((turn) => [activeCreature(turn).id, turn.round])).toEqual([
      ["g1", 1], ["cleric", 1], ["fighter", 1], ["g2", 1], ["g1", 2], ["cleric", 2], ["fighter", 2],
    ]);
    expect(activeCreature(turns[2])).toMatchObject({ actions: { standard: true, move: true, minor: true } });
    expect(activeCreature(turns[2]).delayed).toBeUndefined();
  });

  it("only works before doing anything, and for someone who is standing and acts later this round", () => {
    expect(delayOptions(start).map(({ id }) => id)).toEqual(["g1", "cleric", "g2"]);
    expect(delayOptions(patch(start, "g1", { hp: 0 })).map(({ id }) => id)).toEqual(["cleric", "g2"]);
    expect(delayOptions(act(start, go("fighter", 1, 3)).state)).toEqual([]);
    expect(delayOptions(act(start, { type: "spendActionPoint", creatureId: "fighter" }).state)).toEqual([]);
    expect(delayOptions({ ...start, turnIndex: 3 })).toEqual([]);
    reject(act(start, go("fighter", 1, 3)).state, wait("cleric"));
    reject(start, wait("fighter"));
    reject(end(start), wait("fighter", "g1"));
  });

  it("still gives the hero their turn if whoever they waited for falls", () => {
    const { state } = act(start, wait("cleric"));
    const next = end(patch(state, "cleric", { hp: 0 }));
    expect([activeCreature(next).id, next.round]).toEqual(["fighter", 1]);
  });

  it("starts nobody's turn twice when everyone in between is down", () => {
    const { state } = act(patch(patch(start, "g1", { hp: 0 }), "cleric", { hp: 0, deathFailures: 3 }), wait("g2"));
    expect(activeCreature(state).id).toBe("g2");
    expect(activeCreature(end(state)).id).toBe("fighter");
  });
});

describe("effects while delaying", () => {
  it("ends what helps the party right away", () => {
    const helped = patch(patch(start, "g1", { conditions: [has("marked", "fighter", "fighter")] }), "cleric", { conditions: [has("shielded", "fighter", "fighter")] });
    const { state } = act(helped, wait("cleric"));
    expect([types(state, "g1"), types(state, "cleric")]).toEqual([[], []]);
  });

  it("keeps what hurts the hero until their turn is really over", () => {
    const { state } = act(patch(start, "fighter", { conditions: [has("slowed", "fighter", "g1")] }), wait("cleric"));
    expect(types(state, "fighter")).toEqual(["slowed"]);
    const turn = end(end(state));
    expect([activeCreature(turn).id, types(turn, "fighter")]).toEqual(["fighter", ["slowed"]]);
    expect(types(end(turn), "fighter")).toEqual([]);
  });

  it("leaves alone what ends with someone else's turn", () => {
    const { state } = act(patch(start, "g2", { conditions: [has("marked", "cleric", "cleric")] }), wait("g1"));
    expect(types(state, "g2")).toEqual(["marked"]);
  });

  it("doesn't give the start of the turn twice", () => {
    const { state } = act(start, wait("g1"));
    const used = patch(state, "fighter", { immediateUsed: true, sneakAttackUsed: true, conditions: [has("guarded", "fighter", "fighter", "start")] });
    const turn = end(used);
    expect(activeCreature(turn)).toMatchObject({ id: "fighter", immediateUsed: true, sneakAttackUsed: true });
    expect(types(turn, "fighter")).toEqual(["guarded"]);
    let later = end(turn);
    while (activeCreature(later).id !== "fighter") later = end(later);
    expect(activeCreature(later)).toMatchObject({ immediateUsed: false, sneakAttackUsed: false, conditions: [] });
  });

  it("makes a mark from the delayed turn last until the end of the next one", () => {
    const near = battle({ fighter: [4, 3], g1: [5, 3], cleric: [0, 1] });
    const turn = end(act(near, wait("g1")).state);
    const marked = act(turn, use("longsword", "g1")).state;
    if (getCreature(marked, "g1").hp <= 0) throw new Error("Pick another seed");
    const afterTurn = end(marked);
    expect(types(afterTurn, "g1")).toContain("marked");
  });
});
