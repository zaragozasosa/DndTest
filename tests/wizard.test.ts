import { expect, it } from "vitest";
import { heroes } from "./testParty";
import { statBlocks } from "./testParty";
import { applyAction } from "../src/rules/combat/engine";
import { legalBlasts, slideSquares } from "../src/rules/combat/legal";
import { getCreature } from "../src/rules/creatures";
import type { Action, GameState } from "../src/rules/types";
import { act, attacks, battle, end, go, patch, posOf, until, use, type Applied } from "./testBattle";

const cast = (powerId: string, targetId: string, x: number, y: number): Action => use(powerId, targetId, "wizard", { x, y });
const allHit = ({ events }: Applied) => attacks(events).every((e) => e.outcome === "hit");
const allMiss = ({ events }: Applied) => attacks(events).every((e) => e.outcome === "miss");
const tough = (state: GameState, ...ids: string[]) => ids.reduce((s, id) => patch(s, id, { hp: 500 }), state);
const hpOf = (state: GameState, id: string) => getCreature(state, id).hp;

it("has the numbers his choices give him", () => {
  expect(heroes.wizard.statBlock).toMatchObject({
    maxHp: 23, speed: 6, initiativeMod: 3, defenses: { ac: 17, fortitude: 11, reflex: 14, will: 15 },
  });
});

it("Freezing Burst hits allies too, then lets you slide everyone it hit", () => {
  const start = tough(battle({ wizard: [0, 3], g1: [5, 3], fighter: [6, 3], g2: [8, 6] }), "g1", "fighter");
  const { state, events } = until(start, cast("freezing-burst", "g1", 5, 3), allHit);
  expect(attacks(events).map((e) => e.targetId)).toEqual(["g1", "fighter"]);
  expect(state.slides).toEqual(["g1", "fighter"]);
  const slid = act(state, { type: "slide", creatureId: "wizard", targetId: "g1", to: { x: 4, y: 2 } }).state;
  expect([posOf(slid, "g1"), slid.slides]).toEqual([{ x: 4, y: 2 }, ["fighter"]]);
  expect(act(slid, { type: "slide", creatureId: "wizard", targetId: "fighter" }).state.slides).toEqual([]);
  // Doing something else gives up the rest.
  expect(act(slid, go("wizard", 0, 2)).state.slides).toEqual([]);
  expect(slideSquares(state, getCreature(state, "g1")).some(({ pos }) => pos.x === 6 && pos.y === 3)).toBe(false);
});

it("areas need a clear line to their center, and spread from there", () => {
  const start = battle({ wizard: [0, 1], g1: [4, 0] }, ["..#..", ".....", "..#.."]);
  const power = statBlocks.wizard.powers.find((p) => p.id === "freezing-burst")!;
  const centers = legalBlasts(statBlocks, start, power).map(({ center }) => center);
  expect(centers).toContainEqual({ x: 3, y: 1 });
  expect(centers.some(({ x }) => x === 2)).toBe(false);
});

it("areas provoke, but Fey Step doesn't", () => {
  const start = tough(battle({ wizard: [3, 3], g1: [4, 3] }), "wizard", "g1");
  expect(attacks(act(start, cast("fountain-of-flame", "g1", 5, 3)).events)[0]).toMatchObject({ creatureId: "g1", kind: "opportunity" });
  const { state, events } = act(start, cast("fey-step", "wizard", 0, 0));
  expect([posOf(state, "wizard"), attacks(events)]).toEqual([{ x: 0, y: 0 }, []]);
  expect(getCreature(state, "wizard").actions).toEqual({ standard: true, move: false, minor: true });
  expect(applyAction(statBlocks, start, cast("fey-step", "wizard", 3, 9)).ok).toBe(false);
});

it("Arc Lightning attacks one or two enemies", () => {
  const start = battle({ wizard: [0, 0], g1: [5, 3], g2: [8, 6] });
  const both = act(start, { type: "usePower", creatureId: "wizard", powerId: "arc-lightning", targetId: "g1", alsoTargetId: "g2" });
  expect(attacks(both.events).map((e) => e.targetId)).toEqual(["g1", "g2"]);
  expect(attacks(act(start, use("arc-lightning", "g1", "wizard")).events)).toHaveLength(1);
  expect(applyAction(statBlocks, start, { ...use("arc-lightning", "g1", "wizard"), alsoTargetId: "g1" } as Action).ok).toBe(false);
});

it("Fountain of Flame keeps burning enemies, once per turn, and spares allies", () => {
  const start = tough(battle({ wizard: [0, 3], g1: [5, 3], fighter: [8, 0], g2: [8, 6] }), "g1", "g2");
  const lit = until(start, cast("fountain-of-flame", "g1", 5, 3), allMiss).state;
  const hp = hpOf(lit, "g1");
  // Leaving and coming back only counts once, and so does ending the turn there.
  let turn = act(act(end(lit), go("g1", 5, 1)).state, go("g1", 5, 2)).state;
  expect(hpOf(turn, "g1")).toBe(hp - 5);
  turn = end(turn);
  expect(hpOf(turn, "g1")).toBe(hp - 5);
  // The fighter walks through unharmed, and g1 burns again for staying.
  const walked = act(turn, go("fighter", 6, 2));
  expect(walked.events.some((e) => e.type === "zoneHurt")).toBe(false);
  let state = end(end(end(walked.state)));
  state = end(state);
  expect(hpOf(state, "g1")).toBe(hp - 10);
});

it("Grasping Shadows slows whoever walks in, partway through the move, until your next turn ends", () => {
  const start = tough(battle({ wizard: [0, 0], g1: [6, 0], g2: [6, 6] }, Array(7).fill(".........")), "g1", "g2");
  const cast1 = until(start, cast("grasping-shadows", "g1", 6, 1), allMiss).state;
  expect(cast1.zones).toHaveLength(1);
  const g2 = end(end(cast1));
  const { state, events } = act(g2, go("g2", 6, 2));
  expect(hpOf(state, "g2")).toBe(496);
  expect(getCreature(state, "g2")).toMatchObject({ movementLeft: 0, conditions: [{ type: "slowed" }] });
  expect(events.some((e) => e.type === "zoneHurt")).toBe(true);
  const next = end(state);
  expect(next.zones).toHaveLength(1);
  expect(end(next).zones).toHaveLength(0);
});

it("pushing someone into a zone hurts them, and can win the battle", () => {
  const start = patch(battle({ fighter: [3, 3], g1: [4, 3] }), "g1", { hp: 500 });
  const zone = { id: "z", name: "Fire", element: "fire" as const, sourceId: "wizard", team: "heroes" as const, squares: [{ x: 5, y: 3 }], damage: 999, until: null, hurt: [] };
  const { events } = until({ ...start, zones: [zone] }, use("tide-of-iron", "g1"), allHit);
  expect(events.filter((e) => e.type === "battleEnded")).toHaveLength(1);
});
