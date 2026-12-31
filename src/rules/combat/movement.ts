import { getCreature, getStatBlock, getWinner, isAlive, speedOf } from "../creatures";
import { samePos, squareCost } from "../grid";
import type { Decide, GameEvent, GameState, Pos, StatBlocks } from "../types";
import { zonesEntered } from "../zones";
import { challenge, provoke } from "./attacks";
import { enterZones } from "./effects";
import { opportunityAttackers } from "./legal";
import { updateCreature, type Step } from "./step";

/**
 * Walk a path square by square, pausing for opportunity attacks and zones, and stopping if the mover
 * is defeated or slowed too much to go on. `used` is how much of this move it has already spent.
 */
export function followPath(
  statBlocks: StatBlocks, state: GameState, moverId: string, path: Pos[],
  spent: "move" | "standard" | "power", manner: "walk" | "shift",
  continued = false, used = 0, decide?: Decide,
): Step {
  let step: Step = { state, events: [] };
  let walked: Pos[] = [];

  const logWalked = () => {
    if (walked.length === 0) return;
    const cost = walked.reduce((sum, pos) => sum + squareCost(state.map, pos), 0);
    const event: GameEvent = { type: "moved", creatureId: moverId, path: walked, cost, spent, manner, continued };
    step = { ...step, events: [...step.events, event] };
    walked = [];
    continued = true;
  };
  const cutShort = () => !isAlive(getCreature(step.state, moverId)) || getWinner(step.state) !== null;

  if (manner === "shift") {
    const start = getCreature(state, moverId).pos;
    step = challenge(statBlocks, step, moverId, undefined, decide);
    if (cutShort()) return step;
    // Shield Push knocked it off its path.
    if (!samePos(getCreature(step.state, moverId).pos, start)) {
      return { ...step, events: [...step.events, { type: "stopped", creatureId: moverId }] };
    }
  }

  for (const pos of path) {
    const mover = getCreature(step.state, moverId);
    used += squareCost(state.map, pos);
    if (manner === "walk" && spent !== "power" && used > speedOf(statBlocks, mover)) {
      logWalked();
      return { ...step, events: [...step.events, { type: "stopped", creatureId: moverId }] };
    }
    // The attack comes before the mover leaves its square.
    if (manner === "walk" && opportunityAttackers(statBlocks, step.state, mover, mover.pos).length > 0) {
      logWalked();
      const eventsBefore = step.events.length;
      step = provoke(statBlocks, step, moverId, decide);
      if (cutShort()) return step;
      if (wasStopped(statBlocks, step.state, step.events.slice(eventsBefore), moverId)) {
        return { ...step, events: [...step.events, { type: "stopped", creatureId: moverId }] };
      }
    }
    step = { ...step, state: updateCreature(step.state, moverId, { pos }) };
    walked.push(pos);
    if (zonesEntered(step.state, mover, mover.pos, pos).length > 0) {
      logWalked();
      step = enterZones(step, moverId, [mover.pos, pos]);
      if (cutShort()) return step;
    }
  }
  logWalked();
  return step;
}

/** Combat Superiority: a hit with an opportunity attack ends the movement. */
const wasStopped = (statBlocks: StatBlocks, state: GameState, events: GameEvent[], moverId: string): boolean =>
  events.some(
    (event) =>
      event.type === "attackRolled" &&
      event.kind === "opportunity" &&
      event.targetId === moverId &&
      event.outcome !== "miss" &&
      getStatBlock(statBlocks, getCreature(state, event.creatureId).statBlockId).features?.combatSuperiority !== undefined,
  );
