import { describe, expect, it } from "vitest";
import { firstMap, firstSpawns } from "../src/data/battles/firstBattle";
import { statBlocks as gameStatBlocks } from "../src/data/statBlocks";
import { chooseAction, expectedDamage } from "../src/rules/ai";
import { getCreature, getWinner } from "../src/rules/creatures";
import { applyAction } from "../src/rules/combat/engine";
import { startBattle } from "../src/rules/combat/turns";
import { distance, parseMap } from "../src/rules/grid";
import type { Action, AttackPower, GameState, Spawn, StatBlock, StatBlocks } from "../src/rules/types";

const claw: AttackPower = {
  id: "claw", name: "Claw", action: "standard", basic: true, target: { type: "melee", reach: 1 },
  attack: { bonus: 5, vs: "ac" }, hit: [{ type: "damage", dice: "1d8", bonus: 3 }],
};
const spit: AttackPower = {
  id: "spit", name: "Spit", action: "standard", target: { type: "ranged", range: 5 },
  attack: { bonus: 5, vs: "ac" }, hit: [{ type: "damage", dice: "1d6", bonus: 0 }],
};
const block = (id: string, over: Partial<StatBlock> = {}): StatBlock => ({
  id, name: id, level: 1, maxHp: 20, speed: 4, initiativeMod: 0, powers: [claw],
  defenses: { ac: 15, fortitude: 13, reflex: 12, will: 11 }, ...over,
});
const statBlocks: StatBlocks = {
  hero: block("hero"),
  brute: block("brute", { initiativeMod: 100 }),
  spitter: block("spitter", { initiativeMod: 100, powers: [spit] }),
  ally: block("ally"),
};

const spawn = (id: string, x: number, y: number, over: Partial<Spawn> = {}): Spawn => ({
  id, name: id, statBlockId: id, team: id.startsWith("hero") ? "heroes" : "monsters", pos: { x, y }, ...over,
});
const battle = (rows: string[], spawns: Spawn[]): GameState =>
  startBattle(statBlocks, parseMap(rows), spawns, 1).state;

/** Let the active creature play until its turn ends or the battle does. */
function playTurn(start: GameState): { state: GameState; actions: Action[] } {
  let state = start;
  const actions: Action[] = [];
  while (!getWinner(state)) {
    const action = chooseAction(statBlocks, state);
    actions.push(action);
    if (action.type === "endTurn") break;
    const result = applyAction(statBlocks, state, action);
    if (!result.ok) throw new Error(result.reason);
    state = result.state;
  }
  return { state, actions };
}
const types = (actions: Action[]) => actions.map((action) => action.type);

describe("monster AI", () => {
  it("works out average damage, including misses and criticals", () => {
    // +5 vs AC 15 hits on 10 to 20: ten normal hits of 7.5, and one critical of 11.
    const state = battle(["..."], [spawn("brute", 0, 0), spawn("hero", 2, 0)]);
    expect(expectedDamage(statBlocks, state, getCreature(state, "brute"), claw, getCreature(state, "hero"))).toBeCloseTo((10 * 7.5 + 11) / 20);
  });

  it("attacks without moving when already in reach", () => {
    const { actions } = playTurn(battle(["......"], [spawn("brute", 0, 0), spawn("hero", 1, 0)]));
    expect(types(actions)).toEqual(["usePower", "endTurn"]);
  });

  it("walks up and attacks in the same turn", () => {
    const { actions } = playTurn(battle(["......"], [spawn("brute", 0, 0), spawn("hero", 5, 0)]));
    expect(types(actions)).toEqual(["move", "usePower", "endTurn"]);
  });

  it("moves twice when the enemy is too far to attack", () => {
    const { state, actions } = playTurn(battle([".............."], [spawn("brute", 0, 0), spawn("hero", 13, 0)]));
    expect(types(actions)).toEqual(["move", "move", "endTurn"]);
    expect(getCreature(state, "brute").pos.x).toBe(8);
  });

  it("goes around walls instead of getting stuck behind them", () => {
    const rows = ["...#...", "...#...", "...#...", "......."];
    const { state, actions } = playTurn(battle(rows, [spawn("brute", 2, 0), spawn("hero", 4, 0)]));
    expect(types(actions)).toEqual(["move", "move", "endTurn"]);
    expect(getCreature(state, "brute").pos).toEqual({ x: 4, y: 1 }); // the far side, next to the hero
  });

  it("finishes off the weaker target", () => {
    const state = battle(["..."], [spawn("brute", 1, 0), spawn("hero", 0, 0), spawn("hero2", 2, 0, { statBlockId: "hero" })]);
    const hurt = { ...state, creatures: state.creatures.map((c) => (c.id === "hero2" ? { ...c, hp: 3 } : c)) };
    expect(chooseAction(statBlocks, hurt)).toMatchObject({ type: "usePower", targetId: "hero2" });
  });

  it("shifts away from an adjacent enemy before shooting, but shoots anyway if cornered", () => {
    const open = playTurn(battle(["......"], [spawn("spitter", 1, 0), spawn("hero", 0, 0)]));
    expect(types(open.actions)).toEqual(["shift", "usePower", "endTurn"]);
    expect(distance(getCreature(open.state, "spitter").pos, { x: 0, y: 0 })).toBe(2);

    const cornered = playTurn(battle([".."], [spawn("spitter", 1, 0), spawn("hero", 0, 0)]));
    expect(types(cornered.actions)).toEqual(["usePower", "endTurn"]);
  });

  it("ends its turn when allies block the only way through", () => {
    const { actions } = playTurn(battle(["...."], [spawn("brute", 0, 0), spawn("ally", 1, 0), spawn("hero", 2, 0)]));
    expect(types(actions)).toEqual(["endTurn"]);
  });

  it("only takes legal actions, and always finishes the first battle", { timeout: 20000 }, () => {
    for (let seed = 0; seed < 100; seed++) {
      let { state } = startBattle(gameStatBlocks, firstMap, firstSpawns, seed);
      while (!getWinner(state)) {
        expect(state.round, `seed ${seed} never finished`).toBeLessThan(60);
        const result = applyAction(gameStatBlocks, state, chooseAction(gameStatBlocks, state));
        if (!result.ok) throw new Error(`Seed ${seed}: ${result.reason}`);
        state = result.state;
      }
    }
  });
});
