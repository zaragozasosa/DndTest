import { describe, expect, it } from "vitest";
import { battles } from "../src/data/battles";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { searchable } from "../src/rules/combat/hiding";
import { legalTargets, opportunityAttackers } from "../src/rules/combat/legal";
import { activeCreature, getCreature, getStatBlock } from "../src/rules/creatures";
import { terrainAt } from "../src/rules/grid";
import type { GameEvent, GameState, Offer, Pos } from "../src/rules/types";
import { act, battle, go, patch, until, use } from "./testBattle";
import { statBlocks } from "./testParty";

const ROWS = [".........", ".........", ".........", ".**......", ".**......", ".........", "........."];
/** The rogue is hidden in the thicket from everyone, unless it says otherwise. */
const hidden = (state: GameState, total = 15, pos: Pos = getCreature(state, "rogue").pos): GameState => patch(state, "rogue", {
  hiddenFrom: state.creatures.filter((c) => c.team === "monsters").map(({ id }) => id), hiding: { total, pos },
});
const canAttack = (state: GameState, powerId: string) => {
  const { powers } = getStatBlock(statBlocks, activeCreature(state).statBlockId);
  return legalTargets(statBlocks, state, powers.find(({ id }) => id === powerId)!).map(({ id }) => id);
};
const search = { type: "search", creatureId: "brute", targetId: "rogue" } as const;
const blade = "maul";
const close = hidden(battle({ brute: [3, 3], rogue: [2, 3], fighter: [8, 0] }, ROWS));
const noMinor = (state: GameState, id = "brute") => patch(state, id, { actions: { standard: true, move: true, minor: false } });
/** Play the active monster's whole turn. */
const playTurn = (state: GameState): GameEvent[] => {
  const { id } = activeCreature(state);
  const events: GameEvent[] = [];
  while (activeCreature(state).id === id) {
    const result = act(state, chooseAction(statBlocks, state));
    events.push(...result.events);
    state = result.state;
  }
  return events;
};

describe("A rogue hidden in a thicket", () => {
  it("can't be targeted, even from the next square", () => {
    expect(canAttack(close, blade)).toEqual([]);
    expect(canAttack(patch(close, "rogue", { hiddenFrom: [] }), blade)).toEqual(["rogue"]);
  });

  it("can still be targeted behind a wall's corner, where nobody has to search", () => {
    const open = hidden(battle({ brute: [3, 3], rogue: [3, 2] }, ROWS));
    expect(canAttack(open, blade)).toEqual(["rogue"]);
    expect(searchable(open, activeCreature(open))).toEqual([]);
  });

  it("is found by a Perception check that beats the Stealth check, by that enemy only", () => {
    const two = hidden(battle({ brute: [3, 3], rogue: [2, 3], g1: [3, 4] }, ROWS));
    const found = until(two, search, ({ events }) => events.some((e) => e.type === "searched" && e.total === 16));
    expect(getCreature(found.state, "rogue").hiddenFrom).toEqual(["g1"]);
    expect(activeCreature(found.state).actions.minor).toBe(false);
    expect(canAttack(found.state, blade)).toEqual(["rogue"]);
    const missed = until(two, search, ({ events }) => events.some((e) => e.type === "searched" && e.total === 15));
    expect(getCreature(missed.state, "rogue").hiddenFrom).toEqual(["brute", "g1"]);
    expect(applyAction(statBlocks, missed.state, search).ok).toBe(false);
  });

  it("chooses whether to make an opportunity attack, once per turn", () => {
    const brute = getCreature(close, "brute");
    expect(opportunityAttackers(statBlocks, close, brute, brute.pos)).toEqual([]); // the brute doesn't know
    // Past the rogue, leaving more than one square next to it.
    const walk = (state: GameState, answer: boolean) => {
      const offers: Offer[] = [];
      const result = applyAction(statBlocks, state, go("brute", 3, 6), (offer) => { offers.push(offer); return offer.type === "opportunity" && answer; });
      if (!result.ok) throw new Error(result.reason);
      return { ...result, offers };
    };
    const quiet = walk(close, false);
    expect(quiet.offers).toEqual([{ type: "opportunity", creatureId: "rogue", targetId: "brute", powerId: expect.any(String) }]);
    expect(quiet.events.map(({ type }) => type)).toEqual(["moved"]);
    expect(getCreature(quiet.state, "rogue").hiddenFrom).toEqual(["brute"]);
    const loud = walk(close, true);
    expect(loud.events).toContainEqual(expect.objectContaining({ type: "attackRolled", creatureId: "rogue", kind: "opportunity", advantage: "hidden" }));
    expect(getCreature(loud.state, "rogue").hiddenFrom).toEqual([]);
    // Nobody asks a rogue who isn't hidden.
    const seen = walk(patch(close, "rogue", { hiddenFrom: [] }), false);
    expect(seen.offers.filter(({ type }) => type === "opportunity")).toEqual([]);
    expect(seen.events.some(({ type }) => type === "attackRolled")).toBe(true);
  });

  it("can use Sneak Attack for that, and again on its own turn", () => {
    for (let rng = 0; rng < 200; rng++) {
      const result = applyAction(statBlocks, { ...close, rng }, go("brute", 3, 6), () => true);
      if (!result.ok || !result.events.some((e) => e.type === "damaged" && e.sneakAttack > 0)) continue;
      expect(getCreature(result.state, "rogue").sneakAttackUsed).toBe(true);
      const next = act(result.state, { type: "endTurn", creatureId: "brute" }).state;
      expect(activeCreature(next)).toMatchObject({ id: "rogue", sneakAttackUsed: false });
      return;
    }
    throw new Error("It never hit");
  });

  it("is found by whoever walks into it, which ends their move", () => {
    const { state, events } = act(close, go("brute", 2, 3));
    expect(events).toContainEqual({ type: "spotted", creatureId: "rogue", by: ["brute"], because: "bumped" });
    expect(getCreature(state, "brute")).toMatchObject({ pos: { x: 3, y: 3 }, movementLeft: 0 });
    expect(canAttack(state, blade)).toEqual(["rogue"]);
  });
});

describe("Monsters", () => {
  it("search first, if they could attack the rogue this turn", () => {
    expect(chooseAction(statBlocks, close)).toEqual(search);
    const far = hidden(battle({ brute: [8, 3], rogue: [1, 3], fighter: [8, 4] }, [...ROWS.map((row) => `${row}........`)]));
    expect(chooseAction(statBlocks, patch(far, "brute", { pos: { x: 16, y: 3 } })).type).not.toBe("search");
  });

  it("attack someone else when they find nothing", () => {
    const state = noMinor(hidden(battle({ brute: [3, 3], rogue: [2, 3], fighter: [4, 3] }, ROWS)));
    expect(chooseAction(statBlocks, state)).toMatchObject({ type: "usePower", targetId: "fighter" });
  });

  it("walk to where the rogue hid, with nobody else to attack", () => {
    const events = playTurn(noMinor(hidden(battle({ brute: [7, 3], rogue: [2, 3] }, ROWS))));
    expect(events).toContainEqual({ type: "spotted", creatureId: "rogue", by: ["brute"], because: "bumped" });
    // It doesn't know that the rogue has moved.
    const moved = noMinor(hidden(battle({ brute: [7, 3], rogue: [1, 4] }, ROWS), 15, { x: 2, y: 3 }));
    expect(chooseAction(statBlocks, moved)).toMatchObject({ type: "move", to: { x: 2, y: 3 } });
  });

  it("aim areas at where the rogue hid, and can miss", () => {
    const rows = ROWS.map((row) => `${row}....`);
    const rogueAt = (x: number, y: number) => noMinor(hidden(battle({ necromancer: [10, 3], rogue: [x, y] }, rows), 15, { x: 2, y: 3 }), "necromancer");
    const ground = (state: GameState) => act(state, use("grave-ground", "rogue", "necromancer", { x: 2, y: 3 })).events;
    expect(ground(rogueAt(2, 3)).some((e) => e.type === "attackRolled" && e.targetId === "rogue")).toBe(true);
    const gone = patch(rogueAt(1, 4), "rogue", { hiding: { total: 15, pos: { x: 3, y: 3 } } });
    const action = chooseAction(statBlocks, gone);
    expect(action).toMatchObject({ type: "usePower", powerId: "grave-ground", targetId: "rogue" });
    const wide = act(gone, use("grave-ground", "rogue", "necromancer", { x: 4, y: 3 })).events;
    expect(wide).toContainEqual({ type: "hitNobody", creatureId: "necromancer", powerId: "grave-ground" });
    // Nobody tells it where the rogue is now.
    expect(applyAction(statBlocks, gone, use("grave-ground", "rogue", "necromancer", { x: 1, y: 5 })).ok).toBe(false);
  });
});

it("has a thicket in the crypt that one Grave Ground can't cover", () => {
  const { map } = battles.find(({ id }) => id === "crypt")!;
  const squares = map.tiles.flatMap((tile, i) => (tile === "thicket" ? [{ x: i % map.width, y: Math.floor(i / map.width) }] : []));
  expect(squares).toHaveLength(8);
  expect(Math.max(...squares.map(({ x }) => x)) - Math.min(...squares.map(({ x }) => x))).toBe(3);
  expect(terrainAt(map, { x: 14, y: 13 })).toBe("floor");
});
