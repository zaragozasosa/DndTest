import { getCreature, getStatBlock, getWinner, isAlive, speedOf } from "../creatures";
import { distance, isLost, samePos, squareCost } from "../grid";
import type { Decide, GameEvent, GameState, Pos, StatBlocks } from "../types";
import { zonesEntered } from "../zones";
import { challenge, provoke } from "./attacks";
import { enterZones } from "./effects";
import { bumpInto } from "./hiding";
import { opportunityAttackers, routesFor } from "./legal";
import { updateCreature, type Step } from "./step";

/**
 * Walk a path square by square, pausing for opportunity attacks and zones, and stopping if the mover
 * is defeated or slowed too much to go on. `used` is how much of this move it has already spent.
 */
export function followPath(
  statBlocks: StatBlocks, state: GameState, moverId: string, path: Pos[],
  spent: "move" | "standard" | "power" | "charge" | "fear", manner: "walk" | "shift",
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
    if (manner === "walk" && (spent === "move" || spent === "standard" || spent === "charge") && used > speedOf(statBlocks, mover)) {
      logWalked();
      return { ...step, events: [...step.events, { type: "stopped", creatureId: moverId }] };
    }
    // The attack comes before the mover leaves its square.
    if (manner === "walk" && opportunityAttackers(statBlocks, step.state, mover, mover.pos, true).length > 0) {
      const { state: after, events } = provoke(statBlocks, { ...step, events: [] }, moverId, decide);
      if (events.length > 0) logWalked(); // a hidden creature may let it pass
      step = { state: after, events: [...step.events, ...events] };
      if (cutShort()) return step;
      if (wasStopped(statBlocks, step.state, events, moverId)) {
        return { ...step, events: [...step.events, { type: "stopped", creatureId: moverId }] };
      }
    }
    const inTheWay = step.state.creatures.find((c) => isAlive(c) && samePos(c.pos, pos) && isLost(step.state, c, mover));
    if (inTheWay) {
      logWalked();
      return bumpInto(step, inTheWay, moverId);
    }
    step = { ...step, state: updateCreature(step.state, moverId, { pos }) };
    walked.push(pos);
    if (zonesEntered(step.state, mover, mover.pos, pos).length > 0) {
      logWalked();
      step = enterZones(statBlocks, step, moverId, [mover.pos, pos]);
      if (cutShort()) return step;
    }
  }
  logWalked();
  return step;
}

/**
 * Run as far from `from` as possible. It takes the safest way there, and stays out of
 * harmful zones if it can. A cornered creature stays where it is.
 */
export function flee(statBlocks: StatBlocks, step: Step, runnerId: string, from: Pos, plus: number, decide?: Decide): Step {
  const runner = getCreature(step.state, runnerId);
  const speed = speedOf(statBlocks, runner);
  if (!isAlive(runner) || speed === 0 || getWinner(step.state)) return step;
  const straight = ({ x, y }: Pos) => Math.hypot(x - from.x, y - from.y);
  const route = routesFor(statBlocks, step.state, runner, speed + plus)
    .filter(({ pos }) => distance(from, pos) > distance(from, runner.pos))
    .sort(
      (a, b) =>
        a.hazards.length - b.hazards.length || distance(from, b.pos) - distance(from, a.pos) ||
        a.provokes.length - b.provokes.length || straight(b.pos) - straight(a.pos) || a.cost - b.cost,
    )[0];
  if (!route) return step;
  const ran = followPath(statBlocks, step.state, runnerId, route.path, "fear", "walk", false, 0, decide);
  return { ...ran, events: [...step.events, ...ran.events] };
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
