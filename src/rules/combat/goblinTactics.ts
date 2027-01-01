import { activeCreature, basicAttack, getCreature, getStatBlock, hasCondition, isAlive } from "../creatures";
import { distance } from "../grid";
import type { Creature, GameState, Pos, StatBlocks } from "../types";
import { challengerOf, isFree, shiftSquares } from "./legal";
import { flankingPartner, isNextTo } from "./modifiers";
import { updateCreature, type Step } from "./step";

/** Goblin Tactics: after a melee attack misses it, a goblin can shift 1 square as an immediate reaction. */
export function goblinTactics(statBlocks: StatBlocks, step: Step, creatureId: string): Step {
  const { state } = step;
  const goblin = getCreature(state, creatureId);
  const canReact =
    getStatBlock(statBlocks, goblin.statBlockId).features?.goblinTactics && isAlive(goblin) && !goblin.immediateUsed &&
    !hasCondition(goblin, "dazed") && !hasCondition(goblin, "immobilized") && goblin.id !== activeCreature(state).id;
  if (!canReact) return step;
  const to = bestShift(statBlocks, state, goblin);
  if (!to) return step;
  return {
    state: updateCreature(state, creatureId, { pos: to, immediateUsed: true }),
    events: [...step.events, { type: "goblinTactics", creatureId, to }],
  };
}

/**
 * Where it wants to go: next to fewer enemies, or else to where it flanks one, or else to
 * where it isn't flanked. Null if it is better off staying, or if shifting would let someone use Combat Challenge.
 */
function bestShift(statBlocks: StatBlocks, state: GameState, goblin: Creature): Pos | null {
  if (challengerOf(statBlocks, state, goblin, goblin.pos)) return null;
  const enemies = state.creatures.filter((c) => c.team !== goblin.team && isAlive(c));
  const shooter = getStatBlock(statBlocks, goblin.statBlockId).role === "artillery";
  const melee = enemies.filter((enemy) => basicAttack(statBlocks, enemy));
  const rate = (pos: Pos) => {
    const there = { ...goblin, pos };
    const nearest = Math.min(...enemies.map((enemy) => distance(enemy.pos, pos)));
    return {
      pos,
      threats: melee.filter((enemy) => isNextTo(state, enemy, pos)).length,
      flanks: !shooter && enemies.some((enemy) => flankingPartner(statBlocks, state, there, enemy)) ? 1 : 0,
      flanked: melee.some((enemy) => flankingPartner(statBlocks, state, enemy, there)) ? 1 : 0,
      // Shooters get away, and the rest stay close.
      distance: shooter ? -nearest : nearest,
    };
  };
  const here = rate(goblin.pos);
  const [best] = shiftSquares(state, goblin)
    .filter(({ pos, hazards }) => hazards.length === 0 && isFree(state, pos))
    .map(({ pos }) => rate(pos))
    .sort((a, b) => a.threats - b.threats || b.flanks - a.flanks || a.flanked - b.flanked || a.distance - b.distance);
  if (!best) return null;
  const change = best.threats - here.threats || here.flanks - best.flanks || best.flanked - here.flanked;
  return change < 0 ? best.pos : null;
}
