import { describe, expect, it } from "vitest";
import { chooseAction } from "../src/rules/ai";
import { applyAction } from "../src/rules/combat/engine";
import { legalTargets, stepSquares } from "../src/rules/combat/legal";
import { activeCreature, getCreature, getStatBlock, isAttack } from "../src/rules/creatures";
import { distance } from "../src/rules/grid";
import type { GameState } from "../src/rules/types";
import { act, attacks, battle, patch, posOf, until, use } from "./testBattle";
import { heroes, statBlocks } from "./testParty";

const chargeOf = (state: GameState) => getStatBlock(statBlocks, activeCreature(state).statBlockId).powers.find((p) => p.id === "charge")!;
const targets = (state: GameState) => legalTargets(statBlocks, state, chargeOf(state)).map((c) => c.id);
const squares = (state: GameState, id = "g1") => stepSquares(statBlocks, state, chargeOf(state), id);

describe("charge", () => {
  it("is for the fighter, the rogue and the cleric, with their basic attack and +1", () => {
    const withCharge = Object.values(statBlocks).filter((block) => block.powers.some((p) => p.charge)).map((block) => block.id);
    expect(withCharge.sort()).toEqual(["cleric", "fighter", "rogue"]);
    for (const id of ["fighter", "rogue", "cleric"] as const) {
      const { powers } = heroes[id].statBlock;
      const basic = powers.filter(isAttack).find((p) => p.basic)!;
      const charge = powers.filter(isAttack).find((p) => p.charge)!;
      expect([charge.attack.bonus, charge.hit, charge.basic]).toEqual([basic.attack.bonus + 1, basic.hit, undefined]);
    }
  });

  it("needs at least 2 squares, each closer to the target", () => {
    expect(targets(battle({ fighter: [0, 3], g1: [1, 3] }))).toEqual([]);
    expect(targets(battle({ fighter: [0, 3], g1: [2, 3] }))).toEqual([]);
    expect(targets(battle({ fighter: [0, 3], g1: [3, 3] }))).toEqual(["g1"]);
    const state = battle({ fighter: [0, 3], g1: [5, 3] });
    expect(squares(state).map(({ pos }) => pos)).toContainEqual({ x: 4, y: 2 });
    for (const { path } of squares(state)) {
      const gaps = [posOf(state, "fighter"), ...path].map((pos) => distance(pos, { x: 5, y: 3 }));
      expect(gaps).toEqual(gaps.map((_, i) => 5 - i));
    }
  });

  it("is limited by speed, difficult terrain and whoever is in the way", () => {
    const far = battle({ fighter: [0, 3], g1: [8, 3] });
    expect(targets(far)).toEqual([]);
    const near = battle({ fighter: [0, 3], g1: [5, 3] });
    const slowed = { type: "slowed" as const, sourceId: "g1", until: null };
    expect(targets(patch(near, "fighter", { conditions: [slowed] }))).toEqual([]);
    expect(targets(patch(near, "fighter", { conditions: [{ ...slowed, type: "prone" }] }))).toEqual([]);
    expect(targets(battle({ fighter: [0, 0], g1: [5, 0] }, ["........", "########"]))).toEqual(["g1"]);
    expect(targets(battle({ fighter: [0, 0], g1: [5, 0] }, [".~~~....", "########"]))).toEqual([]);
    expect(targets(battle({ fighter: [0, 0], g2: [2, 0], g1: [5, 0] }, ["........", "########"]))).toEqual([]);
  });

  it("runs there, attacks with the bonus, and leaves no actions", () => {
    const { state, events } = act(battle({ fighter: [0, 3], g1: [5, 3] }), use("charge", "g1", "fighter", { x: 4, y: 3 }));
    expect(events[0]).toMatchObject({ type: "moved", spent: "charge", cost: 4 });
    const [attack] = attacks(events);
    expect(attack).toMatchObject({ targetId: "g1", powerId: "charge" });
    if (attack.type === "attackRolled") expect(attack.total - attack.roll).toBe(chargeOf(state).attack!.bonus);
    expect(posOf(state, "fighter")).toEqual({ x: 4, y: 3 });
    expect(getCreature(state, "fighter").actions).toEqual({ standard: false, move: false, minor: false });
    expect(act(state, { type: "spendActionPoint", creatureId: "fighter" }).state.creatures[0].actions.standard).toBe(true);
  });

  it("works after a normal move, but not without the standard action", () => {
    const start = battle({ fighter: [0, 3], g1: [8, 3] });
    const { state } = act(start, { type: "move", creatureId: "fighter", to: { x: 3, y: 3 } });
    expect(targets(state)).toEqual(["g1"]);
    const spent = patch(state, "fighter", { actions: { standard: false, move: false, minor: true } });
    expect(targets(spent)).toEqual([]);
    expect(applyAction(statBlocks, spent, use("charge", "g1"))).toMatchObject({ ok: false });
  });

  it("provokes on the way, and is lost if the hero falls", () => {
    const start = patch(battle({ fighter: [0, 3], g2: [0, 2], g1: [5, 3] }), "fighter", { hp: 1 });
    const { state, events } = until(start, use("charge", "g1"), (r) => getCreature(r.state, "fighter").hp <= 0);
    expect(attacks(events).map((e) => e.type === "attackRolled" && e.creatureId)).toEqual(["g2"]);
    expect(posOf(state, "fighter")).toEqual({ x: 0, y: 3 });
  });

  it("can end where it flanks, which gives the rogue Sneak Attack", () => {
    const start = patch(battle({ rogue: [0, 3], fighter: [6, 3], g1: [5, 3] }), "g1", { hasActed: true });
    const { events } = until(start, use("charge", "g1", "rogue", { x: 4, y: 3 }), (r) => r.events.some((e) => e.type === "damaged"));
    expect(attacks(events)[0]).toMatchObject({ advantage: "flanking" });
    expect(events.some((e) => e.type === "damaged" && e.sneakAttack > 0)).toBe(true);
  });

  it("is what the computer does when nobody is in reach", () => {
    const start = patch(battle({ fighter: [0, 3], g1: [5, 3] }), "fighter", { actions: { standard: true, move: false, minor: true }, wielding: "Longsword" });
    const block = statBlocks.fighter;
    const meleeOnly = { ...statBlocks, fighter: { ...block, powers: block.powers.filter((p) => p.target.type === "melee") } };
    expect(chooseAction(meleeOnly, start)).toMatchObject({ type: "usePower", powerId: "charge", targetId: "g1" });
  });
});
