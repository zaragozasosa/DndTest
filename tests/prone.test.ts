import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, legalShifts } from "../src/rules/combat/legal";
import { attackBonus, combatAdvantage } from "../src/rules/combat/modifiers";
import { activeCreature, getCreature, hasCondition, isAttack } from "../src/rules/creatures";
import type { ActiveCondition, GameState } from "../src/rules/types";
import { act, battle, firstHits, patch, until, use, withBow } from "./testBattle";
import { statBlocks } from "./testParty";

const PRONE: ActiveCondition = { type: "prone", sourceId: "brute", until: null };
const down = (state: GameState, id: string) => patch(state, id, { conditions: [PRONE] });
const isProne = (state: GameState, id: string) => hasCondition(getCreature(state, id), "prone");
const standUp = (creatureId: string) => ({ type: "standUp", creatureId }) as const;
const attack = (block: string, id: string) => statBlocks[block].powers.filter(isAttack).find((p) => p.id === id)!;
const labels = (state: GameState, attacker: string, block: string, powerId: string, target: string) =>
  attackBonus(statBlocks, state, getCreature(state, attacker), attack(block, powerId), getCreature(state, target), "normal").bonuses.map((b) => b.label);

describe("Leg Sweep", () => {
  const start = battle({ brute: [2, 2], fighter: [3, 2] });

  it("knocks its target down until they stand up, and is the brute's first choice", () => {
    expect(chooseAction(statBlocks, start)).toMatchObject({ powerId: "leg-sweep" });
    let { state } = until(start, use("leg-sweep", "fighter", "brute"), firstHits);
    expect(isProne(state, "fighter")).toBe(true);
    state = act(state, { type: "endTurn", creatureId: "brute" }).state;
    expect(isProne(state, "fighter")).toBe(true);
    expect(legalMoves(statBlocks, state)).toEqual([]);
    expect(legalShifts(state)).toEqual([]);
    const stood = act(state, standUp("fighter"));
    expect(stood.events).toEqual([{ type: "stoodUp", creatureId: "fighter" }]); // the brute gets no free attack
    expect(isProne(stood.state, "fighter")).toBe(false);
    expect(activeCreature(stood.state).actions).toMatchObject({ move: false, standard: true });
  });
});

describe("standing up", () => {
  const start = down(battle({ fighter: [1, 1], g1: [8, 6] }), "fighter");

  it("can use the standard action, but needs one or the other", () => {
    const tired = (standard: boolean) => patch(start, "fighter", { actions: { move: false, standard, minor: true } });
    expect(activeCreature(act(tired(true), standUp("fighter")).state).actions.standard).toBe(false);
    expect(applyAction(statBlocks, tired(false), standUp("fighter")).ok).toBe(false);
    expect(applyAction(statBlocks, battle({ fighter: [1, 1], g1: [8, 6] }), standUp("fighter")).ok).toBe(false);
  });

  it("comes first for the AI", () => {
    expect(chooseAction(statBlocks, start)).toEqual(standUp("fighter"));
  });
});

describe("attacks and prone creatures", () => {
  it("-2 from the ground", () => {
    expect(labels(down(battle({ fighter: [1, 1], g1: [2, 1] }), "fighter"), "fighter", "fighter", statBlocks.fighter.powers.find((p) => p.basic)!.id, "g1")).toContain("being prone");
  });

  it("combat advantage in melee, but -2 from a distance", () => {
    const near = down(battle({ rogue: [1, 1], g1: [2, 1] }), "g1");
    const [rogue, goblin] = [getCreature(near, "rogue"), getCreature(near, "g1")];
    const melee = statBlocks.rogue.powers.filter(isAttack).find((p) => p.target.type === "melee")!;
    const ranged = statBlocks.rogue.powers.filter(isAttack).find((p) => p.target.type === "ranged")!;
    expect(combatAdvantage(statBlocks, patch(near, "g1", { hasActed: true }), rogue, melee, { ...goblin, hasActed: true })).toBe("prone");
    expect(labels(withBow(near), "rogue", "rogue", ranged.id, "g1")).not.toContain("a prone target");
    const far = withBow(down(battle({ rogue: [1, 1], g1: [6, 1] }), "g1"));
    expect(labels(far, "rogue", "rogue", ranged.id, "g1")).toContain("a prone target");
  });
});

it("a revived hero is still on the ground", () => {
  const { state } = act(patch(battle({ cleric: [1, 1], fighter: [3, 1], g1: [8, 6] }), "fighter", { hp: 0 }), use("healing-word", "fighter", "cleric"));
  expect(isProne(state, "fighter")).toBe(true);
});
