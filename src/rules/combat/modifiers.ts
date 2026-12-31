import { basicAttack, getStatBlock, hasCondition, isAlive, isArea, markerOf } from "../creatures";
import { stackBonuses, totalBonus } from "../bonuses";
import { distance, hasConcealment, hasLineOfEffect, samePos } from "../grid";
import type { Advantage, AttackKind, AttackPower, Creature, Bonus, Dice, GameState, Pos, StatBlocks } from "../types";

const MARK_PENALTY = 2;
const ADVANTAGE_BONUS = 2;
const BLIND_PENALTY = 5;
const CONCEALMENT_PENALTY = 2;
const BRAND_BONUS = 3;
const EXPOSED_BONUS = 2;
const ADVANTAGE_NAMES: Record<Advantage, string> = {
  flanking: "flanking", dazed: "dazed target", blinded: "blinded target", firstStrike: "First Strike",
};

const canFlank = (creature: Creature): boolean => !hasCondition(creature, "dazed") && !hasCondition(creature, "blinded");

export const isNextTo = (state: GameState, creature: Creature, pos: Pos): boolean =>
  distance(creature.pos, pos) <= 1 && hasLineOfEffect(state.map, creature.pos, pos);

/** The ally directly across the target, if the two of them are flanking it. */
export function flankingPartner(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, target: Creature,
): Creature | undefined {
  if (!canFlank(attacker) || !isNextTo(state, attacker, target.pos)) return undefined;
  const across = { x: 2 * target.pos.x - attacker.pos.x, y: 2 * target.pos.y - attacker.pos.y };
  return state.creatures.find(
    (ally) =>
      isAlive(ally) &&
      ally.id !== attacker.id &&
      ally.team === attacker.team &&
      samePos(ally.pos, across) &&
      canFlank(ally) &&
      basicAttack(statBlocks, ally) !== undefined &&
      isNextTo(state, ally, target.pos),
  );
}

/** Why the attacker has combat advantage with this power, or null if it doesn't. */
export function combatAdvantage(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature,
): Advantage | null {
  if (power.target.type === "melee" && flankingPartner(statBlocks, state, attacker, target)) return "flanking";
  if (hasCondition(target, "dazed")) return "dazed";
  if (hasCondition(target, "blinded")) return "blinded";
  const { features } = getStatBlock(statBlocks, attacker.statBlockId);
  return features?.firstStrike && !target.hasActed ? "firstStrike" : null;
}

/** The ally whose leadership helps this creature the most, if any is near enough. */
function leaderOf(statBlocks: StatBlocks, state: GameState, creature: Creature): Creature | undefined {
  const bonus = (ally: Creature) => leadershipOf(statBlocks, ally)?.bonus ?? 0;
  return state.creatures
    .filter((ally) => isAlive(ally) && ally.id !== creature.id && ally.team === creature.team)
    .filter((ally) => distance(ally.pos, creature.pos) <= (leadershipOf(statBlocks, ally)?.range ?? -1))
    .sort((a, b) => bonus(b) - bonus(a))[0];
}

const leadershipOf = (statBlocks: StatBlocks, creature: Creature) =>
  getStatBlock(statBlocks, creature.statBlockId).features?.leadership;

/**
 * The attack bonus against this target. `bonuses` is everything that counts on top
 * of the power's own bonus. To add a new one, add it to the list.
 */
export function attackBonus(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature, kind: AttackKind,
): { bonus: number; advantage: Advantage | null; bonuses: Bonus[] } {
  const { features = {} } = getStatBlock(statBlocks, attacker.statBlockId);
  const advantage = combatAdvantage(statBlocks, state, attacker, power, target);
  const leader = leaderOf(statBlocks, state, attacker);
  const marker = markerOf(state, attacker);
  const branded = target.conditions.some((c) => c.type === "branded" && c.allyId === attacker.id);
  const exposed = target.conditions.some((c) => c.type === "exposed" && c.allyId === attacker.id);
  const surging = attacker.surging && kind === "normal" && power.action === "standard";
  // An area attack hits everyone there, so there is no need to see anyone.
  const needsSight = !isArea(power);
  const blinded = hasCondition(attacker, "blinded");
  const concealed = hasConcealment(state.map, target.pos);
  const when = (applies: boolean, value = 0) => (applies ? value : 0);

  const bonuses = stackBonuses([
    { label: advantage ? ADVANTAGE_NAMES[advantage] : "", value: when(advantage !== null, ADVANTAGE_BONUS) },
    { label: leader?.name ?? "", value: leader ? leadershipOf(statBlocks, leader)!.bonus : 0 },
    { label: "Combat Superiority", value: when(kind === "opportunity", features.combatSuperiority) },
    { label: "Action Surge", value: when(surging, features.actionSurge) },
    { label: "Nimble Blade", value: when(advantage !== null && power.lightBlade === true, features.nimbleBlade) },
    { label: "Righteous Brand", type: "power", value: when(branded && power.target.type === "melee", BRAND_BONUS) },
    { label: "Lance of Faith", type: "power", value: when(exposed, EXPOSED_BONUS) },
    { label: "the mark", value: when(marker !== undefined && marker.id !== target.id, -MARK_PENALTY) },
    // Not seeing the target at all replaces the smaller penalty.
    { label: "being blinded", value: when(needsSight && blinded, -BLIND_PENALTY) },
    { label: "concealment", value: when(needsSight && !blinded && concealed, -CONCEALMENT_PENALTY) },
  ]);
  return { bonus: power.attack.bonus + totalBonus(bonuses), advantage, bonuses };
}

/** Fixed damage a hit deals on top of the power's own, besides Sneak Attack. */
export function damageBonus(
  statBlocks: StatBlocks, attacker: Creature, power: AttackPower, advantage: Advantage | null,
): number {
  const { features = {} } = getStatBlock(statBlocks, attacker.statBlockId);
  return totalBonus([
    { label: "Light Blade Expertise", value: advantage && power.lightBlade ? (features.lightBladeDamage ?? 0) : 0 },
  ]);
}

/** The extra dice a hit would deal, if Sneak Attack applies and hasn't been used this round. */
export function sneakAttackDice(
  statBlocks: StatBlocks, attacker: Creature, advantage: Advantage | null,
): Dice | undefined {
  if (!advantage || attacker.sneakAttackUsed) return undefined;
  return getStatBlock(statBlocks, attacker.statBlockId).features?.sneakAttack;
}
