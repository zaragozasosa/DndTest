// What is allowed right now. The UI, the AI and applyAction all ask here.
import {
  activeCreature, basicAttack, getStatBlock, getWinner, hasCondition, inHand, isAlive, isArea, isBones, isDying, isReady, markerOf, provokesWhenUsed, speedOf, takesUpSpace,
} from "../creatures";
import { distance, hasLineOfEffect, hidingPlace, isLost, reachableSquares, samePos, terrainAt, type ReachableSquare } from "../grid";
import type { AttackPower, Creature, GameState, Pos, Power, StatBlocks, Targeting } from "../types";
import { zonesEntered } from "../zones";
import { isNextTo } from "./modifiers";

/** Which action a move or shift would use: the move action first, then the standard. */
export function actionForMove(creature: Creature): "move" | "standard" | null {
  if (creature.actions.move) return "move";
  if (creature.actions.standard) return "standard";
  return null;
}

export const canStandUp = (creature: Creature): boolean => hasCondition(creature, "prone") && actionForMove(creature) !== null;

/** Squares left in the move the active creature has started, or 0 if it can't go any further. */
export function movementInProgress(statBlocks: StatBlocks, state: GameState): number {
  const creature = activeCreature(state);
  // Being slowed or immobilized on the way counts too.
  const left = Math.min(creature.movementLeft, speedOf(statBlocks, creature));
  return left > 0 && reachableSquares(state, creature, left).length > 0 ? left : 0;
}

/** Squares the active creature can move to right now: the rest of the move it has started, or its move action. */
export function legalMoves(statBlocks: StatBlocks, state: GameState): ReachableSquare[] {
  const creature = activeCreature(state);
  if (getWinner(state)) return [];
  const left = movementInProgress(statBlocks, state);
  if (left > 0) return routesFor(statBlocks, state, creature, left);
  return creature.actions.move ? legalNewMoves(statBlocks, state) : [];
}

/** Squares it could reach by starting another move, even if that takes its standard action. */
export function legalNewMoves(statBlocks: StatBlocks, state: GameState): ReachableSquare[] {
  const creature = activeCreature(state);
  if (getWinner(state) || !actionForMove(creature)) return [];
  return routesFor(statBlocks, state, creature, speedOf(statBlocks, creature));
}

/** Squares the active creature can shift to: 1 square, never difficult terrain, and no opportunity attacks. */
export function legalShifts(state: GameState): ReachableSquare[] {
  const creature = activeCreature(state);
  if (getWinner(state) || !actionForMove(creature)) return [];
  return shiftSquares(state, creature);
}

/** Squares a creature could shift 1 square to, whatever actions it has left. */
export const shiftSquares = (state: GameState, creature: Creature): ReachableSquare[] =>
  hasCondition(creature, "cantShift") ? [] : reachableSquares(state, creature, 1);

export const isLure = (power: Power): boolean => power.hit.some((effect) => effect.type === "lure");

/** A charge has to go at least this far. */
const CHARGE_DISTANCE = 2;

/** Reachable squares, avoiding opportunity attacks where possible. With `closerTo`, every step has to get closer to it. */
export function routesFor(
  statBlocks: StatBlocks, state: GameState, creature: Creature, speed: number, closerTo?: Pos,
): ReachableSquare[] {
  const cache = new Map<string, string[]>();
  return reachableSquares(state, creature, speed, (pos) => {
    const key = `${pos.x},${pos.y}`;
    let threats = cache.get(key);
    if (!threats) {
      threats = opportunityAttackers(statBlocks, state, creature, pos).map((c) => c.id);
      cache.set(key, threats);
    }
    return threats;
  }, closerTo);
}

/** Creatures the active creature can use this power on right now. */
export function legalTargets(statBlocks: StatBlocks, state: GameState, power: Power): Creature[] {
  const attacker = activeCreature(state);
  if (getWinner(state) || !isReady(state, attacker, power)) return [];
  const blasts = blastsFrom(statBlocks, state, attacker, attacker.pos, power);
  const guesses = blasts.flatMap((blast) => blast.guesses);
  if (power.target.type === "area" || guesses.length > 0) {
    const caught = new Set([...blasts.flatMap((blast) => blast.targets).filter((c) => !isLost(state, c, attacker)), ...guesses]);
    return state.creatures.filter((creature) => caught.has(creature));
  }
  if (power.charge) {
    return state.creatures.filter((c) => isAlive(c) && c.team !== attacker.team && stepSquares(statBlocks, state, power, c.id).length > 0);
  }
  if (!power.moveFirst) return targetsFrom(statBlocks, state, attacker, attacker.pos, power);
  const spots = [attacker.pos, ...reachableSquares(state, attacker, power.moveFirst).map((square) => square.pos)];
  const targets = new Set(spots.flatMap((pos) => targetsFrom(statBlocks, state, attacker, pos, power)));
  return state.creatures.filter((creature) => targets.has(creature));
}

/**
 * The squares to choose from when using this power on this target: where to step
 * with a "lure" power, or where to attack from with a charge or a `moveFirst` power (which
 * can include staying put), or whose place to take with a `swap` power (or your own
 * square, to stay). Empty for powers that don't involve a choice.
 */
export function stepSquares(
  statBlocks: StatBlocks, state: GameState, power: Power, targetId: string,
): ReachableSquare[] {
  const creature = activeCreature(state);
  if (isLure(power)) return shiftSquares(state, creature);
  const stay: ReachableSquare = { pos: creature.pos, path: [], cost: 0, provokes: [], hazards: [] };
  if (power.swap) {
    const canMove = (c: Creature) => isAlive(c) && !hasCondition(c, "immobilized") && !hasCondition(c, "prone");
    if (!canMove(creature)) return [];
    const allies = state.creatures.filter(
      (c) => c.id !== creature.id && c.team === creature.team && canMove(c) && isNextTo(state, creature, c.pos),
    );
    return allies.length === 0 ? [] : [stay, ...allies.map(({ pos }) => ({ ...jumpTo(state, creature, pos), path: [pos] }))];
  }
  if (power.charge) {
    const target = state.creatures.find((c) => c.id === targetId)!;
    return routesFor(statBlocks, state, creature, speedOf(statBlocks, creature), target.pos)
      .filter(({ pos, path }) => path.length >= CHARGE_DISTANCE && targetsFrom(statBlocks, state, creature, pos, power).includes(target));
  }
  if (!power.moveFirst) return [];

  return [stay, ...routesFor(statBlocks, state, creature, power.moveFirst)]
    .filter(({ pos }) => targetsFrom(statBlocks, state, creature, pos, power).some((target) => target.id === targetId))
    .map((square) => {
      if (!provokesWhenUsed(power)) return square;
      // Shooting next to an enemy provokes too, once you get there.
      const there = opportunityAttackers(statBlocks, state, creature, square.pos).map((enemy) => enemy.id);
      return { ...square, provokes: [...new Set([...square.provokes, ...there])] };
    });
}

const jumpTo = (state: GameState, creature: Creature, pos: Pos): ReachableSquare => ({
  pos, path: [], cost: 0, provokes: [], hazards: zonesEntered(state, creature, creature.pos, pos).map((zone) => zone.id),
});
export const isFree = (state: GameState, pos: Pos): boolean =>
  terrainAt(state.map, pos) !== "wall" && !state.creatures.some((c) => takesUpSpace(c) && samePos(c.pos, pos));

/** Free squares the active creature can see and teleport to. Empty for other powers. */
export function teleportSquares(state: GameState, power: Power): ReachableSquare[] {
  if (power.target.type !== "teleport") return [];
  const creature = activeCreature(state);
  return squaresAround(creature.pos, power.target.range)
    .filter((pos) => isFree(state, pos) && hasLineOfEffect(state.map, creature.pos, pos))
    .map((pos) => jumpTo(state, creature, pos));
}

/** Free squares next to a creature that a slide could put it in. Difficult terrain doesn't matter. */
export function slideSquares(state: GameState, target: Creature): ReachableSquare[] {
  const { x, y } = target.pos;
  const isWall = (pos: Pos) => terrainAt(state.map, pos) === "wall";
  return squaresAround(target.pos, 1)
    .filter((pos) => isFree(state, pos))
    .filter((pos) => pos.x === x || pos.y === y || (!isWall({ x: pos.x, y }) && !isWall({ x, y: pos.y })))
    .map((pos) => jumpTo(state, target, pos));
}

/** How far away a target can be. A blast starts next to you, so it reaches as far as it is wide. */
function reachOf(target: Exclude<Targeting, { type: "self" | "teleport" }>): number {
  switch (target.type) {
    case "melee":
      return target.reach;
    case "ranged":
    case "ally":
    case "fallen":
      return target.range;
    case "burst":
      return target.radius;
    case "blast":
      return target.size;
    case "area":
      return target.range + target.radius;
  }
}

export interface Blast {
  center: Pos;
  /** The squares it covers. Walls block the rest. */
  squares: Pos[];
  /** Enemies come first. Some powers hit allies too. */
  targets: Creature[];
  /** Enemies the attacker can't find that hid in one of these squares. They may be gone by now. */
  guesses: Creature[];
}

/**
 * Every way to aim this blast from `from` that catches at least one enemy, or the place where one hid. A burst
 * is always centered on the attacker, so it has one at most. Empty for other powers.
 */
export function blastsFrom(statBlocks: StatBlocks, state: GameState, attacker: Creature, from: Pos, power: Power): Blast[] {
  if (!isArea(power)) return [];
  const everyone = (power.target.type === "blast" || power.target.type === "area") && power.target.everyone === true;
  const caughtIn = (squares: Pos[]) =>
    state.creatures
      .filter((c) => isAlive(c) && (everyone || c.team !== attacker.team))
      .map((c) => (c.id === attacker.id ? { ...c, pos: from } : c))
      .filter((c) => squares.some((pos) => samePos(pos, c.pos)))
      .sort((a, b) => Number(a.team === attacker.team) - Number(b.team === attacker.team))
      .map((c) => state.creatures.find((other) => other.id === c.id)!);
  // It can still be hit by chance, but that is no reason to aim there.
  const lost = state.creatures.filter((c) => isAlive(c) && c.team !== attacker.team && isLost(state, c, attacker));
  const guessesIn = (squares: Pos[]) => lost.filter((c) => squares.some((pos) => samePos(pos, hidingPlace(c))));
  const hitsEnemy = ({ targets, guesses }: Blast) => guesses.length > 0 || targets.some((c) => c.team !== attacker.team && !lost.includes(c));

  if (power.target.type === "area") {
    const { radius, range } = power.target;
    // Only centers close enough to an enemy to catch one.
    const near = state.creatures.filter((c) => isAlive(c) && c.team !== attacker.team).flatMap((c) => squaresAround(lost.includes(c) ? hidingPlace(c) : c.pos, radius));
    const centers = [...new Map(near.map((pos) => [`${pos.x},${pos.y}`, pos])).values()]
      .filter((pos) => distance(from, pos) <= range && terrainAt(state.map, pos) !== "wall" && hasLineOfEffect(state.map, from, pos));
    return centers
      .map((center) => {
        // It spreads from its center, not from the attacker.
        const squares = squaresAround(center, radius)
          .filter((pos) => terrainAt(state.map, pos) !== "wall" && hasLineOfEffect(state.map, center, pos));
        return { center, squares, targets: caughtIn(squares), guesses: guessesIn(squares) };
      })
      .filter(hitsEnemy);
  }

  const enemies = targetsFrom(statBlocks, state, attacker, from, power);
  if (enemies.length === 0 && lost.length === 0) return [];

  const covers = (squares: Pos[]) =>
    squares.filter((pos) => terrainAt(state.map, pos) !== "wall" && hasLineOfEffect(state.map, from, pos));
  if (power.target.type === "burst") {
    const around = squaresAround(from, power.target.radius).filter((pos) => !samePos(pos, from));
    const squares = covers(around);
    const unseen = lost.filter((c) => squares.some((pos) => samePos(pos, c.pos)));
    return [{ center: from, squares, targets: [...enemies, ...unseen], guesses: guessesIn(squares) }].filter(hitsEnemy);
  }
  if (power.target.type !== "blast") return [];

  const radius = (power.target.size - 1) / 2;
  const blasts = squaresAround(from, radius + 1)
    .filter((center) => distance(from, center) === radius + 1) // touching the attacker, but not covering them
    .map((center) => {
      const squares = covers(squaresAround(center, radius));
      return { center, squares, targets: caughtIn(squares), guesses: guessesIn(squares) };
    });
  return blasts.filter(hitsEnemy);
}

function squaresAround({ x, y }: Pos, radius: number): Pos[] {
  const offsets = Array.from({ length: 2 * radius + 1 }, (_, i) => i - radius);
  return offsets.flatMap((dy) => offsets.map((dx) => ({ x: x + dx, y: y + dy })));
}

/** The ways the active creature can aim this power right now, if it hits an area. */
export function legalBlasts(statBlocks: StatBlocks, state: GameState, power: Power): Blast[] {
  const attacker = activeCreature(state);
  return getWinner(state) || !isReady(state, attacker, power) ? [] : blastsFrom(statBlocks, state, attacker, attacker.pos, power);
}

/** Targets this power could reach if the attacker stood at `from`. Not enemies it can't find. Ignores whether it is ready to use. */
export function targetsFrom(statBlocks: StatBlocks, state: GameState, attacker: Creature, from: Pos, power: Power): Creature[] {
  if (power.target.type === "self" || power.target.type === "teleport") return [attacker];
  if (power.target.type === "fallen") {
    const { range } = power.target;
    return state.creatures.filter(
      (c) => c.team === attacker.team && isBones(statBlocks, c) && isFree(state, c.pos) && !samePos(c.pos, from) &&
        distance(from, c.pos) <= range && hasLineOfEffect(state.map, from, c.pos),
    );
  }
  const helpsAllies = power.target.type === "ally";
  const undeadOnly = power.target.type === "burst" && power.target.undeadOnly;
  const reach = reachOf(power.target);
  return state.creatures.filter(
    (target) =>
      (isAlive(target) || (helpsAllies && isDying(target))) &&
      (target.team === attacker.team) === helpsAllies &&
      !isLost(state, target, attacker) &&
      (!undeadOnly || getStatBlock(statBlocks, target.statBlockId).undead === true) &&
      (target.id === attacker.id ||
        (distance(from, target.pos) <= reach && hasLineOfEffect(state.map, from, target.pos))),
  );
}

/**
 * Enemies that get a free attack if `creature` lets its guard down at `pos`. Nobody gets one on their own turn.
 * Enemies it can't find in a thicket only count with `unseen`, because it doesn't know about them.
 */
export function opportunityAttackers(
  statBlocks: StatBlocks, state: GameState, creature: Creature, pos: Pos, unseen = false,
): Creature[] {
  return state.creatures.filter(
    (enemy) =>
      isAlive(enemy) &&
      enemy.team !== creature.team &&
      !creature.hiddenFrom.includes(enemy.id) &&
      (unseen || !isLost(state, enemy, creature)) &&
      !enemy.opportunityUsed &&
      enemy.id !== activeCreature(state).id &&
      !hasCondition(enemy, "dazed") &&
      !hasCondition(enemy, "blinded") &&
      basicAttack(statBlocks, enemy) !== undefined &&
      isNextTo(state, enemy, pos),
  );
}

/** Whoever has a riposte ready against `creature`, for when it attacks `targetId`. */
export function riposteAgainst(
  statBlocks: StatBlocks, state: GameState, creature: Creature, targetId: string,
): AttackPower | undefined {
  const ready = creature.conditions.some((c) => c.type === "riposte" && c.sourceId === targetId);
  const target = state.creatures.find((c) => c.id === targetId);
  if (!ready || !target || !isAlive(target) || target.immediateUsed || hasCondition(target, "dazed")) return undefined;
  if (targetId === activeCreature(state).id) return undefined; // no immediate actions on your own turn
  const riposte = getStatBlock(statBlocks, target.statBlockId).powers.find((power) => power.riposte)?.riposte;
  const inReach = riposte && inHand(target, riposte) && targetsFrom(statBlocks, state, target, target.pos, riposte).some((c) => c.id === creature.id);
  return inReach ? riposte : undefined;
}

/** Whoever would punish `creature`, standing at `pos`, for shifting or for attacking someone else. */
export function challengerOf(
  statBlocks: StatBlocks, state: GameState, creature: Creature, pos: Pos,
): Creature | undefined {
  const marker = markerOf(state, creature);
  if (!marker || marker.immediateUsed || hasCondition(marker, "dazed")) return undefined;
  if (marker.id === activeCreature(state).id) return undefined; // no immediate actions on your own turn
  if (!getStatBlock(statBlocks, marker.statBlockId).features?.combatChallenge) return undefined;
  return basicAttack(statBlocks, marker) && isNextTo(state, marker, pos) ? marker : undefined;
}
