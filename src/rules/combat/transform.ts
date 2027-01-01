import { getCreature, getStatBlock, getWinner, isAlive, isBloodied } from "../creatures";
import { checkKnowledge } from "../knowledge";
import type { Creature, StatBlocks } from "../types";
import { applyEffects } from "./effects";
import { isNextTo } from "./modifiers";
import { updateCreature, type Step } from "./step";

/** Monsters that change once they are bloodied. Called when an action is over, so it never interrupts one. */
export function transformBloodied(statBlocks: StatBlocks, step: Step): Step {
  if (getWinner(step.state)) return step;
  return step.state.creatures
    .filter((c) => isBloodied(statBlocks, c) && getStatBlock(statBlocks, c.statBlockId).features?.transforms)
    .reduce((current, creature) => transform(statBlocks, current, creature), step);
}

function transform(statBlocks: StatBlocks, step: Step, { id, statBlockId }: Creature): Step {
  const { into, push } = getStatBlock(statBlocks, statBlockId).features!.transforms!;
  const changed = updateCreature(step.state, id, { statBlockId: into, conditions: [] });
  // What the party knew no longer counts, so whoever is still standing checks again. Like the checks at the
  // start, they have their own dice.
  const witnesses = changed.creatures.filter((c) => c.id === id || (c.team === "heroes" && isAlive(c)));
  const checked = checkKnowledge(statBlocks, witnesses, ~changed.rng);
  const next: Step = {
    state: { ...changed, knowledge: { ...changed.knowledge, ...checked.knowledge } },
    events: [...step.events, { type: "transformed", creatureId: id }, ...checked.events],
  };
  const { pos, team } = getCreature(changed, id);
  return changed.creatures
    .filter((c) => isAlive(c) && c.team !== team && isNextTo(changed, c, pos))
    .reduce((current, c) => applyEffects(statBlocks, current, [{ type: "push", squares: push }], { userId: id, targetId: c.id, critical: false }), next);
}
