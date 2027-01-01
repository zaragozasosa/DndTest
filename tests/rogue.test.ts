import { describe, expect, it } from "vitest";
import { heroOptions } from "../src/data/heroes/options";
import { statBlocks, testChoices } from "./testParty";
import { chooseAction } from "../src/rules/ai";
import { buildHero } from "../src/rules/character/buildHero";
import { applyChoices } from "../src/rules/character/choices";
import { flankingPartner } from "../src/rules/combat/modifiers";
import { activeCreature, getCreature, hasCondition } from "../src/rules/creatures";
import { applyAction } from "../src/rules/combat/engine";
import { legalMoves, stepSquares } from "../src/rules/combat/legal";
import { act, attacks, battle, end, firstHits, go, patch, posOf, until, use, withBow, type Applied } from "./testBattle";
import type { GameState } from "../src/rules/types";

it("keeps track of how every attack's damage adds up", () => {
  let checked = 0;
  for (let rng = 0; rng < 60; rng++) {
    const start = { ...battle({ rogue: [1, 1], fighter: [3, 1], g1: [2, 1] }), rng };
    for (const event of act(start, use("sly-flourish", "g1", "rogue")).events) {
      if (event.type !== "damaged" || !event.rolled) continue;
      const sum = event.rolled.parts.reduce((total, { amount }) => total + amount, 0);
      expect(Math.floor(sum / 2 ** event.rolled.halved) + (event.changed ?? 0)).toBe(event.amount);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(20);
});

const damageIn = ({ events }: Applied) => events.find((e) => e.type === "damaged")!;
const bonusOf = ({ events }: Applied) => {
  const [attack] = attacks(events);
  return [attack.total - attack.roll, attack.advantage];
};
const everyoneActed = (state: GameState): GameState => ({
  ...state, creatures: state.creatures.map((c) => ({ ...c, hasActed: true })),
});
const flanked = () => everyoneActed(battle({ rogue: [5, 3], fighter: [3, 3], g1: [4, 3] }));

describe("combat advantage", () => {
  it("comes from flanking: +2, with an ally directly across", () => {
    expect(bonusOf(act(flanked(), use("dagger", "g1", "rogue")))).toEqual([9, "flanking"]);
    const diagonal = everyoneActed(battle({ rogue: [5, 2], fighter: [3, 4], g1: [4, 3] }));
    expect(bonusOf(act(diagonal, use("dagger", "g1", "rogue")))).toEqual([9, "flanking"]);
    const notQuite = everyoneActed(battle({ rogue: [5, 3], fighter: [3, 4], g1: [4, 3] }));
    expect(bonusOf(act(notQuite, use("dagger", "g1", "rogue")))).toEqual([7, null]);
  });

  it("doesn't come from flanking for ranged attacks, or with a dazed or defeated ally", () => {
    // Shooting next to the goblin provokes, so look for the rogue's own attack.
    const { events } = act(withBow(flanked()), use("sly-flourish-crossbow", "g1", "rogue"));
    expect(attacks(events).find((e) => e.creatureId === "rogue")!.advantage).toBeNull();

    const partner = (state: GameState) =>
      flankingPartner(statBlocks, state, getCreature(state, "rogue"), getCreature(state, "g1"))?.id;
    expect(partner(flanked())).toBe("fighter");
    expect(partner(patch(flanked(), "fighter", { hp: 0 }))).toBeUndefined();
    const dazed = { type: "dazed" as const, sourceId: "g1", until: { creatureId: "g1", when: "end" as const, skip: 0 } };
    expect(partner(patch(flanked(), "fighter", { conditions: [dazed] }))).toBeUndefined();
  });

  it("comes from First Strike until the target has had a turn", () => {
    let state = withBow(battle({ rogue: [0, 0], g1: [6, 0] }));
    const shoot = use("sly-flourish-crossbow", "g1", "rogue");
    expect(bonusOf(act(state, shoot))).toEqual([8, "firstStrike"]);
    state = end(end(state));
    expect(bonusOf(act(state, shoot))).toEqual([6, null]);
  });
});

describe("Sneak Attack", () => {
  it("adds 2d8 (Backstabber) on a hit with combat advantage, and nothing without", () => {
    const { amount, sneakAttack } = damageIn(until(flanked(), use("dagger", "g1", "rogue"), firstHits));
    expect(sneakAttack).toBeGreaterThanOrEqual(2);
    expect(sneakAttack).toBeLessThanOrEqual(16);
    expect(amount - sneakAttack).toBeGreaterThanOrEqual(5);
    expect(amount - sneakAttack).toBeLessThanOrEqual(10);

    const alone = everyoneActed(battle({ rogue: [5, 3], g1: [4, 3] }));
    expect(damageIn(until(alone, use("dagger", "g1", "rogue"), firstHits)).sneakAttack).toBe(0);
  });

  it("is maximized on a critical", () => {
    const tough = patch(flanked(), "g1", { hp: 99 });
    const critical = until(tough, use("sly-flourish", "g1", "rogue"), (r) => attacks(r.events)[0].outcome === "critical");
    expect(damageIn(critical)).toMatchObject({ amount: 6 + 8 + 16, sneakAttack: 16 });
  });

  it("works once per round, and a miss doesn't use it up", () => {
    const tough = patch(flanked(), "g1", { hp: 99 });
    const attack = use("dagger", "g1", "rogue");
    const hit = until(tough, attack, firstHits).state;
    const again = patch(hit, "rogue", { actions: { standard: true, move: true, minor: true } });
    expect(damageIn(until(again, attack, firstHits)).sneakAttack).toBe(0);
    expect(getCreature(end(end(end(hit))), "rogue").sneakAttackUsed).toBe(false);

    const miss = until(tough, attack, (r) => attacks(r.events)[0].outcome === "miss").state;
    expect(getCreature(miss, "rogue").sneakAttackUsed).toBe(false);
  });
});

describe("rogue features and powers", () => {
  it("Artful Dodger adds 4 AC and Nimble Reaction 2, only against opportunity attacks", () => {
    const state = battle({ rogue: [4, 3], g1: [3, 3] });
    const [opportunity] = attacks(act(state, go("rogue", 8, 3)).events);
    expect([opportunity.kind, opportunity.defense]).toEqual(["opportunity", 22]);
    const [normal] = attacks(act(end(state), use("notched-blade", "rogue", "g1")).events);
    expect(normal.defense).toBe(16);
  });

  it("Piercing Strike goes against Reflex", () => {
    const { statBlock } = buildHero(applyChoices(heroOptions.rogue, { ...testChoices.rogue, atWills: ["piercing-strike", "sly-flourish"] }));
    const result = applyAction({ ...statBlocks, rogue: statBlock }, flanked(), use("piercing-strike", "g1", "rogue"));
    expect(result.ok && attacks(result.events)[0]).toMatchObject({ vs: "reflex", defense: 14 });
  });
});

describe("Deft Strike", () => {
  const strike = (to?: { x: number; y: number }) => use("deft-strike", "g1", "rogue", to);
  const kinds = ({ events }: Applied) => attacks(events).map((e) => [e.creatureId, e.kind]);

  it("moves up to 2 squares and attacks, without using the move action", () => {
    const result = act(battle({ rogue: [1, 3], g1: [4, 3] }), strike({ x: 3, y: 4 }));
    expect(posOf(result.state, "rogue")).toEqual({ x: 3, y: 4 });
    expect(result.events.map((e) => e.type).slice(0, 2)).toEqual(["moved", "attackRolled"]);
    expect(getCreature(result.state, "rogue").actions).toEqual({ standard: false, move: true, minor: true });
  });

  it("can't reach further, or attack from a square out of reach", () => {
    const allowed = (state: GameState, to?: { x: number; y: number }) => applyAction(statBlocks, state, strike(to)).ok;
    expect(allowed(battle({ rogue: [1, 3], g1: [5, 3] }))).toBe(false);
    const state = battle({ rogue: [1, 3], g1: [4, 3] });
    expect([allowed(state), allowed(state, { x: 2, y: 3 }), allowed(state, { x: 4, y: 3 })]).toEqual([true, false, false]);
  });

  it("stays put by default when the target is already in reach", () => {
    expect(posOf(act(battle({ rogue: [3, 3], g1: [4, 3] }), strike()).state, "rogue")).toEqual({ x: 3, y: 3 });
  });

  it("sets up its own flank", () => {
    const state = everyoneActed(battle({ rogue: [5, 5], fighter: [3, 3], g1: [4, 3] }));
    expect(bonusOf(act(state, strike({ x: 5, y: 3 })))).toEqual([9, "flanking"]);
  });

  it("provokes when it leaves an enemy, and loses the attack if the rogue falls", () => {
    const state = battle({ rogue: [3, 3], g2: [2, 3], g1: [6, 3], fighter: [0, 0] });
    const to = { x: 5, y: 3 };
    expect(kinds(act(patch(state, "rogue", { hp: 99 }), strike(to)))).toEqual([["g2", "opportunity"], ["rogue", "normal"]]);

    const fell = until(patch(state, "rogue", { hp: 1 }), strike(to), firstHits);
    expect(kinds(fell)).toEqual([["g2", "opportunity"]]);
    expect(activeCreature(fell.state).id).toBe("g2");
  });

  it("with the crossbow, lists enemies that threaten the way out or the square you shoot from", () => {
    const state = withBow(battle({ rogue: [3, 3], g1: [8, 3], g2: [6, 4] }));
    const bow = statBlocks.rogue.powers.find((p) => p.id === "deft-strike-crossbow")!;
    const squares = stepSquares(statBlocks, state, bow, "g1");
    const provokes = (x: number, y: number) => squares.find((s) => s.pos.x === x && s.pos.y === y)!.provokes;
    expect([provokes(3, 3), provokes(5, 3), provokes(2, 3)]).toEqual([[], ["g2"], []]);
  });
});

describe("dazed", () => {
  const dazedGoblin = () =>
    until(patch(battle({ rogue: [5, 3], g1: [4, 3], fighter: [0, 0] }), "g1", { hp: 99 }), use("dazing-strike", "g1", "rogue"), firstHits).state;

  it("gives one action, and combat advantage to everyone, until the end of the rogue's next turn", () => {
    let state = end(dazedGoblin());
    expect(activeCreature(state).id).toBe("g1");
    ({ state } = act(state, go("g1", 3, 3)));
    expect(activeCreature(state).actions).toEqual({ standard: false, move: false, minor: false });

    state = end(end(state)); // the rogue's next turn
    const near = patch(state, "rogue", { pos: { x: 2, y: 3 } });
    expect(bonusOf(act(near, use("dagger", "g1", "rogue")))).toEqual([9, "dazed"]);
    expect(hasCondition(getCreature(end(state), "g1"), "dazed")).toBe(false);
  });

  it("stops opportunity attacks", () => {
    const { events } = act(dazedGoblin(), go("rogue", 8, 3));
    expect(attacks(events)).toHaveLength(0);
  });

  it("the AI attacks or moves, but doesn't plan to do both", () => {
    const beside = end(dazedGoblin());
    expect(chooseAction(statBlocks, beside)).toMatchObject({ type: "usePower" });
    const apart = patch(beside, "rogue", { pos: { x: 8, y: 6 } });
    expect(chooseAction(statBlocks, apart).type).toBe("move");
    expect(chooseAction(statBlocks, act(apart, chooseAction(statBlocks, apart)).state).type).toBe("endTurn");
  });
});

describe("AI flanking", () => {
  it("walks further to flank, without provoking on the way", () => {
    const state = everyoneActed(battle({ g1: [8, 3], fighter: [4, 3], g2: [4, 2] }));
    expect(chooseAction(statBlocks, state)).toEqual({ type: "move", creatureId: "g1", to: { x: 4, y: 4 } });
    expect(legalMoves(statBlocks, state).find((m) => m.pos.x === 4 && m.pos.y === 4)!.provokes).toEqual([]);
  });
});
