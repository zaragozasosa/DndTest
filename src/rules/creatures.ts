import { totalBonus } from "./bonuses";
import type {
  ActionKind, AttackKind, AttackPower, ConditionType, Creature, DamageType, Defense, GameState, Power, StatBlock, StatBlocks, Team,
} from "./types";

const SLOWED_SPEED = 2;
const GUARDED_BONUS = 2;
const SHIELDED_BONUS = 1;

export function getStatBlock(statBlocks: StatBlocks, id: string): StatBlock {
  const statBlock = statBlocks[id];
  if (!statBlock) throw new Error(`No stat block with id "${id}"`);
  return statBlock;
}

export function getCreature(state: GameState, id: string): Creature {
  const creature = state.creatures.find((c) => c.id === id);
  if (!creature) throw new Error(`No creature with id "${id}"`);
  return creature;
}

export const activeCreature = (state: GameState): Creature =>
  getCreature(state, state.turnOrder[state.turnIndex]);

/** Standing, that is. A dying hero isn't. */
export const isAlive = (creature: Creature): boolean => creature.hp > 0;

/** Failed death saves that kill a hero. */
export const DEADLY_FAILURES = 3;

/** A hero at 0 HP who can still be healed. Monsters are defeated right away. */
export const isDying = ({ hp, team, object, deathFailures }: Creature): boolean =>
  hp <= 0 && team === "heroes" && !object && deathFailures < DEADLY_FAILURES;

/** Nobody else can stop in its square. */
export const takesUpSpace = (creature: Creature): boolean => isAlive(creature) || isDying(creature);

/** Fallen, and could be raised from where it fell. */
export const isBones = (statBlocks: StatBlocks, creature: Creature): boolean =>
  !isAlive(creature) && !creature.burned && getStatBlock(statBlocks, creature.statBlockId).leavesBones === true;

/** This much damage, after its weaknesses and resistances. */
export function damageTaken({ vulnerable, resist }: StatBlock, amount: number, type?: DamageType): number {
  if (!type || amount <= 0) return amount;
  return Math.max(0, amount + (vulnerable?.[type] ?? 0) - (resist?.[type] ?? 0));
}

/** At half HP or less, but not defeated. */
export const isBloodied = (statBlocks: StatBlocks, creature: Creature): boolean =>
  isAlive(creature) && creature.hp <= Math.floor(getStatBlock(statBlocks, creature.statBlockId).maxHp / 2);

/** How much HP a healing surge gives back. */
export const surgeValue = (maxHp: number): number => Math.floor(maxHp / 4);

/** The side that has won, or null while both sides are still standing. */
export function getWinner(state: GameState): Team | null {
  const standing = new Set(state.creatures.filter((c) => isAlive(c) && !c.object).map((c) => c.team));
  return standing.size === 1 ? [...standing][0] : null;
}

export const isAttack = (power: Power): power is AttackPower => power.attack !== undefined;

/** Its melee attack for opportunity attacks and the like, or undefined while another weapon is in hand. */
export const basicAttack = (statBlocks: StatBlocks, creature: Creature): AttackPower | undefined =>
  getStatBlock(statBlocks, creature.statBlockId).powers.filter(isAttack).find((power) => power.basic && inHand(creature, power));

/** Is the weapon this power needs, if any, the one in hand? */
export const inHand = ({ wielding }: Creature, { weapon }: Power): boolean => weapon === undefined || weapon === wielding;

/** The weapon a creature uses for its basic attack, which it starts the battle with. */
export const mainWeapon = (statBlock: StatBlock): string | null =>
  statBlock.powers.find((power) => power.basic)?.weapon ?? null;

/** Weapons it carries but isn't holding. */
export const otherWeapons = (statBlocks: StatBlocks, { statBlockId, wielding }: Creature): string[] => {
  const all = getStatBlock(statBlocks, statBlockId).powers.flatMap(({ weapon }) => weapon ?? []);
  return [...new Set(all)].filter((weapon) => weapon !== wielding);
};

/** The action a power would use up. A standard action can stand in for a move action. */
export function actionFor({ actions }: Creature, { action }: Power): ActionKind | null {
  if (actions[action]) return action;
  return action === "move" && actions.standard ? "standard" : null;
}

/** Does the creature have the action, the weapon in hand and, for encounter and daily powers, a use left? */
export const isReady = (state: GameState, creature: Creature, power: Power): boolean =>
  actionFor(creature, power) !== null && inHand(creature, power) && usesLeft(state, creature, power) > 0 &&
  // One eruption at a time.
  !(power.zone?.lasts === "eruption" && state.zones.some((zone) => zone.erupts && zone.sourceId === creature.id));

/** What goes in usedPowers. Two versions of the same power share it. */
export const useIdOf = (power: Power): string => power.sharesUse ?? power.id;

/** Infinity for at-will powers. Daily powers also need one of the uses its side shares. */
export function usesLeft(state: GameState, creature: Creature, power: Power): number {
  if (!power.usage) return Infinity;
  const own = (power.uses ?? 1) - creature.usedPowers.filter((id) => id === useIdOf(power)).length;
  return power.usage === "daily" ? Math.min(own, state.pools[creature.team].dailies) : own;
}

/** Does it hit everyone in an area, instead of one target? */
export const isArea = (power: Power): boolean => ["blast", "burst", "area"].includes(power.target.type);

/** Lets down your guard next to an enemy, like shooting does. */
export const provokesWhenUsed = ({ target, safe }: Power): boolean => !safe && (target.type === "ranged" || target.type === "area");

/** Listed in usedPowers once it has been used, although it comes from a race. */
export const SECOND_CHANCE = "second-chance";

/** Can this creature make an attack that just hit it be rolled again? Immediate actions don't work on your own turn. */
export const canUseSecondChance = (statBlocks: StatBlocks, state: GameState, creature: Creature): boolean =>
  getStatBlock(statBlocks, creature.statBlockId).features?.secondChance === true &&
  !creature.usedPowers.includes(SECOND_CHANCE) &&
  !creature.immediateUsed &&
  !hasCondition(creature, "dazed") &&
  creature.id !== activeCreature(state).id;

/** The same, for the human power. */
export const HEROIC_EFFORT = "heroic-effort";
export const HEROIC_EFFORT_BONUS = 4;

/** It takes no action, so it also works on someone else's turn. */
export const canUseHeroicEffort = (statBlocks: StatBlocks, creature: Creature): boolean =>
  getStatBlock(statBlocks, creature.statBlockId).features?.heroicEffort === true && !creature.usedPowers.includes(HEROIC_EFFORT);

/** At any time in its turn, before or after its standard action. */
export const canSpendActionPoint = (state: GameState, creature: Creature): boolean =>
  state.pools[creature.team].actionPoints > 0 && !creature.extraStandard;

export const hasCondition = (creature: Creature, type: ConditionType): boolean =>
  creature.conditions.some((condition) => condition.type === type);

/** Whoever has this creature marked, unless they have been defeated. */
export function markerOf(state: GameState, creature: Creature): Creature | undefined {
  const mark = creature.conditions.find((condition) => condition.type === "marked");
  const marker = mark && getCreature(state, mark.sourceId);
  return marker && isAlive(marker) ? marker : undefined;
}

export function speedOf(statBlocks: StatBlocks, creature: Creature): number {
  const { speed } = getStatBlock(statBlocks, creature.statBlockId);
  if (hasCondition(creature, "immobilized")) return 0;
  return hasCondition(creature, "slowed") ? Math.min(SLOWED_SPEED, speed) : speed;
}

export function defenseOf(
  statBlocks: StatBlocks, creature: Creature, vs: Defense, kind: AttackKind = "normal",
): number {
  const { defenses, features } = getStatBlock(statBlocks, creature.statBlockId);
  const provoked = kind === "opportunity";
  return defenses[vs] + totalBonus([
    { label: "Second Wind", value: hasCondition(creature, "guarded") ? GUARDED_BONUS : 0 },
    { label: "Artful Dodger", value: provoked && vs === "ac" ? (features?.artfulDodger ?? 0) : 0 },
    { label: "Nimble Reaction", type: "racial", value: provoked && vs === "ac" ? (features?.nimbleReaction ?? 0) : 0 },
    { label: "Heavy Blade Expertise", value: provoked ? (features?.opportunityDefense ?? 0) : 0 },
    { label: "Priest's Shield", type: "power", value: vs === "ac" && hasCondition(creature, "shielded") ? SHIELDED_BONUS : 0 },
  ]);
}
