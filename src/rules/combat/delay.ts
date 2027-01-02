// Waiting for someone else to act first. By the book you can come back after anyone's turn. Here you
// choose who to wait for when you delay, so the game doesn't have to ask after every turn.
import { activeCreature, getCreature, isAlive } from "../creatures";
import type { ActiveCondition, ConditionType, Creature, GameState, StatBlocks } from "../types";
import { beginTurn } from "./turns";
import { updateCreature, type Step } from "./step";

/** Who the active creature can wait for: anyone standing who acts later this round. Nobody once it has done something. */
export function delayOptions(state: GameState): Creature[] {
  const { actions, movementLeft, lastMove, surging, extraStandard } = activeCreature(state);
  const untouched = actions.standard && actions.move && actions.minor && movementLeft === 0 && !lastMove && !surging && !extraStandard;
  if (!untouched || state.slides.length > 0) return [];
  return state.turnOrder.slice(state.turnIndex + 1).map((id) => getCreature(state, id)).filter(isAlive);
}

/** Conditions that help whoever has them. */
const HELPFUL: ConditionType[] = ["guarded", "shielded", "beacon", "emboldened", "riposte"];

/**
 * What would end with the active creature's turn and is good for its side ends now. What is bad for
 * them stays until its turn is really over, so waiting is no way out of it.
 */
function endHelp(state: GameState, { id, team }: Creature): GameState {
  const endsNow = (until: ActiveCondition["until"]) => until?.creatureId === id && until.when === "end" && until.skip === 0;
  return {
    ...state,
    creatures: state.creatures.map((creature) => ({
      ...creature,
      conditions: creature.conditions.filter(({ type, until }) => !(endsNow(until) && HELPFUL.includes(type) === (creature.team === team))),
    })),
    zones: state.zones.filter((zone) => !(endsNow(zone.until) && zone.team === team)),
  };
}

/** The active creature goes right after `afterId` from now on, and whoever is next starts their turn. */
export function delay(statBlocks: StatBlocks, { state, events }: Step, afterId: string): Step {
  const creature = activeCreature(state);
  const others = state.turnOrder.filter((id) => id !== creature.id);
  const place = others.indexOf(afterId) + 1;
  const turnOrder = [...others.slice(0, place), creature.id, ...others.slice(place)];
  const waiting = updateCreature({ ...endHelp(state, creature), turnOrder }, creature.id, { delayed: true });
  // Everyone in between moved up one place, so the next creature is where this one was.
  return beginTurn(statBlocks, { state: waiting, events: [...events, { type: "delayed", creatureId: creature.id, afterId }] }, state.turnIndex, state.round);
}
