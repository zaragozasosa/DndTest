import { attackBonus, damageBonus, shieldMate, sneakAttackDice, targetDefense } from "./combat/modifiers";
import {
  activeCreature, basicAttack, canSpendActionPoint, damageTaken, getCreature, getStatBlock, hasCondition, isAlive, isArea, isAttack, isBloodied, isDying,
  isReady, mainWeapon, otherWeapons, provokesWhenUsed,
} from "./creatures";
import { averageDice, maxDice } from "./dice";
import { attackOutcome } from "./combat/attacks";
import { cleaveTarget, forcedPath } from "./combat/effects";
import { searchable } from "./combat/hiding";
import { blastsFrom, challengerOf, legalNewMoves, legalShifts, legalTargets, opportunityAttackers, routesFor, stepSquares, targetsFrom, type Blast } from "./combat/legal";
import { spendActionPoint, updateCreature, wield } from "./combat/step";
import { distance, hasConcealment, hidingPlace, isLost, samePos } from "./grid";
import { inZone, zoneAffects, zonesEntered } from "./zones";
import type { Action, Advantage, AttackKind, AttackPower, Creature, Dice, GameState, Pos, StatBlocks, Zone } from "./types";

/** Just enough to prefer the shorter walk between equally good attacks. */
const WALKING_PENALTY = 0.001;
/** Small bonus for slowing, pushing and so on, to choose between similar attacks. */
const SIDE_EFFECT_BONUS = 0.02;
/** Worth a few extra steps, but not a worse attack. */
const CONCEALMENT_BONUS = 0.01;
/** Staying in a shield wall. */
const SHIELD_WALL_BONUS = 0.08;
/** Dazing and blinding are worth more: they spoil the target's turn and give everyone combat advantage. */
const DISABLE_BONUS = 0.15;
/** How many turns ongoing damage lasts on average, when 11 of the 20 rolls are a save. */
const ONGOING_TURNS = 20 / 11;
/** Healing a bloodied ally along the way. */
const HEAL_BONUS = 0.25;
/** Hitting an ally with an area is worse than hitting an enemy is good. */
const ALLY_PENALTY = 1.5;
/** How many squares out of its way a creature goes to avoid a harmful zone. */
const ZONE_DETOUR = 10;
/** What an area attack where someone hid is worth, compared to one on someone in plain view. */
const GUESS_VALUE = 0.5;
/** How much better an attack has to be to switch weapons for it. */
const SWITCH_PENALTY = 0.05;

/**
 * Pick the active creature's next action. Call it again after each action until
 * it ends the turn. It works for either side, and never looks at future dice.
 */
export function chooseAction(statBlocks: StatBlocks, state: GameState): Action {
  const { actions, movementLeft } = activeCreature(state);
  const action = planAction(statBlocks, state);
  if (action.type === "endTurn") return leaveEruption(statBlocks, state) ?? readyMainWeapon(statBlocks, state) ?? action;
  if (movementLeft === 0 && actions.move) return action;
  // It plans whole moves, so it gives up whatever is left of the last one.
  return action.type === "move" ? { ...action, newMove: true } : action;
}

/** Don't end the turn where something is about to erupt, if there is a move left and a safe way out. */
function leaveEruption(statBlocks: StatBlocks, state: GameState): Action | undefined {
  const creature = activeCreature(state);
  const danger = (pos: Pos) => state.zones.some((zone) => zone.erupts && zoneAffects(zone, creature) && inZone(zone, pos));
  if (!creature.actions.move || !danger(creature.pos)) return undefined;
  const out = legalNewMoves(statBlocks, state)
    .filter(({ pos, provokes, hazards }) => !danger(pos) && provokes.length === 0 && hazards.length === 0)
    .sort((a, b) => a.cost - b.cost)[0];
  return out && { type: "move", creatureId: creature.id, to: out.pos, newMove: true };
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
  const prone = hasCondition(creature, "prone");
  // It costs nothing extra, unless being dazed means choosing between that and an attack.
  if (prone && creature.actions.move && !hasCondition(creature, "dazed")) return { type: "standUp", creatureId };
  const raising = bestRaise(statBlocks, state, creature);
  if (raising) return { type: "usePower", creatureId, ...raising };
  if (!creature.actions.standard) {
    // Spend an action point as soon as it would buy another attack.
    if (canSpendActionPoint(state, creature)) {
      const refreshed = spendActionPoint(state, creature);
      if (bestAttack(statBlocks, refreshed, activeCreature(refreshed))) return { type: "spendActionPoint", creatureId };
    }
    return { type: "endTurn", creatureId };
  }

  const lost = worthFinding(statBlocks, state, creature);
  if (lost) return { type: "search", creatureId, targetId: lost.id };

  const eruption = bestEruption(statBlocks, state, creature);
  if (eruption) return { type: "usePower", creatureId, ...eruption };

  const attack = bestAttack(statBlocks, state, creature);
  const weapon = betterWeapon(statBlocks, state, attack);
  if (weapon) return { type: "switchWeapon", creatureId, weapon };
  if (attack) {
    return attack.how === "stay"
      ? { type: "usePower", creatureId, powerId: attack.power.id, targetId: attack.target.id, to: attack.center, alsoTargetId: attack.alsoTarget?.id }
      : { type: attack.how, creatureId, to: attack.from };
  }

  if (prone) return { type: "standUp", creatureId };

  // With two actions it would rush far ahead of its allies, so it only uses its move.
  const { features } = getStatBlock(statBlocks, creature.statBlockId);
  if (features?.twoActions && !creature.actions.move) return { type: "endTurn", creatureId };
  const charge = bestCharge(statBlocks, state, creature);
  if (charge) return { type: "usePower", creatureId, ...charge };
  const to = approach(statBlocks, state, creature);
  return to ? { type: "move", creatureId, to } : { type: "endTurn", creatureId };
}

/**
 * Someone hidden in a thicket that it could attack this turn, if it found them. A dazed creature has better things
 * to do. It goes by where they hid, because it doesn't know if they are still there.
 */
function worthFinding(statBlocks: StatBlocks, state: GameState, creature: Creature): Creature | undefined {
  if (!creature.actions.minor || hasCondition(creature, "dazed")) return undefined;
  return searchable(state, creature).find((hider) => {
    const found = updateCreature(state, hider.id, { pos: hidingPlace(hider), hiddenFrom: [] });
    const spots = [creature.pos, ...(creature.actions.move ? legalNewMoves(statBlocks, found).map(({ pos }) => pos) : [])];
    return readyAttacks(statBlocks, found, creature).some((power) =>
      spots.some((pos) => targetsFrom(statBlocks, found, creature, pos, power).some(({ id }) => id === hider.id)));
  });
}

/** Who it means to hit with a blast: enemies it can see, allies in the way, and guesses, taken to be where they hid. */
const aimedAt = (state: GameState, creature: Creature, { targets, guesses }: Blast): Creature[] => [
  ...targets.filter((c) => !isLost(state, c, creature)),
  ...guesses.map((c) => ({ ...c, pos: hidingPlace(c) })),
];

/** With nobody in reach, run at whoever it would hurt the most, by the safest way. */
function bestCharge(
  statBlocks: StatBlocks, state: GameState, creature: Creature,
): { powerId: string; targetId: string; to: Pos } | undefined {
  const power = getStatBlock(statBlocks, creature.statBlockId).powers.filter(isAttack).find(({ charge }) => charge);
  if (!power) return undefined;
  return legalTargets(statBlocks, state, power)
    .flatMap((target) => stepSquares(statBlocks, state, power, target.id).map(({ pos, provokes, hazards }) => ({
      powerId: power.id, targetId: target.id, to: pos, danger: provokes.length + hazards.length,
      share: damageShare(statBlocks, state, { ...creature, pos }, power, target, "normal"),
    })))
    .sort((a, b) => a.danger - b.danger || b.share - a.share)
    .map(({ powerId, targetId, to }) => ({ powerId, targetId, to }))[0];
}

/** A healing power to use on a bloodied or dying ally, or on itself: the first one ready, on whoever is worst off. */
function bestHeal(
  statBlocks: StatBlocks, state: GameState, creature: Creature,
): { powerId: string; targetId: string } | undefined {
  const share = (c: Creature) => c.hp / getStatBlock(statBlocks, c.statBlockId).maxHp;
  for (const power of getStatBlock(statBlocks, creature.statBlockId).powers) {
    if (isAttack(power) || isArea(power) || ["teleport", "fallen"].includes(power.target.type) || !isReady(state, creature, power)) continue;
    const target = targetsFrom(statBlocks, state, creature, creature.pos, power)
      .filter((c) => isBloodied(statBlocks, c) || isDying(c))
      .sort((a, b) => share(a) - share(b))[0];
    if (target) return { powerId: power.id, targetId: target.id };
  }
  return undefined;
}

/** Where to start an eruption: wherever it catches the most enemies. Not while someone could punish it. */
function bestEruption(
  statBlocks: StatBlocks, state: GameState, creature: Creature,
): { powerId: string; targetId: string; to: Pos } | undefined {
  if (opportunityAttackers(statBlocks, state, creature, creature.pos).length > 0) return undefined;
  for (const power of getStatBlock(statBlocks, creature.statBlockId).powers) {
    if (power.zone?.lasts !== "eruption" || !isReady(state, creature, power)) continue;
    const value = (targets: Creature[]) => targets.reduce((sum, c) => sum + (isLost(state, c, creature) ? GUESS_VALUE : 1), 0);
    const blast = blastsFrom(statBlocks, state, creature, creature.pos, power)
      .map((option) => ({ center: option.center, targets: aimedAt(state, creature, option) }))
      .sort((a, b) => value(b.targets) - value(a.targets))[0];
    if (blast) return { powerId: power.id, targetId: blast.targets[0].id, to: blast.center };
  }
  return undefined;
}

/** Raise the fallen ally closest to an enemy. A dazed creature would rather attack. */
function bestRaise(
  statBlocks: StatBlocks, state: GameState, creature: Creature,
): { powerId: string; targetId: string } | undefined {
  if (hasCondition(creature, "dazed") && creature.actions.standard) return undefined;
  const enemies = state.creatures.filter((c) => isAlive(c) && c.team !== creature.team);
  const gap = (c: Creature) => Math.min(...enemies.map((enemy) => distance(enemy.pos, c.pos)));
  for (const power of getStatBlock(statBlocks, creature.statBlockId).powers) {
    if (power.target.type !== "fallen" || !isReady(state, creature, power)) continue;
    const target = targetsFrom(statBlocks, state, creature, creature.pos, power).sort((a, b) => gap(a) - gap(b))[0];
    if (target) return { powerId: power.id, targetId: target.id };
  }
  return undefined;
}

/** Charging has rules of its own: see bestCharge. */
const readyAttacks = (statBlocks: StatBlocks, state: GameState, creature: Creature): AttackPower[] =>
  getStatBlock(statBlocks, creature.statBlockId).powers.filter(isAttack).filter((power) => !power.charge && isReady(state, creature, power));

interface AttackPlan {
  how: "stay" | "move" | "shift";
  from: Pos;
  power: AttackPower;
  target: Creature;
  /** For powers that can attack two. */
  alsoTarget?: Creature;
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
  const zoneRisk = (hazards: string[], pos: Pos, stays: boolean) =>
    state.zones
      // Whoever attacks without moving can still walk out of an eruption afterwards.
      .filter((zone) => hazards.includes(zone.id) || ((zone.endTurn || (zone.erupts && !stays)) && zoneAffects(zone, creature) && inZone(zone, pos)))
      .reduce((sum, zone) => sum + Math.min(1, damageTaken(getStatBlock(statBlocks, creature.statBlockId), zone.damage, zone.damageType) / creature.hp) + (zone.slows ? SIDE_EFFECT_BONUS : 0), 0);
  const shiftChallenger = challengerOf(statBlocks, state, creature, creature.pos);

  let best: AttackPlan | null = null;
  for (const power of readyAttacks(statBlocks, state, creature)) {
    for (const { how, pos, cost, provokes, hazards } of positions) {
      // Distant areas reach far enough already, and there are too many ways to aim them.
      if (power.target.type === "area" && how !== "stay") continue;
      const options: { targets: Creature[]; center?: Pos }[] = isArea(power)
        ? blastsFrom(statBlocks, state, creature, pos, power).map((blast) => ({ center: blast.center, targets: aimedAt(state, creature, blast) }))
        : targetsFrom(statBlocks, state, creature, pos, power).map((target) => ({ targets: [target] }));
      if (options.length === 0) continue;

      // Getting there: opportunity attacks may hurt, and some stop the move entirely.
      const provoked = provokes.map((id) => getCreature(state, id));
      let risk = provoked.reduce((sum, enemy) => sum + riskFrom(enemy, "opportunity"), zoneRisk(hazards, pos, how === "stay"));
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

      const worth = (target: Creature, center?: Pos) =>
        damageShare(statBlocks, state, inPlace, power, target, "normal", center) + sideEffects(statBlocks, state, inPlace, power, target, center);
      if (power.maxTargets && options.length > 1) {
        const ranked = options.map(({ targets: [target] }) => ({ target, value: worth(target) })).sort((a, b) => b.value - a.value);
        options.splice(0, options.length, { targets: ranked.slice(0, power.maxTargets).map(({ target }) => target) });
      }

      for (const { targets, center } of options) {
        const ignored = challenger && !targets.some((target) => target.id === challenger.id);
        const challengeRisk = ignored ? riskFrom(challenger, "challenge") : 0;
        const gain = targets.reduce(
          (sum, target) =>
            sum + (target.team === creature.team ? -ALLY_PENALTY : isLost(state, target, creature) ? GUESS_VALUE : 1) * worth(target, center),
          power.effect ? HEAL_BONUS * bloodiedFriends(statBlocks, state, creature) : 0,
        );
        const hidden = hasConcealment(state.map, pos) ? CONCEALMENT_BONUS : 0;
        const walled = shieldMate(statBlocks, state, inPlace) ? SHIELD_WALL_BONUS : 0;
        const score = gain * arrives - risk - challengeRisk + hidden + walled - cost * WALKING_PENALTY;
        if (!best || score > best.score) best = { how, from: pos, power, target: targets[0], alsoTarget: power.maxTargets && targets[1], center, score };
      }
    }
  }
  return best;
}

/** Chances, from 0 to 1. `hit` includes criticals. */
function hitChance(
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature, kind: AttackKind,
  origin?: Pos,
): { hit: number; critical: number; advantage: Advantage | null } {
  const { bonus, advantage } = attackBonus(statBlocks, state, attacker, power, target, kind, origin);
  const defense = targetDefense(statBlocks, state, target, power.attack.vs, kind);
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
  kind: AttackKind = "normal", origin?: Pos,
): number {
  const { hit, critical, advantage } = hitChance(statBlocks, state, attacker, power, target, kind, origin);
  const average = (dice?: Dice, brutal?: number) => dice === undefined ? 0 : (hit - critical) * averageDice(dice, brutal) + critical * maxDice(dice);
  const sneakAttack = sneakAttackDice(statBlocks, attacker, advantage);
  const block = getStatBlock(statBlocks, target.statBlockId);
  const total = power.hit.reduce(
    (total, effect) => {
      if (effect.type !== "damage") return total;
      const usual = (effect.dice ? averageDice(effect.dice, effect.brutal) : 0) + effect.bonus;
      const highCrit = effect.critDice ? critical * averageDice(effect.critDice, effect.brutal) : 0;
      const change = (amount: number) => damageTaken(block, amount, effect.damageType) - amount;
      const onMiss = power.halfOnMiss ? (1 - hit) * (usual / 2 + change(usual / 2)) : 0;
      return total + hit * (effect.bonus + change(usual)) + average(effect.dice, effect.brutal) + highCrit + onMiss;
    },
    (1 - hit) * (power.missDamage ?? 0) + (sneakAttack ? average(sneakAttack) : 0) + hit * damageBonus(statBlocks, attacker, power, advantage),
  );
  return hasCondition(attacker, "weakened") ? total / 2 : total;
}

/** Share of the target's remaining HP an attack should remove, from 0 to 1. */
const damageShare = (
  statBlocks: StatBlocks, state: GameState, attacker: Creature, power: AttackPower, target: Creature, kind: AttackKind,
  origin?: Pos,
): number => Math.min(1, expectedDamage(statBlocks, state, attacker, power, target, kind, origin) / target.hp);

const bloodiedFriends = (statBlocks: StatBlocks, state: GameState, creature: Creature): number =>
  state.creatures.filter((c) => c.team === creature.team && (isBloodied(statBlocks, c) || isDying(c))).length;

/** What a power's extra effects are worth, on the same scale as damageShare. */
function sideEffects(
  statBlocks: StatBlocks, state: GameState, creature: Creature, power: AttackPower, target: Creature, origin?: Pos,
): number {
  const value = power.hit.reduce((sum, effect) => {
    if (effect.type === "damage") return sum;
    const disables = effect.type === "condition" &&
      (["dazed", "blinded", "weakened"].includes(effect.condition) || (effect.condition === "prone" && !hasCondition(target, "prone")));
    if (disables) return sum + DISABLE_BONUS;
    if (effect.type === "ongoing") {
      if (target.conditions.some(({ ongoing }) => ongoing?.damageType === effect.damageType)) return sum;
      const each = damageTaken(getStatBlock(statBlocks, target.statBlockId), effect.amount, effect.damageType);
      return sum + Math.min(1, (each * ONGOING_TURNS) / target.hp);
    }
    if (effect.type === "flee") {
      // Whoever stands next to it gets a free attack as it runs.
      const free = opportunityAttackers(statBlocks, state, target, target.pos);
      return free.reduce(
        (total, ally) => total + damageShare(statBlocks, state, ally, basicAttack(statBlocks, ally)!, target, "opportunity"),
        sum + SIDE_EFFECT_BONUS,
      );
    }
    if (effect.type === "push" || effect.type === "pull" || effect.type === "pushAndFollow") {
      const [squares, way] = effect.type === "pushAndFollow" ? [1, "away" as const] : [effect.squares, effect.type === "push" ? "away" as const : "towards" as const];
      const path = forcedPath(statBlocks, state, creature.pos, target, squares, way);
      const end = path.at(-1);
      if (!end) return sum;
      const share = (zone: Zone) => Math.min(1, damageTaken(getStatBlock(statBlocks, target.statBlockId), zone.damage, zone.damageType) / target.hp);
      // Into a fire hurts right away.
      const entered = new Set(path.flatMap((pos, i) => zonesEntered(state, target, path[i - 1] ?? target.pos, pos)));
      const burns = [...entered].reduce((total, zone) => total + share(zone), 0);
      // Into an eruption is good, and out of one is bad.
      const waiting = (pos: Pos) => state.zones
        .filter((zone) => zone.erupts && zoneAffects(zone, target) && inZone(zone, pos))
        .reduce((total, zone) => total + share(zone) / 2, 0);
      return sum + SIDE_EFFECT_BONUS + burns + waiting(end) - waiting(target.pos);
    }
    if (effect.type === "healAlly" && bloodiedFriends(statBlocks, state, creature) > 0) return sum + HEAL_BONUS;
    if (effect.type !== "damageAnother") return sum + SIDE_EFFECT_BONUS;
    const other = cleaveTarget(state, creature, creature.pos, target.id);
    return other ? sum + Math.min(1, effect.amount / other.hp) : sum;
  }, 0);
  return value === 0 ? 0 : value * hitChance(statBlocks, state, creature, power, target, "normal", origin).hit;
}

/** Where to move when nothing can be attacked this turn, or null to stay put. */
function approach(statBlocks: StatBlocks, state: GameState, creature: Creature): Pos | null {
  const powers = readyAttacks(statBlocks, state, creature);
  const moves = legalNewMoves(statBlocks, state);

  const enemies = state.creatures.filter((other) => isAlive(other) && other.team !== creature.team);
  /** Where it thinks they are. */
  const placeOf = (enemy: Creature) => (isLost(state, enemy, creature) ? hidingPlace(enemy) : enemy.pos);
  const hidingPlaces = enemies.filter((enemy) => isLost(state, enemy, creature)).map(hidingPlace);

  // Follow the shortest route to a square it could attack from, or where someone hid, as far as it can get this move.
  const goal = routesFor(statBlocks, state, creature, Infinity)
    .sort((a, b) => a.cost - b.cost + ZONE_DETOUR * (a.hazards.length - b.hazards.length))
    .find(({ pos }) => hidingPlaces.some((place) => samePos(place, pos)) || powers.some((power) => targetsFrom(statBlocks, state, creature, pos, power).length > 0));
  const step = goal?.path.findLast((pos) => moves.some((move) => samePos(move.pos, pos)));
  if (step) return step;

  // Every route is blocked, so just get closer if possible.
  const gap = (pos: Pos) => Math.min(...enemies.map((enemy) => distance(placeOf(enemy), pos)));
  const closest = moves.sort((a, b) => gap(a.pos) - gap(b.pos) || a.cost - b.cost)[0];
  return closest && gap(closest.pos) < gap(creature.pos) ? closest.pos : null;
}
