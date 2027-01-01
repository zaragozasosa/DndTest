import { getCreature, getStatBlock, getWinner, isAlive, isBloodied } from "../creatures";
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
  const { knowledge } = changed;
  // Whoever recognized it knows what it has become. What hits showed about its defenses no longer counts.
  const known = knowledge[statBlockId] && { [into]: { best: knowledge[statBlockId].best, powers: [], defenses: {}, damageTypes: [] } };
  const next: Step = {
    state: { ...changed, knowledge: { ...knowledge, ...known } }, events: [...step.events, { type: "transformed", creatureId: id }],
  };
  const { pos, team } = getCreature(changed, id);
  return changed.creatures
    .filter((c) => isAlive(c) && c.team !== team && isNextTo(changed, c, pos))
    .reduce((current, c) => applyEffects(statBlocks, current, [{ type: "push", squares: push }], { userId: id, targetId: c.id, critical: false }), next);
}
