import { describe, expect, it } from "vitest";
import { GOBLIN_TACTICS, knowsPower } from "../src/rules/knowledge";
import type { ActiveCondition, GameEvent, GameState } from "../src/rules/types";
import { battle, firstHits, firstMisses, patch, posOf, until, use, withBow } from "./testBattle";

const shifts = (events: GameEvent[]) => events.filter((e) => e.type === "goblinTactics");
const marked: ActiveCondition = { type: "marked", sourceId: "fighter", until: { creatureId: "fighter", when: "end" } } as ActiveCondition;
const swing = use("longsword", "runt");

describe("Goblin Tactics", () => {
  const start = battle({ fighter: [3, 3], runt: [4, 3] });
  const missed = (state: GameState, action = swing) => until(state, action, firstMisses);

  it("shifts away after a melee miss, and the party learns about it", () => {
    const { state, events } = missed(start);
    expect(shifts(events)).toHaveLength(1);
    expect(posOf(state, "runt").x).toBe(5);
    expect(knowsPower(state, "goblin-runt", GOBLIN_TACTICS)).toBe(true);
    // Nobody gets a free attack against a shift.
    expect(events.filter((e) => e.type === "attackRolled")).toHaveLength(1);
  });

  it("doesn't work on a hit, twice in a round, or while dazed", () => {
    expect(shifts(until(start, swing, firstHits).events)).toEqual([]);
    expect(shifts(missed(patch(start, "runt", { immediateUsed: true })).events)).toEqual([]);
    const dazed = { type: "dazed", sourceId: "fighter", until: { creatureId: "fighter", when: "end" } } as ActiveCondition;
    expect(shifts(missed(patch(start, "runt", { conditions: [dazed] })).events)).toEqual([]);
  });

  it("only answers melee attacks", () => {
    const far = withBow(battle({ rogue: [1, 3], runt: [6, 3] }));
    expect(shifts(missed(far, use("sly-flourish-crossbow", "runt", "rogue")).events)).toEqual([]);
  });

  it("steps out of a flank even if it stays next to both heroes", () => {
    // Its friends block every corner, so it can only go straight up or down.
    const state = battle({ fighter: [3, 3], runt: [4, 3], rogue: [5, 3], g1: [3, 2], g2: [5, 2], bones: [3, 4], guard: [5, 4] });
    const { state: after, events } = missed(state);
    expect(shifts(events)).toHaveLength(1);
    expect(posOf(after, "runt").x).toBe(4);
  });

  it("stays put when shifting would let the fighter use Combat Challenge", () => {
    const state = battle({ rogue: [4, 4], fighter: [3, 3], runt: [4, 3] });
    const stab = use("sly-flourish", "runt", "rogue");
    expect(shifts(missed(state, stab).events)).toHaveLength(1);
    expect(shifts(missed(patch(state, "runt", { conditions: [marked] }), stab).events)).toEqual([]);
  });
});
