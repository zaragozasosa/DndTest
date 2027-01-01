import { basicAttack, defenseOf, getCreature, getStatBlock, hasCondition, isAlive, isArea, markerOf } from "../creatures";
import { stackBonuses, totalBonus } from "../bonuses";
import { blockedCorners, distance, hasConcealment, hasLineOfEffect, samePos, wallsBetween } from "../grid";
import type { Advantage, AttackKind, AttackPower, Creature, Bonus, Defense, Dice, GameState, Pos, StatBlocks } from "../types";

const MARK_PENALTY = 2;
const ADVANTAGE_BONUS = 2;
const BLIND_PENALTY = 5;
const CONCEALMENT_PENALTY = 2;
const HIDDEN_PENALTY = 5;
const COVER_PENALTY = 2;
const SUPERIOR_COVER_PENALTY = 5;
const PRONE_PENALTY = 2;
const BRAND_BONUS = 3;
const EXPOSED_BONUS = 2;
const ADVANTAGE_NAMES: Record<Advantage, string> = {
  flanking: "flanking", hidden: "being hidden", dazed: "dazed target", blinded: "blinded target", prone: "prone target", firstStrike: "First Strike",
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
  if (attacker.hiddenFrom.includes(target.id)) return "hidden";
  if (hasCondition(target, "dazed")) return "dazed";
  if (hasCondition(target, "blinded")) return "blinded";
  if (power.target.type === "melee" && hasCondition(target, "prone")) return "prone";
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

/** Is it in the rectangle between the other two? */
const isBetween = ({ x, y }: Pos, a: Pos, b: Pos): boolean =>
  x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x) && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y);

/**
 * The penalty for cover. Walls give it against everything, and other enemies only against ranged
 * attacks. An area measures it from its center, so without an `origin` it is left out.
 */
function coverPenalty(state: GameState, attacker: Creature, power: AttackPower, target: Creature, origin?: Pos): Bonus {
  const { type } = power.target;
  const from = type === "area" ? origin : attacker.pos;
  // Squares next to each other share a corner, so nothing can be in the way.
  if (!from || distance(from, target.pos) <= 1 || (power.target.type === "melee" && power.target.reach === 1)) return { label: "", value: 0 };
  const others = type === "ranged"
    ? state.creatures.filter((c) => c.team !== attacker.team && isAlive(c) && c.id !== target.id && isBetween(c.pos, from, target.pos))
    : [];
  const { count, by } = blockedCorners(from, target.pos, [...wallsBetween(state.map, from, target.pos), ...others.map((c) => c.pos)]);
  if (count === 0) return { label: "", value: 0 };
  const superior = count > 2;
  const behind = others.filter((c) => by.includes(c.pos));
  // Name the creatures if they are the only reason. Walls are easy to see.
  const names = behind.length === by.length ? ` behind ${behind.map((c) => c.name).join(" and ")}` : "";
  return { label: `${superior ? "superior cover" : "cover"}${names}`, value: -(superior ? SUPERIOR_COVER_PENALTY : COVER_PENALTY) };
}

/**
 * The attack bonus against this target. `bonuses` is everything that counts on top
 * of the power's own bonus. To add a new one, add it to the list. `origin` is the center of an area,
 * and `together` is everyone the same attack is made against.
 */
export function attackBonus(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature, kind: AttackKind,
  origin?: Pos, together: string[] = [target.id],
): { bonus: number; advantage: Advantage | null; bonuses: Bonus[] } {
  const { features = {} } = getStatBlock(statBlocks, attacker.statBlockId);
  const advantage = combatAdvantage(statBlocks, state, attacker, power, target);
  const leader = leaderOf(statBlocks, state, attacker);
  const marker = markerOf(state, attacker);
  const branded = target.conditions.some((c) => c.type === "branded" && c.allyId === attacker.id);
  const exposed = target.conditions.some((c) => c.type === "exposed" && c.allyId === attacker.id);
  const emboldened = attacker.conditions.find((c) => c.type === "emboldened");
  const emboldener = emboldened && getCreature(state, emboldened.sourceId);
  const surging = attacker.surging && kind === "normal" && power.action === "standard";
  // An area attack hits everyone there, so there is no need to see anyone.
  const needsSight = !isArea(power);
  const blinded = hasCondition(attacker, "blinded");
  const hidden = target.hiddenFrom.includes(attacker.id);
  const concealed = hasConcealment(state.map, target.pos);
  // Lying down is a disadvantage up close, but it makes you harder to shoot.
  const lowTarget = power.target.type === "ranged" && hasCondition(target, "prone") && distance(attacker.pos, target.pos) > 1;
  const when = (applies: boolean, value = 0) => (applies ? value : 0);

  const bonuses = stackBonuses([
    { label: advantage ? ADVANTAGE_NAMES[advantage] : "", value: when(advantage !== null, ADVANTAGE_BONUS) },
    { label: leader?.name ?? "", value: leader ? leadershipOf(statBlocks, leader)!.bonus : 0 },
    { label: "Combat Superiority", value: when(kind === "opportunity", features.combatSuperiority) },
    { label: "Action Surge", value: when(surging, features.actionSurge) },
    { label: "Nimble Blade", value: when(advantage !== null && power.lightBlade === true, features.nimbleBlade) },
    { label: "Battle Cleric's Lore", value: emboldener ? (getStatBlock(statBlocks, emboldener.statBlockId).features?.battleLore ?? 0) : 0 },
    { label: "Righteous Brand", type: "power", value: when(branded && power.target.type === "melee", BRAND_BONUS) },
    { label: "Lance of Faith", type: "power", value: when(exposed, EXPOSED_BONUS) },
    { label: "the mark", value: when(marker !== undefined && !together.includes(marker.id), -MARK_PENALTY) },
    { label: "being prone", value: when(hasCondition(attacker, "prone"), -PRONE_PENALTY) },
    { label: "a prone target", value: when(lowTarget, -PRONE_PENALTY) },
    // Not seeing the target at all replaces the smaller penalty.
    { label: "being blinded", value: when(needsSight && blinded, -BLIND_PENALTY) },
    { label: "concealment", value: when(needsSight && !blinded && !hidden && concealed, -CONCEALMENT_PENALTY) },
    { label: "a hidden target", value: when(needsSight && !blinded && hidden, -HIDDEN_PENALTY) },
    coverPenalty(state, attacker, power, target, origin),
  ]);
  return { bonus: power.attack.bonus + totalBonus(bonuses), advantage, bonuses };
}

/** The ally next to this creature that forms a shield wall with it, if any. */
export function shieldMate(statBlocks: StatBlocks, state: GameState, creature: Creature): Creature | undefined {
  const hasShield = (c: Creature) => getStatBlock(statBlocks, c.statBlockId).features?.shieldWall !== undefined;
  if (!hasShield(creature)) return undefined;
  return state.creatures.find(
    (ally) => isAlive(ally) && ally.id !== creature.id && ally.team === creature.team && hasShield(ally) && isNextTo(state, ally, creature.pos),
  );
}

/** What its crystals, or whatever else protects it, add to all its defenses. */
export function wardBonus(statBlocks: StatBlocks, state: GameState, creature: Creature): number {
  const ward = getStatBlock(statBlocks, creature.statBlockId).features?.ward;
  return ward ? ward.bonus * state.creatures.filter((c) => isAlive(c) && c.statBlockId === ward.statBlockId).length : 0;
}

/** The defense an attack has to beat, including help from others. */
export function targetDefense(statBlocks: StatBlocks, state: GameState, target: Creature, vs: Defense, kind: AttackKind): number {
  const walled = vs === "ac" && shieldMate(statBlocks, state, target) !== undefined;
  return defenseOf(statBlocks, target, vs, kind) + wardBonus(statBlocks, state, target) + (walled ? getStatBlock(statBlocks, target.statBlockId).features!.shieldWall! : 0);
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
