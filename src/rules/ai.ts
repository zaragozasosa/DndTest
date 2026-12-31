import { attackBonus, damageBonus, sneakAttackDice } from "./combat/modifiers";
import {
  activeCreature, basicAttack, canSpendActionPoint, defenseOf, getCreature, getStatBlock, hasCondition, isAlive, isArea, isAttack, isBloodied,
  isReady, mainWeapon, otherWeapons, provokesWhenUsed,
} from "./creatures";
import { averageDice, maxDice } from "./dice";
import { attackOutcome } from "./combat/attacks";
import { cleaveTarget } from "./combat/effects";
import { blastsFrom, challengerOf, legalNewMoves, legalShifts, opportunityAttackers, routesFor, targetsFrom } from "./combat/legal";
import { spendActionPoint, updateCreature, wield } from "./combat/step";
import { distance, hasConcealment, samePos } from "./grid";
import { inZone, zoneAffects } from "./zones";
import type { Action, Advantage, AttackKind, AttackPower, Creature, Dice, GameState, Pos, StatBlocks } from "./types";

/** Just enough to prefer the shorter walk between equally good attacks. */
const WALKING_PENALTY = 0.001;
/** Small bonus for slowing, pushing and so on, to choose between similar attacks. */
const SIDE_EFFECT_BONUS = 0.02;
/** Worth a few extra steps, but not a worse attack. */
const CONCEALMENT_BONUS = 0.01;
/** Dazing and blinding are worth more: they spoil the target's turn and give everyone combat advantage. */
const DISABLE_BONUS = 0.15;
/** Healing a bloodied ally along the way. */
const HEAL_BONUS = 0.25;
/** Hitting an ally with an area is worse than hitting an enemy is good. */
const ALLY_PENALTY = 1.5;
/** How many squares out of its way a creature goes to avoid a harmful zone. */
const ZONE_DETOUR = 10;
/** How much better an attack has to be to switch weapons for it. */
const SWITCH_PENALTY = 0.05;

/**
 * Pick the active creature's next action. Call it again after each action until
 * it ends the turn. It works for either side, and never looks at future dice.
 */
export function chooseAction(statBlocks: StatBlocks, state: GameState): Action {
  const { actions, movementLeft } = activeCreature(state);
  const action = planAction(statBlocks, state);
  if (action.type === "endTurn") return readyMainWeapon(statBlocks, state) ?? action;
  if (movementLeft === 0 && actions.move) return action;
  // It plans whole moves, so it gives up whatever is left of the last one.
  return action.type === "move" ? { ...action, newMove: true } : action;
}

/** With a minor action to spare, get ready for opportunity attacks. */
function readyMainWeapon(statBlocks: StatBlocks, state: GameState): Action | undefined {
  const creature = activeCreature(state);
  const weapon = mainWeapon(getStatBlock(statBlocks, creature.statBlockId));
  if (weapon === null || weapon === creature.wielding || !creature.actions.minor) return undefined;
  return { type: "switchWeapon", creatureId: creature.id, weapon };
}

/** A weapon worth switching to first, because it allows a better attack this turn. */
function betterWeapon(statBlocks: StatBlocks, state: GameState, current: AttackPlan | null): string | undefined {
  const creature = activeCreature(state);
  // A dazed creature would have nothing left to attack with.
  if (!creature.actions.minor || hasCondition(creature, "dazed")) return undefined;
  return otherWeapons(statBlocks, creature).find((weapon) => {
    const spent = updateCreature(state, creature.id, { actions: { ...creature.actions, minor: false } });
    const switched = wield(spent, creature.id, weapon);
    const plan = bestAttack(statBlocks, switched, activeCreature(switched));
    return plan !== null && (current === null || plan.score > current.score + SWITCH_PENALTY);
  });
}

function planAction(statBlocks: StatBlocks, state: GameState): Action {
  const creature = activeCreature(state);
  const creatureId = creature.id;

  // Healing comes first: it may only cost a minor action.
  const healing = bestHeal(statBlocks, state, creature);
  if (healing) return { type: "usePower", creatureId, ...healing };
  if (!creature.actions.standard) {
    // Spend an action point as soon as it would buy another attack.
    if (canSpendActionPoint(state, creature)) {
      const refreshed = spendActionPoint(state, creature);
      if (bestAttack(statBlocks, refreshed, activeCreature(refreshed))) return { type: "spendActionPoint", creatureId };
    }
    return { type: "endTurn", creatureId };
  }

  const attack = bestAttack(statBlocks, state, creature);
  const weapon = betterWeapon(statBlocks, state, attack);
  if (weapon) return { type: "switchWeapon", creatureId, weapon };
  if (attack) {
    return attack.how === "stay"
      ? { type: "usePower", creatureId, powerId: attack.power.id, targetId: attack.target.id, to: attack.center }
      : { type: attack.how, creatureId, to: attack.from };
  }

  const to = approach(statBlocks, state, creature);
  return to ? { type: "move", creatureId, to } : { type: "endTurn", creatureId };
}

/** A healing power to use on a bloodied ally, or on itself: the first one ready, on whoever is worst off. */
function bestHeal(
  statBlocks: StatBlocks, state: GameState, creature: Creature,
): { powerId: string; targetId: string } | undefined {
  const share = (c: Creature) => c.hp / getStatBlock(statBlocks, c.statBlockId).maxHp;
  for (const power of getStatBlock(statBlocks, creature.statBlockId).powers) {
    if (isAttack(power) || power.target.type === "teleport" || !isReady(state, creature, power)) continue;
    const target = targetsFrom(statBlocks, state, creature, creature.pos, power)
      .filter((c) => isBloodied(statBlocks, c))
      .sort((a, b) => share(a) - share(b))[0];
    if (target) return { powerId: power.id, targetId: target.id };
  }
  return undefined;
}

const readyAttacks = (statBlocks: StatBlocks, state: GameState, creature: Creature): AttackPower[] =>
  getStatBlock(statBlocks, creature.statBlockId).powers.filter(isAttack).filter((power) => isReady(state, creature, power));

interface AttackPlan {
  how: "stay" | "move" | "shift";
  from: Pos;
  power: AttackPower;
  target: Creature;
  /** Where to aim, for a blast. */
  center?: Pos;
  score: number;
}

/**
 * The best attack available this turn, moving or shifting first if the move action is still unused.
 * Scores compare shares of remaining HP, so weakened targets get finished off, and weakened
 * creatures take fewer risks.
 */
function bestAttack(statBlocks: StatBlocks, state: GameState, creature: Creature): AttackPlan | null {
  // A dazed creature can move or attack, but not both.
  const canMove = creature.actions.move && !hasCondition(creature, "dazed");
  const positions = [
    { how: "stay" as const, pos: creature.pos, cost: 0, provokes: [] as string[], hazards: [] as string[] },
    ...(canMove ? legalNewMoves(statBlocks, state) : []).map((move) => ({ ...move, how: "move" as const })),
    ...(canMove ? legalShifts(state) : []).map((shift) => ({ ...shift, how: "shift" as const })),
  ];
  const riskFrom = (enemy: Creature, kind: AttackKind) =>
    damageShare(statBlocks, state, enemy, basicAttack(statBlocks, enemy)!, creature, kind);
  /** Zones hurt whoever enters them, and some hurt whoever stays. */
  const zoneRisk = (hazards: string[], pos: Pos) =>
    state.zones
      .filter((zone) => hazards.includes(zone.id) || (zone.endTurn && zoneAffects(zone, creature) && inZone(zone, pos)))
      .reduce((sum, zone) => sum + Math.min(1, zone.damage / creature.hp) + (zone.slows ? SIDE_EFFECT_BONUS : 0), 0);
  const shiftChallenger = challengerOf(statBlocks, state, creature, creature.pos);

  let best: AttackPlan | null = null;
  for (const power of readyAttacks(statBlocks, state, creature)) {
    for (const { how, pos, cost, provokes, hazards } of positions) {
      // Distant areas reach far enough already, and there are too many ways to aim them.
      if (power.target.type === "area" && how !== "stay") continue;
      const options: { targets: Creature[]; center?: Pos }[] = isArea(power)
        ? blastsFrom(statBlocks, state, creature, pos, power)
        : targetsFrom(statBlocks, state, creature, pos, power).map((target) => ({ targets: [target] }));
      if (options.length === 0) continue;

      // Getting there: opportunity attacks may hurt, and some stop the move entirely.
      const provoked = provokes.map((id) => getCreature(state, id));
      let risk = provoked.reduce((sum, enemy) => sum + riskFrom(enemy, "opportunity"), zoneRisk(hazards, pos));
      let arrives = 1;
      for (const enemy of provoked) {
        if (getStatBlock(statBlocks, enemy.statBlockId).features?.combatSuperiority === undefined) continue;
        arrives *= 1 - hitChance(statBlocks, state, enemy, basicAttack(statBlocks, enemy)!, creature, "opportunity").hit;
      }
      const challengedForShift = how === "shift" && shiftChallenger !== undefined;
      if (challengedForShift) risk += riskFrom(shiftChallenger, "challenge");

      // Attacking from there, which may flank the target.
      const inPlace = { ...creature, pos };
      if (provokesWhenUsed(power)) {
        for (const enemy of opportunityAttackers(statBlocks, state, creature, pos)) {
          if (!provokes.includes(enemy.id)) risk += riskFrom(enemy, "opportunity");
        }
      }
      const challenger = challengedForShift ? undefined : challengerOf(statBlocks, state, creature, pos);

      for (const { targets, center } of options) {
        const ignored = challenger && !targets.some((target) => target.id === challenger.id);
        const challengeRisk = ignored ? riskFrom(challenger, "challenge") : 0;
        const gain = targets.reduce(
          (sum, target) =>
            sum + (target.team === creature.team ? -ALLY_PENALTY : 1) *
            (damageShare(statBlocks, state, inPlace, power, target, "normal") +
            sideEffects(statBlocks, state, inPlace, power, target)),
          power.effect ? HEAL_BONUS * bloodiedFriends(statBlocks, state, creature) : 0,
        );
        const hidden = hasConcealment(state.map, pos) ? CONCEALMENT_BONUS : 0;
        const score = gain * arrives - risk - challengeRisk + hidden - cost * WALKING_PENALTY;
        if (!best || score > best.score) best = { how, from: pos, power, target: targets[0], center, score };
      }
    }
  }
  return best;
}

/** Chances, from 0 to 1. `hit` includes criticals. */
function hitChance(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature, kind: AttackKind,
): { hit: number; critical: number; advantage: Advantage | null } {
  const { bonus, advantage } = attackBonus(statBlocks, state, attacker, power, target, kind);
  const defense = defenseOf(statBlocks, target, power.attack.vs, kind);
  let hits = 0;
  let criticals = 0;
  for (let roll = 1; roll <= 20; roll++) {
    const outcome = attackOutcome(roll, roll + bonus, defense);
    if (outcome !== "miss") hits++;
    if (outcome === "critical") criticals++;
  }
  return { hit: hits / 20, critical: criticals / 20, advantage };
}

/** Average damage to the target per use, counting misses and criticals. */
export function expectedDamage(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature,
  kind: AttackKind = "normal",
): number {
  const { hit, critical, advantage } = hitChance(statBlocks, state, attacker, power, target, kind);
  const average = (dice?: Dice) => dice === undefined ? 0 : (hit - critical) * averageDice(dice) + critical * maxDice(dice);
  const sneakAttack = sneakAttackDice(statBlocks, attacker, advantage);
  const total = power.hit.reduce(
    (total, effect) => {
      if (effect.type !== "damage") return total;
      const onMiss = power.halfOnMiss ? ((1 - hit) * ((effect.dice ? averageDice(effect.dice) : 0) + effect.bonus)) / 2 : 0;
      return total + hit * effect.bonus + average(effect.dice) + onMiss;
    },
    (1 - hit) * (power.missDamage ?? 0) + (sneakAttack ? average(sneakAttack) : 0) + hit * damageBonus(statBlocks, attacker, power, advantage),
  );
  return hasCondition(attacker, "weakened") ? total / 2 : total;
}

/** Share of the target's remaining HP an attack should remove, from 0 to 1. */
const damageShare = (
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature, kind: AttackKind,
): number => Math.min(1, expectedDamage(statBlocks, state, attacker, power, target, kind) / target.hp);

const bloodiedFriends = (statBlocks: StatBlocks, state: GameState, creature: Creature): number =>
  state.creatures.filter((c) => c.team === creature.team && isBloodied(statBlocks, c)).length;

/** What a power's extra effects are worth, on the same scale as damageShare. */
function sideEffects(
  statBlocks: StatBlocks, state: GameState, creature: Creature, power: AttackPower, target: Creature,
): number {
  const value = power.hit.reduce((sum, effect) => {
    if (effect.type === "damage") return sum;
    const disables = effect.type === "condition" && ["dazed", "blinded", "weakened"].includes(effect.condition);
    if (disables) return sum + DISABLE_BONUS;
    if (effect.type === "healAlly" && bloodiedFriends(statBlocks, state, creature) > 0) return sum + HEAL_BONUS;
    if (effect.type !== "damageAnother") return sum + SIDE_EFFECT_BONUS;
    const other = cleaveTarget(state, creature, creature.pos, target.id);
    return other ? sum + Math.min(1, effect.amount / other.hp) : sum;
  }, 0);
  return value * hitChance(statBlocks, state, creature, power, target, "normal").hit;
}

/** Where to move when nothing can be attacked this turn, or null to stay put. */
function approach(statBlocks: StatBlocks, state: GameState, creature: Creature): Pos | null {
  const powers = readyAttacks(statBlocks, state, creature);
  const moves = legalNewMoves(statBlocks, state);

  // Follow the shortest route to a square it could attack from, as far as it can get this move.
  const goal = routesFor(statBlocks, state, creature, Infinity)
    .sort((a, b) => a.cost - b.cost + ZONE_DETOUR * (a.hazards.length - b.hazards.length))
    .find(({ pos }) => powers.some((power) => targetsFrom(statBlocks, state, creature, pos, power).length > 0));
  const step = goal?.path.findLast((pos) => moves.some((move) => samePos(move.pos, pos)));
  if (step) return step;

  // Every route is blocked, so just get closer if possible.
  const enemies = state.creatures.filter((other) => isAlive(other) && other.team !== creature.team);
  const gap = (pos: Pos) => Math.min(...enemies.map((enemy) => distance(enemy.pos, pos)));
  const closest = moves.sort((a, b) => gap(a.pos) - gap(b.pos) || a.cost - b.cost)[0];
  return closest && gap(closest.pos) < gap(creature.pos) ? closest.pos : null;
}
