import { describe, expect, it } from "vitest";
import { battles } from "../src/data/battles";
import { statBlocks } from "./testParty";
import { attackBonus } from "../src/rules/combat/modifiers";
import { getCreature } from "../src/rules/creatures";
import { hasLineOfEffect } from "../src/rules/grid";
import type { AttackPower, GameState, Pos } from "../src/rules/types";
import { act, attacks, battle, patch, use } from "./testBattle";

/** What cover does to this attack, as [penalty, label], or nothing. */
function cover(state: GameState, attackerId: string, powerId: string, targetId: string, origin?: Pos) {
  const attacker = getCreature(state, attackerId);
  const power = statBlocks[attacker.statBlockId].powers.find((p) => p.id === powerId) as AttackPower;
  return attackBonus(statBlocks, state, attacker, power, getCreature(state, targetId), "normal", origin).bonuses
    .filter(({ label }) => label.includes("cover")).map(({ value, label }) => [value, label])[0];
}

describe("cover from walls", () => {
  it("gives -2 to the necromancer's shot under the long wall in the crypt", () => {
    const { map } = battles.find(({ id }) => id === "crypt")!;
    const state = { ...battle({ necromancer: [17, 13], fighter: [7, 10] }), map };
    expect(cover(state, "necromancer", "withering-bolt", "fighter")).toEqual([-2, "cover"]);
    // Out in the open, there is none.
    expect(cover(patch(state, "fighter", { pos: { x: 8, y: 13 } }), "necromancer", "withering-bolt", "fighter")).toBeUndefined();
  });

  it("gives -5 when only one corner can be seen", () => {
    const corner = battle({ necromancer: [0, 0], fighter: [6, 4] }, [".......", ".......", ".......", ".....#.", "......."]);
    expect(hasLineOfEffect(corner.map, { x: 0, y: 0 }, { x: 6, y: 4 })).toBe(true);
    expect(cover(corner, "necromancer", "withering-bolt", "fighter")).toEqual([-5, "superior cover"]);
  });

  it("never applies next to the target, even around a corner", () => {
    const state = battle({ g1: [1, 1], fighter: [2, 2] }, ["....", "..#.", "....", "...."]);
    expect(cover(state, "g1", "notched-blade", "fighter")).toBeUndefined();
  });
});

describe("cover from creatures", () => {
  const start = battle({ necromancer: [0, 3], fighter: [3, 3], cleric: [6, 3], bones: [3, 5] });

  it("comes from the attacker's enemies against ranged attacks, not from its allies or the fallen", () => {
    const [penalty, label] = cover(start, "necromancer", "withering-bolt", "cleric")!;
    expect(penalty).toBeLessThan(0);
    expect(label).toMatch(/cover behind fighter$/);
    expect(cover(patch(start, "fighter", { hp: 0 }), "necromancer", "withering-bolt", "cleric")).toBeUndefined();
    const ally = patch(patch(start, "fighter", { pos: { x: 3, y: 0 } }), "bones", { pos: { x: 3, y: 3 } });
    expect(cover(ally, "necromancer", "withering-bolt", "cleric")).toBeUndefined();
  });

  it("doesn't count for areas, which use their center instead of the attacker", () => {
    expect(cover(start, "necromancer", "grave-ground", "cleric", { x: 5, y: 3 })).toBeUndefined();
    const wall = { ...start, map: battle({ fighter: [0, 0] }, [".......", ".......", ".......", "....#..", ".......", ".......", "......."]).map };
    expect(cover(wall, "necromancer", "grave-ground", "cleric", { x: 5, y: 2 })).toBeUndefined();
  });

  it("is part of the attack roll, so the log can show it", () => {
    const [attack] = attacks(act(start, use("withering-bolt", "cleric", "necromancer")).events);
    expect(attack).toMatchObject({ bonuses: [expect.objectContaining({ label: expect.stringContaining("cover") })] });
  });
});
