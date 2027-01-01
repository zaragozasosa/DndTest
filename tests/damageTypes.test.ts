import { describe, expect, it } from "vitest";
import { goblinHideout } from "../src/data/battles/goblinHideout";
import { sacredFlame } from "../src/data/heroes/atWills";
import { cleric } from "./testParty";
import { statBlocks } from "./testParty";
import { chooseAction, expectedDamage } from "../src/rules/ai";
import { buildHero } from "../src/rules/character/buildHero";
import { applyAction } from "../src/rules/combat/engine";
import { startBattle } from "../src/rules/combat/turns";
import { damageTaken, getCreature, isAttack, isBones } from "../src/rules/creatures";
import { knowsDamageType } from "../src/rules/knowledge";
import type { GameEvent, GameState, StatBlock, Zone } from "../src/rules/types";
import { act, attacks, battle, end, firstHits, patch, until, use } from "./testBattle";

const damaged = (events: GameEvent[], id: string) => events.flatMap((e) => (e.type === "damaged" && e.creatureId === id ? [e] : []));
const fire = (...squares: { x: number; y: number }[]): Zone => ({
  id: "fire", name: "Brazier", element: "fire", damage: 5, damageType: "fire", endTurn: true, sourceId: null, team: null, squares, until: null, hurt: [],
});
const BOSS = "goblin-boss";
/** The fighter pushes the boss east, into the fire. */
const shove = (state: GameState) => until(state, use("tide-of-iron", "g1"), firstHits);
const nextToFire = patch(patch({ ...battle({ fighter: [3, 3], g1: [4, 3] }), zones: [fire({ x: 5, y: 3 })] }, "g1", { statBlockId: BOSS, hp: 40 }), "fighter", { hp: 30 });

describe("weaknesses and resistances", () => {
  it("add to and take from damage of their type, never below 0", () => {
    const block = { vulnerable: { fire: 5, cold: 5 }, resist: { psychic: 5, cold: 2 } } as unknown as StatBlock;
    expect(damageTaken(block, 3, "fire")).toBe(8);
    expect(damageTaken(block, 3, "psychic")).toBe(0);
    expect(damageTaken(block, 3, "cold")).toBe(6);
    expect([damageTaken(block, 3, "thunder"), damageTaken(block, 3), damageTaken(block, 0, "fire")]).toEqual([3, 3, 0]);
  });

  it("count for the AI", () => {
    const { wizard } = statBlocks;
    const thunder = { ...wizard.powers.filter(isAttack).find((p) => p.id === "freezing-burst")!, hit: [{ type: "damage" as const, bonus: 6, damageType: "thunder" as const }] };
    const state = battle({ wizard: [0, 0], crystal: [4, 3] });
    const against = (type: "thunder" | "cold") => expectedDamage(
      statBlocks, state, getCreature(state, "wizard"), { ...thunder, hit: [{ ...thunder.hit[0], damageType: type }] }, getCreature(state, "crystal"),
    );
    expect(against("thunder") / against("cold")).toBeCloseTo(11 / 6);
  });
});

describe("the brazier", () => {
  it("burns whoever is pushed in, and the boss twice as much", () => {
    const { state, events } = shove(nextToFire);
    expect(damaged(events, "g1")[1]).toMatchObject({ amount: 10, changed: 5, damageType: "fire" });
    expect(knowsDamageType(state, BOSS, "fire")).toBe(true);
    expect(knowsDamageType(nextToFire, BOSS, "fire")).toBe(false);
  });

  it("burns again whoever ends their turn there, heroes included", () => {
    const start = patch({ ...nextToFire, zones: [fire({ x: 3, y: 3 }, { x: 4, y: 3 })] }, "g1", { hp: 40 });
    const after = end(start);
    expect(getCreature(after, "fighter").hp).toBe(25);
    expect(getCreature(end(after), "g1").hp).toBe(30);
  });

  it("is where the slinger pushes heroes, if it can line up the shot", () => {
    // From where it starts, it would push the fighter straight west and miss the fire.
    const start = { ...battle({ s: [8, 3], fighter: [3, 3] }), zones: [fire({ x: 2, y: 2 })] };
    let state: GameState = start;
    for (let i = 0; i < 3 && getCreature(state, "s").actions.standard; i++) {
      const action = chooseAction(statBlocks, state);
      if (action.type !== "usePower") {
        state = act(state, action).state;
        continue;
      }
      expect(action.powerId).toBe("sling");
      const { events } = until(state, action, firstHits);
      expect(events).toContainEqual(expect.objectContaining({ type: "pushed", creatureId: "fighter", to: { x: 2, y: 2 } }));
      expect(damaged(events, "fighter")[1]).toMatchObject({ amount: 5, damageType: "fire" });
      return;
    }
    throw new Error("It never attacked");
  });

  it("is there when the battle starts, on free squares", () => {
    const { map, spawns, hazards } = goblinHideout;
    const { zones } = startBattle(statBlocks, map, spawns, 1, hazards).state;
    expect(zones).toHaveLength(2);
    for (const zone of zones) {
      expect(zone).toMatchObject({ name: "Brazier", team: null, sourceId: null });
      const [{ x, y }] = zone.squares;
      expect(map.tiles[y * map.width + x]).toBe("floor");
      expect(spawns.some(({ pos }) => pos.x === x && pos.y === y)).toBe(false);
    }
  });
});

describe("radiant damage", () => {
  const blocks = { ...statBlocks, cleric: buildHero({ ...cleric, powers: [...cleric.powers, sacredFlame] }).statBlock };
  const cast = (state: GameState, powerId: string, targetId: string) => {
    for (let rng = 0; rng < 2000; rng++) {
      const result = applyAction(blocks, { ...state, rng }, use(powerId, targetId, "cleric"));
      if (!result.ok) throw new Error(result.reason);
      if (attacks(result.events)[0].outcome === "hit") return result;
    }
    throw new Error("No hit");
  };

  it("leaves no bones, unlike a weapon", () => {
    const start = battle({ cleric: [3, 3], bones: [5, 3], guard: [8, 6] });
    const fallen = (state: GameState) => isBones(blocks, getCreature(state, "bones"));
    const burned = cast(start, "sacred-flame", "bones");
    expect(burned.events).toContainEqual({ type: "defeated", creatureId: "bones", burned: true });
    expect(fallen(burned.state)).toBe(false);
    expect(fallen(cast(start, "melee-basic", "bones").state)).toBe(true);
  });

  it("hurts skeleton guards more, even on a miss with Turn Undead", () => {
    const start = battle({ cleric: [3, 3], guard: [4, 3] });
    const [hit] = damaged(cast(start, "turn-undead", "guard").events, "guard");
    expect(hit).toMatchObject({ changed: 5, damageType: "radiant" });
    const { events } = until(start, use("turn-undead", "guard", "cleric"), ({ events: all }) => attacks(all)[0].outcome === "miss");
    expect(damaged(events, "guard")[0]).toMatchObject({ changed: 5 });
  });
});

it("the prophet only fears radiant damage once he has changed", () => {
  expect(statBlocks["cult-prophet"]).toMatchObject({ resist: { psychic: 5 } });
  expect(statBlocks["cult-prophet"].vulnerable).toBeUndefined();
  expect(statBlocks["cult-prophet-transformed"]).toMatchObject({ resist: { psychic: 5 }, vulnerable: { radiant: 5 } });
  const { events } = act(battle({ wizard: [0, 0], prophet: [6, 3] }), use("grasping-shadows", "prophet", "wizard", { x: 6, y: 3 }));
  for (const event of damaged(events, "prophet")) expect(event.changed).toBe(-5);
});
