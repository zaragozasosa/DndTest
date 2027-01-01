import { describe, expect, it } from "vitest";
import { firstMap, firstSpawns } from "../src/data/battles/firstBattle";
import { statBlocks as gameStatBlocks } from "./testParty";
import { activeCreature, getCreature, getWinner, isBloodied } from "../src/rules/creatures";
import { maxDice, rollDice, rollDie } from "../src/rules/dice";
import { attackOutcome } from "../src/rules/combat/attacks";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, legalShifts, legalTargets } from "../src/rules/combat/legal";
import { startBattle } from "../src/rules/combat/turns";
import { distance, hasLineOfEffect, parseMap, reachableSquares } from "../src/rules/grid";
import type {
  Action, ActionResult, AttackOutcome, GameEvent, GameState, Power, Spawn, StatBlock, StatBlocks,
} from "../src/rules/types";

// Test-only creatures, so changing the game's balance doesn't break the rules tests.
const sword: Power = {
  id: "sword", name: "Sword", action: "standard", basic: true, target: { type: "melee", reach: 1 },
  attack: { bonus: 5, vs: "ac" }, hit: [{ type: "damage", dice: "1d8", bonus: 3 }],
};
const bow: Power = {
  id: "bow", name: "Bow", action: "standard", target: { type: "ranged", range: 4 },
  attack: { bonus: 5, vs: "reflex" }, hit: [{ type: "damage", dice: "1d6", bonus: 0 }],
};
const block = (over: Partial<StatBlock>): StatBlock => ({
  id: "test", name: "Test", level: 1, maxHp: 20, speed: 5, initiativeMod: 0, powers: [sword, bow],
  defenses: { ac: 15, fortitude: 13, reflex: 12, will: 11 }, ...over,
});
const statBlocks: StatBlocks = {
  hero: block({ id: "hero", initiativeMod: 100 }),
  goblin: block({ id: "goblin" }),
};

const hero = (over: Partial<Spawn> = {}): Spawn => ({
  id: "hero", name: "Hero", statBlockId: "hero", team: "heroes", pos: { x: 0, y: 0 }, ...over,
});
const goblin = (over: Partial<Spawn> = {}): Spawn => ({
  id: "goblin", name: "Goblin", statBlockId: "goblin", team: "monsters", pos: { x: 1, y: 0 }, ...over,
});

const battle = (rows: string[], spawns: Spawn[]): GameState =>
  startBattle(statBlocks, parseMap(rows), spawns, 1).state;

const costTo = (state: GameState, x: number, y: number, speed = 5): number | undefined =>
  reachableSquares(state, activeCreature(state), speed).find((s) => s.pos.x === x && s.pos.y === y)?.cost;

function mustApply(state: GameState, action: Action): Extract<ActionResult, { ok: true }> {
  const result = applyAction(statBlocks, state, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

const withHp = (state: GameState, id: string, hp: number): GameState => ({
  ...state, creatures: state.creatures.map((c) => (c.id === id ? { ...c, hp } : c)),
});

const swing: Action = { type: "usePower", creatureId: "hero", powerId: "sword", targetId: "goblin" };

const findEvent = <T extends GameEvent["type"]>(events: GameEvent[], type: T) =>
  events.find((e): e is Extract<GameEvent, { type: T }> => e.type === type);

/** Try seeds until the hero's sword attack has the wanted outcome. */
function swingUntil(state: GameState, outcome: AttackOutcome) {
  for (let rng = 0; rng < 1000; rng++) {
    const result = mustApply({ ...state, rng }, swing);
    if (findEvent(result.events, "attackRolled")!.outcome === outcome) return result;
  }
  throw new Error(`No seed gave a ${outcome}`);
}

describe("dice", () => {
  it("repeats the same rolls for the same seed and stays in range", () => {
    const rollMany = (seed: number) => {
      let rng = seed;
      return Array.from({ length: 1000 }, () => {
        const roll = rollDie(rng, 20);
        rng = roll.rng;
        return roll.result;
      });
    };
    expect(rollMany(42)).toEqual(rollMany(42));
    expect(rollMany(42)).not.toEqual(rollMany(43));
    expect(new Set(rollMany(42))).toEqual(new Set(Array.from({ length: 20 }, (_, i) => i + 1)));
  });

  it("adds up several dice", () => {
    const totals = new Set(Array.from({ length: 2000 }, (_, seed) => rollDice(seed, "2d6").result));
    expect([Math.min(...totals), Math.max(...totals), totals.size]).toEqual([2, 12, 11]);
    expect(maxDice("2d6")).toBe(12);
  });
});

describe("movement", () => {
  it("counts diagonals as 1 square", () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 2 })).toBe(3);
    expect(costTo(battle(["....", "....", "....", "...."], [hero()]), 3, 3)).toBe(3);
  });

  it("stops at the creature's speed", () => {
    const state = battle(["......."], [hero()]);
    expect(costTo(state, 5, 0)).toBe(5);
    expect(costTo(state, 6, 0)).toBeUndefined();
  });

  it("charges 2 squares for difficult terrain", () => {
    expect(costTo(battle([".~."], [hero()]), 2, 0)).toBe(3);
  });

  it("does not cut across wall corners", () => {
    expect(costTo(battle([".#", ".."], [hero()]), 1, 1)).toBe(2);
  });

  it("passes through allies but can't end on them", () => {
    const state = battle(["..."], [hero(), hero({ id: "ally", pos: { x: 1, y: 0 } })]);
    expect(costTo(state, 1, 0)).toBeUndefined();
    expect(costTo(state, 2, 0)).toBe(2);
  });

  it("can't pass through enemies until they are defeated", () => {
    const state = battle(["..."], [hero(), goblin()]);
    expect(costTo(state, 2, 0)).toBeUndefined();
    expect(costTo(withHp(state, "goblin", 0), 1, 0)).toBe(1);
  });
});

describe("line of effect", () => {
  const sees = (rows: string[], from: [number, number], to: [number, number]) => {
    const map = parseMap(rows);
    const [a, b] = [{ x: from[0], y: from[1] }, { x: to[0], y: to[1] }];
    const result = hasLineOfEffect(map, a, b);
    expect(hasLineOfEffect(map, b, a)).toBe(result); // must work the same both ways
    return result;
  };

  it("is blocked by a wall in between", () => {
    expect(sees(["...", ".#.", "..."], [0, 1], [2, 1])).toBe(false);
  });

  it("is open along a corridor and past a wall to the side", () => {
    expect(sees(["#####", ".....", "#####"], [0, 1], [4, 1])).toBe(true);
    expect(sees(["....", ".#..", "...."], [0, 0], [3, 1])).toBe(true);
  });

  it("reaches around one corner, but not between two walls that meet", () => {
    expect(sees([".#", ".."], [0, 0], [1, 1])).toBe(true);
    expect(sees([".#", "#."], [0, 0], [1, 1])).toBe(false);
  });
});

describe("attacks", () => {
  const adjacent = () => battle(["......"], [hero(), goblin()]);

  it("decides misses, hits and criticals", () => {
    expect(attackOutcome(10, 15, 15)).toBe("hit");
    expect(attackOutcome(9, 14, 15)).toBe("miss");
    expect(attackOutcome(1, 50, 15)).toBe("miss");
    expect(attackOutcome(20, 25, 15)).toBe("critical");
    expect(attackOutcome(20, 25, 30)).toBe("hit"); // a 20 always hits, but isn't always a critical
  });

  it("uses the standard action and the right defense", () => {
    const { state, events } = mustApply(adjacent(), swing);
    const attack = findEvent(events, "attackRolled")!;
    expect(attack.total).toBe(attack.roll + 5);
    expect([attack.vs, attack.defense]).toEqual(["ac", 15]);
    expect(activeCreature(state).actions).toEqual({ standard: false, move: true, minor: true });
    expect(applyAction(statBlocks, state, swing).ok).toBe(false);
  });

  it("deals damage on a hit, maximum damage on a critical, and none on a miss", () => {
    const hit = swingUntil(adjacent(), "hit");
    const { amount, hp } = findEvent(hit.events, "damaged")!;
    expect(amount).toBeGreaterThanOrEqual(4);
    expect(amount).toBeLessThanOrEqual(11);
    expect(hp).toBe(20 - amount);
    expect(getCreature(hit.state, "goblin").hp).toBe(hp);

    expect(findEvent(swingUntil(adjacent(), "critical").events, "damaged")!.amount).toBe(11);
    expect(getCreature(swingUntil(adjacent(), "miss").state, "goblin").hp).toBe(20);
  });

  it("only targets living enemies in range with a clear line", () => {
    const ids = (state: GameState, power: Power) => legalTargets(statBlocks, state, power).map((c) => c.id);
    const spawns = [
      hero(),
      hero({ id: "ally", pos: { x: 0, y: 1 } }),
      goblin({ id: "near", pos: { x: 1, y: 1 } }),
      goblin({ id: "mid", pos: { x: 4, y: 0 } }),
      goblin({ id: "far", pos: { x: 5, y: 0 } }),
    ];
    const state = battle(["......", "......"], spawns);
    expect(ids(state, sword)).toEqual(["near"]);
    expect(ids(state, bow)).toEqual(["near", "mid"]);
    expect(ids(withHp(state, "near", 0), bow)).toEqual(["mid"]);
    expect(ids(battle(["..#...", "..#..."], spawns), bow)).toEqual(["near"]);
  });

  it("marks creatures bloodied at half HP", () => {
    const check = (hp: number) => isBloodied(statBlocks, getCreature(withHp(adjacent(), "goblin", hp), "goblin"));
    expect([check(11), check(10), check(1), check(0)]).toEqual([false, true, true, false]);
  });

  it("ends the battle when one side is defeated", () => {
    const { state, events } = swingUntil(withHp(adjacent(), "goblin", 1), "hit");
    expect(events.map((e) => e.type)).toEqual(["attackRolled", "damaged", "defeated", "battleEnded"]);
    expect(getCreature(state, "goblin").hp).toBe(0);
    expect(getWinner(state)).toBe("heroes");
    expect(legalMoves(statBlocks, state)).toEqual([]);
    expect(applyAction(statBlocks, state, { type: "endTurn", creatureId: "hero" }).ok).toBe(false);
  });
});

describe("opportunity attacks", () => {
  const eventTypes = (events: GameEvent[]) => events.map((e) => e.type);
  const opportunities = (events: GameEvent[]) => events.filter((e) => e.type === "attackRolled" && e.kind === "opportunity");
  const moveTo = (x: number, y: number, type: "move" | "shift" = "move"): Action => ({ type, creatureId: "hero", to: { x, y } });
  /** The hero at (1,0) with a goblin beside it at (0,0), in a corridor. */
  const cornered = () => battle(["......."], [hero({ pos: { x: 1, y: 0 } }), goblin({ pos: { x: 0, y: 0 } })]);

  /** Try seeds until the predicate accepts the result. */
  function tryUntil(state: GameState, action: Action, accept: (events: GameEvent[]) => boolean) {
    for (let rng = 0; rng < 1000; rng++) {
      const result = mustApply({ ...state, rng }, action);
      if (accept(result.events)) return result;
    }
    throw new Error("No seed gave the wanted result");
  }

  it("come before the mover leaves, and the move carries on", () => {
    const { state, events } = tryUntil(cornered(), moveTo(4, 0), (e) => eventTypes(e).includes("damaged"));
    expect(eventTypes(events)).toEqual(["attackRolled", "damaged", "moved"]);
    expect(events[0]).toMatchObject({ creatureId: "goblin", targetId: "hero", powerId: "sword", kind: "opportunity" });
    expect(getCreature(state, "hero").pos).toEqual({ x: 4, y: 0 });
    expect(getCreature(state, "hero").hp).toBeLessThan(20);
  });

  it("interrupt a move partway through", () => {
    // Walls force the hero past the goblin, which sits in an alcove at (3,1).
    const rows = [".......", "###.###"];
    const start = battle(rows, [hero(), goblin({ pos: { x: 3, y: 1 } })]);
    const { events } = tryUntil(start, moveTo(5, 0), () => true);
    const walks = events.filter((e) => e.type === "moved");
    // The first square next to the goblin is (2,0), so that's where the hero is stopped.
    expect(walks.map((w) => w.path.map((p) => p.x))).toEqual([[1, 2], [3, 4, 5]]);
    expect(walks.map((w) => w.continued)).toEqual([false, true]);
    expect(opportunities(events)).toHaveLength(1);
  });

  it("stop a defeated mover where it stood and end its turn", () => {
    const { state, events } = tryUntil(
      withHp(battle(["......."], [hero({ pos: { x: 1, y: 0 } }), hero({ id: "ally", pos: { x: 6, y: 0 } }), goblin({ pos: { x: 0, y: 0 } })]), "hero", 1),
      moveTo(4, 0),
      (e) => eventTypes(e).includes("defeated"),
    );
    expect(eventTypes(events)).toEqual(["attackRolled", "damaged", "defeated", "deathSave", "turnStarted"]);
    expect(getCreature(state, "hero").pos).toEqual({ x: 1, y: 0 });
    expect(activeCreature(state).id).not.toBe("hero");
  });

  it("end the battle if the last hero falls, without starting another turn", () => {
    const { events } = tryUntil(withHp(cornered(), "hero", 1), moveTo(4, 0), (e) => eventTypes(e).includes("defeated"));
    expect(eventTypes(events)).toEqual(["attackRolled", "damaged", "defeated", "battleEnded"]);
  });

  it("happen once per enemy per turn, and come back next turn", () => {
    let { state } = tryUntil(cornered(), moveTo(2, 0), () => true);
    expect(getCreature(state, "goblin").opportunityUsed).toBe(true);
    ({ state } = mustApply(state, { type: "endTurn", creatureId: "hero" }));
    expect(getCreature(state, "goblin").opportunityUsed).toBe(false);

    // Two moves in one turn, both leaving squares next to the same goblin.
    const open = battle([".....", ".....", "....."], [hero({ pos: { x: 1, y: 0 } }), goblin({ pos: { x: 1, y: 1 } })]);
    const first = mustApply(open, moveTo(2, 0));
    const second = mustApply(first.state, moveTo(4, 0));
    expect(opportunities(first.events)).toHaveLength(1);
    expect(opportunities(second.events)).toHaveLength(0);
  });

  it("are avoided by shifting 1 square, but not into difficult terrain", () => {
    const { state, events } = mustApply(cornered(), moveTo(2, 0, "shift"));
    expect(eventTypes(events)).toEqual(["moved"]);
    expect(activeCreature(state).actions.move).toBe(false);
    expect(applyAction(statBlocks, cornered(), moveTo(3, 0, "shift")).ok).toBe(false);
    expect(legalShifts(battle([".~"], [hero()]))).toEqual([]);
  });

  it("answer ranged attacks made next to an enemy, but not melee attacks", () => {
    const shoot: Action = { type: "usePower", creatureId: "hero", powerId: "bow", targetId: "goblin" };
    const shot = mustApply(cornered(), shoot).events.filter((e) => e.type === "attackRolled");
    expect(shot.map((e) => [e.creatureId, e.kind])).toEqual([["goblin", "opportunity"], ["hero", "normal"]]);
    expect(opportunities(mustApply(cornered(), swing).events)).toHaveLength(0);

    // Defeated before the shot: no shot.
    const { events } = tryUntil(withHp(cornered(), "hero", 1), shoot, (e) => eventTypes(e).includes("defeated"));
    expect(events.some((e) => e.type === "attackRolled" && e.creatureId === "hero")).toBe(false);
  });

  it("are avoided by the chosen path when there is a way around", () => {
    // The straight line from (0,1) to (4,1) runs next to the goblin at (2,0); the bottom row doesn't.
    const start = battle([".....", ".....", "....."], [hero({ pos: { x: 0, y: 1 } }), goblin({ pos: { x: 2, y: 0 } })]);
    const route = legalMoves(statBlocks, start).find((m) => m.pos.x === 4 && m.pos.y === 1)!;
    expect(route.provokes).toEqual([]);
    expect(route.cost).toBe(4);
    expect(opportunities(mustApply(start, moveTo(4, 1)).events)).toHaveLength(0);
  });
});

describe("turns", () => {
  const twoSides = () => battle(["........"], [goblin({ pos: { x: 7, y: 0 } }), hero()]);

  it("orders creatures by initiative and starts them at full HP", () => {
    expect(twoSides().turnOrder).toEqual(["hero", "goblin"]);
    expect(twoSides().creatures.map((c) => c.hp)).toEqual([20, 20]);
  });

  it("spends the move action, then the standard, then allows no more moves", () => {
    let { state } = mustApply(twoSides(), { type: "move", creatureId: "hero", to: { x: 1, y: 0 } });
    expect(activeCreature(state).actions).toEqual({ standard: true, move: false, minor: true });
    ({ state } = mustApply(state, { type: "move", creatureId: "hero", to: { x: 6, y: 0 }, newMove: true }));
    expect(activeCreature(state).actions).toEqual({ standard: false, move: false, minor: true });
    expect(legalMoves(statBlocks, state)).toEqual([]);
    expect(applyAction(statBlocks, state, { type: "move", creatureId: "hero", to: { x: 3, y: 0 } }).ok).toBe(false);
  });

  it("rejects unreachable squares and acting out of turn", () => {
    const state = twoSides();
    expect(applyAction(statBlocks, state, { type: "move", creatureId: "hero", to: { x: 6, y: 0 } }).ok).toBe(false);
    expect(applyAction(statBlocks, state, { type: "endTurn", creatureId: "goblin" }).ok).toBe(false);
  });

  it("restores actions and counts rounds as turns pass", () => {
    let { state } = mustApply(twoSides(), { type: "move", creatureId: "hero", to: { x: 1, y: 0 } });
    ({ state } = mustApply(state, { type: "endTurn", creatureId: "hero" }));
    expect([activeCreature(state).id, state.round]).toEqual(["goblin", 1]);
    ({ state } = mustApply(state, { type: "endTurn", creatureId: "goblin" }));
    expect([activeCreature(state).id, state.round]).toEqual(["hero", 2]);
    expect(activeCreature(state).actions).toEqual({ standard: true, move: true, minor: true });
  });

  it("skips defeated creatures", () => {
    const start = battle(["........"], [hero(), goblin(), goblin({ id: "other", pos: { x: 7, y: 0 } })]);
    const skipped = start.turnOrder[1];
    const { state } = mustApply(withHp(start, skipped, 0), { type: "endTurn", creatureId: "hero" });
    expect(activeCreature(state).id).toBe(start.turnOrder[2]);
  });

  it("never modifies the state it is given, and state survives JSON", () => {
    const state = battle(["......"], [hero(), goblin()]);
    const before = JSON.stringify(state);
    const next = swingUntil(state, "hit").state;
    expect(JSON.stringify(state)).toBe(before);
    expect(JSON.parse(JSON.stringify(next))).toEqual(next);
  });
});

describe("game data", () => {
  it("starts the first battle with everyone on open, separate squares", () => {
    const { state } = startBattle(gameStatBlocks, firstMap, firstSpawns, 1);
    const squares = state.creatures.map((c) => `${c.pos.x},${c.pos.y}`);
    expect(new Set(squares).size).toBe(squares.length);
    for (const { pos } of state.creatures) {
      expect(firstMap.tiles[pos.y * firstMap.width + pos.x]).not.toBe("wall");
    }
  });
});
