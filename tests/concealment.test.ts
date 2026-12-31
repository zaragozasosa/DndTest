import { describe, expect, it } from "vitest";
import { statBlocks } from "../src/data/statBlocks";
import { chooseAction } from "../src/rules/ai";
import { isAttack, getCreature } from "../src/rules/creatures";
import { attackBonus } from "../src/rules/combat/modifiers";
import { squareCost } from "../src/rules/grid";
import type { AttackPower, GameState } from "../src/rules/types";
import { battle, patch } from "./testBattle";

const ROWS = [".....", "..*..", "....."];
const labels = (state: GameState, attackerId: string, powerId: string, targetId: string) => {
  const attacker = getCreature(state, attackerId);
  const power = statBlocks[attacker.statBlockId].powers.find((p) => p.id === powerId)!;
  if (!isAttack(power)) throw new Error("not an attack");
  return attackBonus(statBlocks, state, attacker, power as AttackPower, getCreature(state, targetId), "normal")
    .bonuses.map(({ label, value }) => [label, value]);
};

describe("concealment", () => {
  const state = battle({ fighter: [1, 1], wizard: [0, 0], g1: [2, 1] }, ROWS);
  const hero = { ...state, creatures: state.creatures.map((c) => ({ ...c, hasActed: true })) };

  it("gives -2 to melee and ranged attacks on a creature in a thicket", () => {
    expect(labels(hero, "fighter", "cleave", "g1")).toEqual([["concealment", -2]]);
    expect(labels(hero, "wizard", "arc-lightning", "g1")).toEqual([["concealment", -2]]);
  });

  it("doesn't affect area attacks, or attacks made from inside", () => {
    expect(labels(hero, "wizard", "freezing-burst", "g1")).toEqual([]);
    const attack = statBlocks["goblin-raider"].powers.find(isAttack)!;
    expect(labels(hero, "g1", attack.id, "fighter")).toEqual([]);
  });

  it("only counts the target's own square", () => {
    expect(labels(patch(hero, "g1", { pos: { x: 4, y: 1 } }), "wizard", "arc-lightning", "g1")).toEqual([]);
  });

  it("is replaced by the bigger penalty for being blinded", () => {
    const blind = patch(hero, "fighter", { conditions: [{ type: "blinded", sourceId: "g1", until: null }] });
    expect(labels(blind, "fighter", "cleave", "g1")).toEqual([["being blinded", -5]]);
  });

  it("costs normal movement", () => expect(squareCost(state.map, { x: 2, y: 1 })).toBe(1));

  it("draws monsters in when the attack is just as good from there", () => {
    const start = battle({ g1: [6, 1], fighter: [0, 1] }, [".......", ".*.....", "......."]);
    expect(chooseAction(statBlocks, start)).toMatchObject({ type: "move", to: { x: 1, y: 1 } });
    const other = battle({ g1: [6, 1], fighter: [0, 1] }, [".......", ".......", ".*....."]);
    expect(chooseAction(statBlocks, other)).toMatchObject({ type: "move", to: { x: 1, y: 2 } });
  });
});
