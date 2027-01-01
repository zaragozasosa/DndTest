import { getCreature, getStatBlock, isDying, surgeValue } from "../creatures";
import { rollDie } from "../dice";
import type { StatBlocks } from "../types";
import { heal } from "./effects";
import { updateCreature, type Step } from "./step";

/** Lower than this is a failure. */
export const DEATH_SAVE_DC = 10;

/** At the end of a dying hero's turn. A 20 wakes them up, and the third failure kills them. */
export function deathSave(statBlocks: StatBlocks, step: Step, creatureId: string): Step {
  const hero = getCreature(step.state, creatureId);
  if (!isDying(hero)) return step;
  const { result: roll, rng } = rollDie(step.state.rng, 20);
  const failures = hero.deathFailures + (roll < DEATH_SAVE_DC ? 1 : 0);
  const rolled: Step = {
    state: updateCreature({ ...step.state, rng }, creatureId, { deathFailures: failures }),
    events: [...step.events, { type: "deathSave", creatureId, roll, failures }],
  };
  return roll === 20 ? heal(statBlocks, rolled, creatureId, surgeValue(getStatBlock(statBlocks, hero.statBlockId).maxHp)) : rolled;
}
