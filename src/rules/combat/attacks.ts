import {
  HEROIC_EFFORT, HEROIC_EFFORT_BONUS, SECOND_CHANCE, basicAttack, canUseHeroicEffort, canUseSecondChance, getCreature, getStatBlock, getWinner, isAlive, useIdOf,
} from "../creatures";
import { rollDice, rollDie } from "../dice";
import { knownDefense } from "../knowledge";
import { totalBonus } from "../bonuses";
import type { AttackKind, AttackOutcome, AttackPower, Bonus, Decide, GameState, Pos, StatBlocks } from "../types";
import { addCondition, applyEffects, removeCondition } from "./effects";
import { goblinTactics } from "./goblinTactics";
import { challengerOf, opportunityAttackers, riposteAgainst, targetsFrom } from "./legal";
import { attackBonus, damageBonus, sneakAttackDice, targetDefense } from "./modifiers";
import { changePool, updateCreature, type Step } from "./step";

/**
 * Everyone who can takes their opportunity attack. Only hidden creatures get to choose, once per turn,
 * because it would give them away.
 */
export function provoke(statBlocks: StatBlocks, step: Step, targetId: string, decide?: Decide): Step {
  const target = getCreature(step.state, targetId);
  for (const attacker of opportunityAttackers(statBlocks, step.state, target, target.pos, true)) {
    const power = basicAttack(statBlocks, attacker)!;
    step = { ...step, state: updateCreature(step.state, attacker.id, { opportunityUsed: true }) };
    if (attacker.hiddenFrom.length > 0 && !decide?.({ type: "opportunity", creatureId: attacker.id, targetId, powerId: power.id })) continue;
    step = performAttack(statBlocks, step, attacker.id, power, targetId, "opportunity", { decide });
  }
  return step;
}

/** Combat Challenge: a marked creature that shifts, or makes an attack that leaves out its marker, gets hit first. */
export function challenge(statBlocks: StatBlocks, step: Step, creatureId: string, targetIds: string[] = [], decide?: Decide): Step {
  const creature = getCreature(step.state, creatureId);
  const challenger = challengerOf(statBlocks, step.state, creature, creature.pos);
  if (!challenger || targetIds.includes(challenger.id)) return step;
  const used = { ...step, state: updateCreature(step.state, challenger.id, { immediateUsed: true }) };
  return performAttack(statBlocks, used, challenger.id, basicAttack(statBlocks, challenger)!, creatureId, "challenge", { decide });
}

/** Riposte Strike: a creature that attacks whoever used it gets hit first. */
function riposte(statBlocks: StatBlocks, step: Step, creatureId: string, targetId: string, decide?: Decide): Step {
  const power = riposteAgainst(statBlocks, step.state, getCreature(step.state, creatureId), targetId);
  if (!power) return step;
  const used = { ...step, state: updateCreature(step.state, targetId, { immediateUsed: true }) };
  return performAttack(statBlocks, removeCondition(used, creatureId, "riposte"), targetId, power, creatureId, "riposte", { decide });
}

/** Make one attack, after anything that interrupts it. Does nothing if either side is already down. */
export function performAttack(
  statBlocks: StatBlocks, before: Step, attackerId: string, power: AttackPower, targetId: string, kind: AttackKind,
  { decide, origin, together = [targetId], ...options }:
    { to?: Pos; rolledDamage?: number; decide?: Decide; origin?: Pos; together?: string[] } = {},
): Step {
  const bothStanding = (state: GameState) =>
    isAlive(getCreature(state, attackerId)) && isAlive(getCreature(state, targetId));
  if (!bothStanding(before.state)) return before;
  let step = challenge(statBlocks, before, attackerId, together, decide);
  if (!bothStanding(step.state)) return step;
  step = riposte(statBlocks, step, attackerId, targetId, decide);
  if (!bothStanding(step.state)) return step;

  const attacker = getCreature(step.state, attackerId);
  const target = getCreature(step.state, targetId);
  // Shield Push may have knocked the attacker away from its target.
  const interrupted = step !== before;
  if (interrupted && !targetsFrom(statBlocks, step.state, attacker, attacker.pos, power).some((c) => c.id === targetId)) {
    return { ...step, events: [...step.events, { type: "attackLost", creatureId: attackerId, targetId }] };
  }
  const { vs } = power.attack;
  const { bonus, advantage, bonuses } = attackBonus(statBlocks, step.state, attacker, power, target, kind, origin, together);
  const defense = targetDefense(statBlocks, step.state, target, vs, kind);
  const resolve = (roll: number, extra: Bonus[] = [], canCrit = true) => {
    const total = roll + bonus + totalBonus(extra);
    const normal = attackOutcome(roll, total, defense);
    const outcome = normal === "critical" && !canCrit ? "hit" : normal;
    step = {
      ...step,
      events: [...step.events, {
        type: "attackRolled", creatureId: attackerId, targetId, powerId: power.id,
        roll, total, vs, defense, outcome, kind, advantage, bonuses: [...bonuses, ...extra],
      }],
    };
    return { roll, total, outcome };
  };
  const rollAttack = (extra?: Bonus[], canCrit?: boolean) => {
    const { result, rng } = rollDie(step.state.rng, 20);
    step = { ...step, state: { ...step.state, rng } };
    return resolve(result, extra, canCrit);
  };
  let { roll, total, outcome } = rollAttack();
  const offer = { type: "secondChance" as const, creatureId: targetId, attackerId, powerId: power.id, total, vs, defense, critical: outcome === "critical" };
  if (outcome !== "miss" && canUseSecondChance(statBlocks, step.state, target) && decide?.(offer)) {
    step = {
      state: updateCreature(step.state, targetId, { usedPowers: [...target.usedPowers, SECOND_CHANCE], immediateUsed: true }),
      events: [...step.events, { type: "secondChance", creatureId: targetId, attackerId }],
    };
    const { nimbleDodge } = getStatBlock(statBlocks, target.statBlockId).features ?? {};
    ({ roll, total, outcome } = nimbleDodge ? rollAttack([{ label: "Nimble Dodge", value: -nimbleDodge }], false) : rollAttack());
  }
  if (outcome === "miss" && canUseHeroicEffort(statBlocks, getCreature(step.state, attackerId))) {
    // Don't ask if it can't help: a 1 always misses, and the party may already know the defense is too high.
    const block = getStatBlock(statBlocks, target.statBlockId);
    const atLeast = (knownDefense(step.state, block, vs).min ?? 0) + defense - block.defenses[vs];
    const couldHit = roll !== 1 && total + HEROIC_EFFORT_BONUS >= atLeast;
    if (couldHit && decide?.({ type: "heroicEffort", creatureId: attackerId, targetId, powerId: power.id, total, vs })) {
      const { usedPowers } = getCreature(step.state, attackerId);
      step = {
        state: updateCreature(step.state, attackerId, { usedPowers: [...usedPowers, HEROIC_EFFORT] }),
        events: [...step.events, { type: "heroicEffort", creatureId: attackerId }],
      };
      ({ outcome } = resolve(roll, [{ label: "Heroic Effort", type: "racial", value: HEROIC_EFFORT_BONUS }]));
    }
  }
  // Lance of Faith only helps the next attack.
  if (target.conditions.some((c) => c.type === "exposed" && c.allyId === attackerId)) {
    step = removeCondition(step, targetId, "exposed");
  }
  if (outcome !== "miss") {
    const sneakAttack = sneakAttackDice(statBlocks, attacker, advantage);
    if (sneakAttack) step = { ...step, state: updateCreature(step.state, attackerId, { sneakAttackUsed: true }) };
    const extraDamage = damageBonus(statBlocks, attacker, power, advantage);
    const use = { userId: attackerId, targetId, critical: outcome === "critical", sneakAttack, extraDamage, ...options };
    step = applyEffects(statBlocks, step, power.hit, use);
    const squares = getStatBlock(statBlocks, attacker.statBlockId).features?.shieldPush;
    if (kind === "challenge" && squares) step = applyEffects(statBlocks, step, [{ type: "push", squares }], use);
  } else {
    if (power.halfOnMiss && !getStatBlock(statBlocks, target.statBlockId).minion) {
      const damage = power.hit.filter((effect) => effect.type === "damage");
      const { rolledDamage } = options;
      step = applyEffects(statBlocks, step, damage, { userId: attackerId, targetId, critical: false, half: true, rolledDamage });
    }
    if (power.missDamage && !getStatBlock(statBlocks, target.statBlockId).minion) {
      const damage = [{ type: "damage" as const, bonus: power.missDamage }];
      step = applyEffects(statBlocks, step, damage, { userId: attackerId, targetId, critical: false });
    }
    if (power.reliable) {
      const usedPowers = getCreature(step.state, attackerId).usedPowers.filter((id) => id !== useIdOf(power));
      const returned = power.usage === "daily" ? changePool(step.state, attacker.team, "dailies", 1) : step.state;
      step = { ...step, state: updateCreature(returned, attackerId, { usedPowers }) };
    }
  }
  // Combat Challenge marks on a hit or a miss.
  if (getStatBlock(statBlocks, attacker.statBlockId).features?.combatChallenge && isAlive(getCreature(step.state, targetId))) {
    step = addCondition(step, targetId, "marked", attackerId, "end");
  }
  const winner = getWinner(step.state);
  if (winner) return { ...step, events: [...step.events, { type: "battleEnded", winner }] };
  return outcome === "miss" && power.target.type === "melee" ? goblinTactics(statBlocks, step, targetId) : step;
}

/**
 * Attack everyone caught in a blast or burst: one attack roll each, but a single damage
 * roll. It respects a mark as long as whoever made the mark is one of the targets.
 */
export function performBlast(
  statBlocks: StatBlocks, step: Step, attackerId: string, power: AttackPower, targetIds: string[],
  { decide, origin }: { decide?: Decide; origin?: Pos },
): Step {
  const damage = power.hit.find((effect) => effect.type === "damage");
  let rolledDamage: number | undefined;
  if (damage?.dice) {
    const { result, rng } = rollDice(step.state.rng, damage.dice, damage.brutal);
    rolledDamage = result;
    step = { ...step, state: { ...step.state, rng } };
  }
  for (const targetId of targetIds) {
    if (getWinner(step.state)) break; // no need to roll against allies any more
    step = performAttack(statBlocks, step, attackerId, power, targetId, "normal", { rolledDamage, decide, origin, together: targetIds });
  }
  return step;
}

/** A 1 always misses. A 20 always hits, and is a critical if the total would have hit anyway. */
export function attackOutcome(roll: number, total: number, defense: number): AttackOutcome {
  if (roll === 1) return "miss";
  if (roll === 20) return total >= defense ? "critical" : "hit";
  return total >= defense ? "hit" : "miss";
}
