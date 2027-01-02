// Ongoing damage, and the saving throws that end it.
import { getCreature, isAlive, takesUpSpace } from "../creatures";
import { rollDie } from "../dice";
import type { ActiveCondition, StatBlocks } from "../types";
import { damage } from "./effects";
import { updateCreature, type Step } from "./step";

/** This or more ends an effect. */
export const SAVE_DC = 10;

/** At the start of a creature's turn. Whoever is down isn't hurt any further. */
export function takeOngoingDamage(statBlocks: StatBlocks, step: Step, creatureId: string): Step {
  return getCreature(step.state, creatureId).conditions.reduce((current, { ongoing }) => {
    if (!ongoing || !isAlive(getCreature(current.state, creatureId))) return current;
    return damage(statBlocks, current, creatureId, ongoing.amount, { damageType: ongoing.damageType, ongoing: true });
  }, step);
}

/** At the end of a creature's turn: one roll for each effect that a save can end. The dying roll too. */
export function savingThrows(step: Step, creatureId: string): Step {
  const creature = getCreature(step.state, creatureId);
  if (!takesUpSpace(creature)) return step;
  const kept: ActiveCondition[] = [];
  const events = [...step.events];
  let { rng } = step.state;
  for (const condition of creature.conditions) {
    if (!condition.saveEnds) {
      kept.push(condition);
      continue;
    }
    const roll = rollDie(rng, 20);
    rng = roll.rng;
    const saved = roll.result >= SAVE_DC;
    if (!saved) kept.push(condition);
    events.push({ type: "savingThrow", creatureId, condition, roll: roll.result, saved });
  }
  return { state: updateCreature({ ...step.state, rng }, creatureId, { conditions: kept }), events };
}
