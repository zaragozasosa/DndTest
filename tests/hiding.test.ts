import { describe, expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocksWith } from "../src/data/statBlocks";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices } from "../src/rules/character/choices";
import { applyAction } from "../src/rules/combat/engine";
import { hideOption, hideOptionAt, hideProblem, isGoodHidingSpot } from "../src/rules/combat/hiding";
import { legalMoves, opportunityAttackers } from "../src/rules/combat/legal";
import { attackBonus } from "../src/rules/combat/modifiers";
import { basicAttack, getCreature, isAttack } from "../src/rules/creatures";
import type { Action, GameState } from "../src/rules/types";
import { battle, end, go, patch, use, withBow, type Applied } from "./testBattle";
import { heroes, testChoices } from "./testParty";

const rogue = buildHero(applyChoices(heroOptions.rogue, { ...testChoices.rogue, build: "cunning-sneak" }));
const sneaky = statBlocksWith({ ...heroes, rogue });
const dodger = statBlocksWith(heroes);
const run = (blocks: typeof sneaky, state: GameState, action: Action): Applied => {
  const result = applyAction(blocks, state, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const HIDE: Action = { type: "hide", creatureId: "rogue" };
const from = (blocks: typeof sneaky, state: GameState) => hideOption(blocks, state).enemies.map((c) => c.id);
const hiddenFrom = (state: GameState) => getCreature(state, "rogue").hiddenFrom;
/** Hide with a natural 20, or a 1. */
const hide = (blocks: typeof sneaky, state: GameState, roll = 20): Applied => {
  for (let rng = 0; rng < 2000; rng++) {
    const result = run(blocks, { ...state, rng }, HIDE);
    if (result.events.some((e) => e.type === "hid" && e.roll === roll)) return result;
  }
  throw new Error("No seed gave the wanted roll");
};

// The goblin stands to the right. The thicket is 3 squares below the rogue.
const ROWS = [".........", ".........", ".........", ".*.......", ".*.......", ".........", "........."];
const start = battle({ rogue: [1, 0], g1: [6, 3] }, ROWS);
const inThicket = run(sneaky, start, go("rogue", 1, 3)).state;
// A wall between them, with the rogue just above its shadow.
const WALLED = [".........", ".........", "..#......", "..#......", "..#......", ".........", "........."];
const walled = battle({ rogue: [1, 2], g1: [6, 3] }, WALLED);

describe("Hiding spots", () => {
  const spots = (blocks: typeof sneaky, state: GameState) =>
    legalMoves(blocks, state).filter((move) => isGoodHidingSpot(blocks, state, move)).map(({ pos }) => `${pos.x},${pos.y}`);

  it("are the squares that hide you from at least half of the enemies nearby", () => {
    expect(spots(dodger, walled)).toContain("1,3");
    expect(spots(dodger, patch(walled, "g1", { pos: { x: 8, y: 3 } }))).not.toContain("1,3");
    expect(spots(dodger, walled)).not.toContain("1,0");
    // One of two is half, but one of three isn't.
    const alone = { ...getCreature(walled, "g1"), pos: { x: 1, y: 6 } };
    const joinedBy = (...ids: string[]): GameState => ({ ...walled, creatures: [...walled.creatures, ...ids.map((id, i) => ({ ...alone, id, pos: { x: i, y: 6 } }))] });
    expect(spots(dodger, joinedBy("g2"))).toContain("1,3");
    expect(spots(dodger, joinedBy("g2", "g3"))).not.toContain("1,3");
  });

  it("include thickets only with Cunning Sneak, and are only for the rogue", () => {
    expect([spots(sneaky, start).includes("1,3"), spots(dodger, start).includes("1,3")]).toEqual([true, false]);
    const fighter = battle({ fighter: [1, 2], g1: [6, 3] }, WALLED);
    expect(spots(dodger, fighter)).toEqual([]);
  });
});

it("tells who you stay hidden from after a short move", () => {
  const { state } = hide(dodger, run(dodger, walled, go("rogue", 1, 3)).state);
  // Its next turn, right where it hid.
  const later: GameState = { ...state, creatures: state.creatures.map((c) => (c.id === "rogue" ? { ...getCreature(walled, "rogue"), pos: c.pos, hiddenFrom: c.hiddenFrom } : c)) };
  const stays = (x: number, y: number) =>
    hideOptionAt(dodger, later, legalMoves(dodger, later).find(({ pos }) => pos.x === x && pos.y === y)!).staysHiddenFrom.map(({ id }) => id);
  expect(stays(0, 3)).toEqual(["g1"]);
  expect(stays(1, 0)).toEqual([]); // too far
});

describe("Hide", () => {
  it("needs superior cover without Cunning Sneak, and works after 1 square", () => {
    expect(hideOption(dodger, walled).enemies).toEqual([]);
    const { state } = run(dodger, walled, go("rogue", 1, 3));
    expect(from(dodger, state)).toEqual(["g1"]);
    expect(hiddenFrom(hide(dodger, state).state)).toEqual(["g1"]);
    // A shift is a move too, and a thicket isn't enough.
    expect(from(dodger, run(dodger, walled, go("rogue", 1, 3, "shift")).state)).toEqual(["g1"]);
    expect(from(dodger, run(dodger, start, go("rogue", 1, 3)).state)).toEqual([]);
  });

  it("has -5 after more than 2 squares, except with Cunning Sneak", () => {
    const far = patch(walled, "rogue", { pos: { x: 1, y: 0 } });
    const bonus = (blocks: typeof sneaky, y: number) => hideOption(blocks, run(blocks, far, go("rogue", 1, y)).state).bonus;
    expect(bonus(dodger, 3)).toBe(bonus(dodger, 2) - 5);
    expect(bonus(sneaky, 3)).toBe(bonus(sneaky, 2));
  });

  it("gives up the squares left, and only gets one try", () => {
    const { state } = hide(sneaky, inThicket, 1);
    expect(getCreature(inThicket, "rogue").movementLeft).toBeGreaterThan(0);
    expect(getCreature(state, "rogue")).toMatchObject({ movementLeft: 0, hiddenFrom: [] });
    expect(getCreature(state, "rogue").actions).toEqual(getCreature(inThicket, "rogue").actions);
    expect(applyAction(sneaky, state, HIDE).ok).toBe(false);
  });

  it("has to come right after the move", () => {
    expect(applyAction(sneaky, start, HIDE).ok).toBe(false);
    const switched = run(sneaky, inThicket, { type: "switchWeapon", creatureId: "rogue", weapon: "Hand crossbow" }).state;
    expect(applyAction(sneaky, switched, HIDE).ok).toBe(false);
    const shot = run(sneaky, withBow(inThicket), use("crossbow", "g1", "rogue")).state;
    expect(applyAction(sneaky, shot, HIDE).ok).toBe(false);
    const nextTurn = end(end(inThicket));
    expect(getCreature(nextTurn, "rogue").lastMove).toBeNull();
  });

  it("is only for the rogue", () => {
    const fighter = battle({ fighter: [1, 2], g1: [6, 3] }, WALLED);
    expect(from(dodger, run(dodger, fighter, go("fighter", 1, 3)).state)).toEqual([]);
  });

  it("says what is missing", () => {
    const near = patch(start, "rogue", { pos: { x: 1, y: 1 } });
    expect(hideProblem(sneaky, start)).toEqual({ reason: "notMoved" });
    expect(hideProblem(sneaky, inThicket)).toBeNull();
    expect(hideProblem(sneaky, run(sneaky, near, go("rogue", 1, 3)).state)).toEqual({ reason: "tooClose", distance: 2, needed: 3 });
    expect(hideProblem(sneaky, run(sneaky, start, go("rogue", 4, 0)).state)).toEqual({ reason: "noCover" });
    expect(hideProblem(dodger, run(dodger, start, go("rogue", 1, 3)).state)).toEqual({ reason: "noCover" });
    expect(hideProblem(sneaky, hide(sneaky, inThicket).state)).toEqual({ reason: "hidden" });
  });

  it("works against a blinded enemy in the open", () => {
    const blind = patch(start, "g1", { conditions: [{ type: "blinded", sourceId: "rogue", until: null }] });
    expect(from(dodger, run(dodger, blind, go("rogue", 2, 0)).state)).toEqual(["g1"]);
  });
});

describe("Cunning Sneak", () => {
  it("replaces Artful Dodger", () => {
    expect(rogue.statBlock.features).toMatchObject({ cunningSneak: true });
    expect(rogue.statBlock.features?.artfulDodger).toBeUndefined();
    expect(heroes.rogue.statBlock.features).toMatchObject({ artfulDodger: 4 });
  });

  it("hides in a thicket after ending 3 squares away, even one square at a time", () => {
    expect(from(sneaky, inThicket)).toEqual(["g1"]);
    let state = start;
    for (const y of [1, 2, 3]) state = run(sneaky, state, go("rogue", 1, y)).state;
    expect(from(sneaky, state)).toEqual(["g1"]);
    expect(from(sneaky, run(sneaky, patch(start, "rogue", { pos: { x: 1, y: 1 } }), go("rogue", 1, 3)).state)).toEqual([]);
    expect(from(sneaky, run(sneaky, start, go("rogue", 4, 0)).state)).toEqual([]);
  });

  it("can be planned before moving", () => {
    const at = (x: number, y: number) =>
      hideOptionAt(sneaky, start, legalMoves(sneaky, start).find(({ pos }) => pos.x === x && pos.y === y)!).enemies.map((c) => c.id);
    expect(at(1, 3)).toEqual(["g1"]);
    expect(at(4, 0)).toEqual([]);
  });
});

describe("Being hidden", () => {
  const hidden = hide(sneaky, inThicket).state;

  it("gives combat advantage, and makes the rogue hard to attack", () => {
    const [hero, goblin] = [getCreature(hidden, "rogue"), getCreature(hidden, "g1")];
    const crossbow = rogue.statBlock.powers.filter(isAttack).find((p) => p.id === "crossbow")!;
    expect(attackBonus(sneaky, hidden, hero, crossbow, goblin, "normal").advantage).toBe("hidden");
    // Instead of the thicket's -2, not on top of it.
    const { bonuses } = attackBonus(sneaky, hidden, goblin, basicAttack(sneaky, goblin)!, hero, "normal");
    expect(bonuses.map(({ label, value }) => [label, value])).toEqual([["a hidden target", -5]]);
    const close = patch(hidden, "g1", { pos: { x: 2, y: 3 } });
    expect(opportunityAttackers(sneaky, close, hero, hero.pos)).toEqual([]);
    expect(opportunityAttackers(sneaky, patch(close, "rogue", { hiddenFrom: [] }), { ...hero, hiddenFrom: [] }, hero.pos)).toHaveLength(1);
  });

  it("ends after attacking, which still gets the advantage", () => {
    const { state, events } = run(sneaky, withBow(patch(hidden, "g1", { hasActed: true })), use("crossbow", "g1", "rogue"));
    expect(events.find((e) => e.type === "attackRolled")).toMatchObject({ advantage: "hidden" });
    expect(events).toContainEqual({ type: "spotted", creatureId: "rogue", by: ["g1"], because: "attacked" });
    expect(hiddenFrom(state)).toEqual([]);
  });

  it("lasts through a short move out of clear view, but not into the open", () => {
    const again = patch(hidden, "rogue", { actions: { standard: true, move: true, minor: true } });
    expect(hiddenFrom(run(sneaky, again, go("rogue", 1, 4)).state)).toEqual(["g1"]);
    expect(run(sneaky, again, go("rogue", 2, 3)).events).toContainEqual({ type: "spotted", creatureId: "rogue", by: ["g1"] });
  });

  it("ends after more than 2 squares, but any cover is enough to hide again", () => {
    const rows = [...ROWS.slice(0, 5), ".*.......", ".*......."];
    const again = patch(battle({ rogue: [1, 3], g1: [6, 3] }, rows), "rogue", { hiddenFrom: ["g1"] });
    const { state, events } = run(dodger, again, go("rogue", 1, 6));
    expect(events).toContainEqual({ type: "spotted", creatureId: "rogue", by: ["g1"], because: "moved" });
    expect(hiddenFrom(state)).toEqual([]);
    expect(from(dodger, state)).toEqual(["g1"]);
  });
});
