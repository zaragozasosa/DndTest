import { describe, expect, it } from "vitest";
import { statBlocks } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { getCreature } from "../src/rules/creatures";
import type { Action, ActiveCondition } from "../src/rules/types";
import { act, attacks, battle, end, patch, use } from "./testBattle";

const spend = (creatureId = "fighter"): Action => ({ type: "spendActionPoint", creatureId });
const allowed = (...args: Parameters<typeof applyAction>) => applyAction(...args).ok;
// Enough HP that the goblin survives anything these tests do to it.
const start = patch(battle({ fighter: [3, 3], g1: [4, 3] }), "g1", { hp: 500 });

describe("action points", () => {
  it("allow a second attack in the same turn", () => {
    const first = act(start, use("longsword", "g1")).state;
    expect(allowed(statBlocks, first, use("longsword", "g1"))).toBe(false);

    const spent = act(first, spend());
    expect(spent.events).toEqual([{ type: "actionPointSpent", creatureId: "fighter" }]);
    expect(spent.state.pools.heroes.actionPoints).toBe(0);
    expect(attacks(act(spent.state, use("longsword", "g1")).events)).toHaveLength(1);
  });

  it("can be spent before the standard action, for two attacks and no more", () => {
    let { state } = act(start, spend());
    expect(allowed(statBlocks, state, spend())).toBe(false);
    for (let attack = 0; attack < 2; attack++) {
      const result = act(state, use("longsword", "g1"));
      expect(attacks(result.events)).toHaveLength(1);
      ({ state } = result);
    }
    expect(allowed(statBlocks, state, use("longsword", "g1"))).toBe(false);
  });

  it("don't carry an unused action over to the next turn", () => {
    const state = end(end(act(start, spend()).state));
    const attacked = act(state, use("longsword", "g1")).state;
    expect(allowed(statBlocks, attacked, use("longsword", "g1"))).toBe(false);
  });

  it("only work once per battle", () => {
    let { state } = act(act(start, use("longsword", "g1")).state, spend());
    state = act(state, use("longsword", "g1")).state;
    expect(allowed(statBlocks, state, spend())).toBe(false);

    state = end(end(state)); // the fighter's next turn
    state = act(state, use("longsword", "g1")).state;
    expect(allowed(statBlocks, state, spend())).toBe(false);
  });

  it("are shared by the party", () => {
    const pair = patch(battle({ fighter: [3, 3], rogue: [4, 4], g1: [4, 3] }), "g1", { hp: 500 });
    const spent = act(act(pair, use("longsword", "g1")).state, spend()).state;
    const rogue = act(end(spent), use("short-sword", "g1", "rogue")).state;
    expect(allowed(statBlocks, rogue, spend("rogue"))).toBe(false);
  });

  it("give a dazed hero one more action, not a full turn", () => {
    const dazed: ActiveCondition = { type: "dazed", sourceId: "g1", until: { creatureId: "g1", when: "end", skip: 0 } };
    const attacked = act(patch(start, "fighter", { conditions: [dazed] }), use("longsword", "g1")).state;
    const { state } = act(attacked, spend());
    expect(getCreature(state, "fighter").actions).toEqual({ standard: true, move: false, minor: false });
  });

  it("aren't available to monsters", () => {
    const goblin = act(end(start), use("notched-blade", "fighter", "g1")).state;
    expect(allowed(statBlocks, goblin, spend("g1"))).toBe(false);
  });

  it("are only spent by the AI when there is something to attack", () => {
    const attacked = act(start, use("longsword", "g1")).state;
    expect(chooseAction(statBlocks, attacked).type).toBe("spendActionPoint");
    const alone = patch(patch(attacked, "g1", { pos: { x: 8, y: 6 } }), "fighter", {
      pos: { x: 0, y: 0 }, usedPowers: ["handaxe"], actions: { standard: false, move: false, minor: true },
    });
    expect(chooseAction(statBlocks, alone).type).toBe("endTurn");
  });
});
