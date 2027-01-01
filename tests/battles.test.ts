import { describe, expect, it } from "vitest";
import { battles } from "../src/data/battles";
import { statBlocks } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { targetsFrom } from "../src/rules/combat/legal";
import { attackBonus } from "../src/rules/combat/modifiers";
import { startBattle } from "../src/rules/combat/turns";
import { basicAttack, getCreature, getWinner } from "../src/rules/creatures";
import { reachableSquares, samePos, terrainAt } from "../src/rules/grid";
import type { GameState, Pos } from "../src/rules/types";
import { patch } from "./testBattle";

describe.each(battles)("$name", ({ map, spawns, hazards }) => {
  it("has a wall all around, since the edge of the map isn't shown", () => {
    const { width, height, tiles } = map;
    const edge = tiles.filter((_, i) => i < width || i >= width * (height - 1) || i % width === 0 || i % width === width - 1);
    expect(new Set(edge)).toEqual(new Set(["wall"]));
  });

  it("has both sides standing on their own free squares", () => {
    expect(new Set(spawns.map((s) => s.team)).size).toBe(2);
    for (const spawn of spawns) {
      expect(statBlocks[spawn.statBlockId]).toBeDefined();
      expect(terrainAt(map, spawn.pos)).not.toBe("wall");
      expect(spawns.filter((other) => samePos(other.pos, spawn.pos))).toHaveLength(1);
    }
  });

  it("always finishes, with only legal actions", () => {
    for (let seed = 1; seed <= 10; seed++) {
      let { state } = startBattle(statBlocks, map, spawns, seed, hazards);
      for (let i = 0; i < 1500 && !getWinner(state); i++) {
        const result = applyAction(statBlocks, state, chooseAction(statBlocks, state));
        if (!result.ok) throw new Error(result.reason);
        state = result.state;
      }
      expect(getWinner(state)).not.toBeNull();
    }
  });
});

it.each(["goblin-hideout", "crypt", "ritual"])("starts the %s with no hero in reach on a monster's first turn", (id) => {
  const { map, spawns } = battles.find((battle) => battle.id === id)!;
  const { state } = startBattle(statBlocks, map, spawns, 1);
  for (const monster of state.creatures.filter((c) => c.team === "monsters")) {
    const { powers, speed } = statBlocks[monster.statBlockId];
    const spots = [monster.pos, ...reachableSquares(state, monster, speed).map((square) => square.pos)];
    for (const power of powers) {
      expect(spots.flatMap((pos) => targetsFrom(statBlocks, state, monster, pos, power))).toEqual([]);
    }
  }
});

describe("the goblin boss", () => {
  const { map, spawns } = battles.find((battle) => battle.id === "goblin-hideout")!;
  const { range, bonus } = statBlocks["goblin-boss"].features!.leadership!;
  const place = (state: GameState, id: string, pos: Pos) => patch(state, id, { pos });
  const check = (state: GameState, id: string) => {
    const attacker = getCreature(state, id);
    const power = basicAttack(statBlocks, attacker)!;
    const result = attackBonus(statBlocks, state, attacker, power, getCreature(state, "fighter"), "normal");
    return [result.bonus - power.attack.bonus, result.bonuses.map(({ label }) => label)];
  };

  it("helps other goblins hit while they are near and it is standing", () => {
    let state = startBattle(statBlocks, map, spawns, 1).state;
    state = place(place(state, "boss", { x: 10, y: 5 }), "runt-1", { x: 10 + range, y: 5 });
    expect(check(state, "runt-1")).toEqual([bonus, [getCreature(state, "boss").name]]);
    expect(check(place(state, "runt-1", { x: 11 + range, y: 5 }), "runt-1")).toEqual([0, []]);
    expect(check(patch(state, "boss", { hp: 0 }), "runt-1")).toEqual([0, []]);
  });

  it("doesn't help itself or the heroes", () => {
    let state = startBattle(statBlocks, map, spawns, 1).state;
    state = place(state, "rogue", { x: 14, y: 5 });
    expect(check(state, "boss")).toEqual([0, []]);
    const rogue = getCreature(state, "rogue");
    const sword = basicAttack(statBlocks, rogue)!;
    expect(attackBonus(statBlocks, state, rogue, sword, getCreature(state, "boss"), "normal").bonuses)
      .not.toContainEqual(expect.objectContaining({ label: getCreature(state, "boss").name }));
  });
});
