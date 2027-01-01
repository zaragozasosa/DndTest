// Hiding: a free Stealth check right after a move, by the normal rules or the better ones of Cunning Sneak.
import { activeCreature, getCreature, getStatBlock, hasCondition, isAlive } from "../creatures";
import { rollDie } from "../dice";
import { blockedCorners, distance, hasConcealment, hasLineOfEffect, isLost, wallsBetween, type ReachableSquare } from "../grid";
import type { Creature, GameEvent, GameState, LastMove, Pos, StatBlock, StatBlocks } from "../types";
import { movementInProgress } from "./legal";
import { updateCreature, type Step } from "./step";

/** How far from where it started a move has to end for Cunning Sneak. */
const SNEAK_DISTANCE = 3;
/** Moving further than this makes noise. */
const QUIET_SQUARES = 2;
const NOISE_PENALTY = 5;
/** Enemies further than this don't count for marking hiding spots. */
const NEARBY = 5;
/** What a Stealth check has to reach, unless the stat block says otherwise. */
const USUAL_PERCEPTION = 13;

const perceptionOf = ({ perception = USUAL_PERCEPTION }: StatBlock): number => perception;
const featuresOf = (statBlocks: StatBlocks, { statBlockId }: Creature) => getStatBlock(statBlocks, statBlockId).features ?? {};

/** Corners of the square that walls hide from the enemy, out of 4. Other creatures don't count. */
const hiddenCorners = ({ map }: GameState, enemy: Creature, pos: Pos): number => {
  if (!hasLineOfEffect(map, enemy.pos, pos)) return 4;
  // Squares next to each other share a corner, so nothing can be in the way.
  return distance(enemy.pos, pos) <= 1 ? 0 : blockedCorners(enemy.pos, pos, wallsBetween(map, enemy.pos, pos)).count;
};

/** Any cover or concealment: enough to stay hidden, and for Cunning Sneak to hide. */
const outOfClearView = (state: GameState, enemy: Creature, pos: Pos): boolean =>
  hasCondition(enemy, "blinded") || hasConcealment(state.map, pos) || hiddenCorners(state, enemy, pos) > 0;

/** Superior cover, total concealment or out of sight: what anyone else needs to hide. */
const wellOutOfView = (state: GameState, enemy: Creature, pos: Pos): boolean =>
  hasCondition(enemy, "blinded") || hiddenCorners(state, enemy, pos) > 2;

/** Enemies it could try to hide from in this square, after this move. */
function hideableFrom(statBlocks: StatBlocks, state: GameState, creature: Creature, move: LastMove, pos: Pos): Creature[] {
  const { canHide, cunningSneak } = featuresOf(statBlocks, creature);
  if (!canHide) return [];
  const sneaky = cunningSneak === true && distance(move.start, pos) >= SNEAK_DISTANCE;
  const stillHidden = move.squares > QUIET_SQUARES ? [] : creature.hiddenFrom;
  return state.creatures.filter((enemy) =>
    isAlive(enemy) && !enemy.object && enemy.team !== creature.team && !stillHidden.includes(enemy.id) &&
    // Whoever couldn't see it before the move is easier to stay hidden from.
    (sneaky || move.hiddenFrom.includes(enemy.id) ? outOfClearView : wellOutOfView)(state, enemy, pos));
}

/** The Stealth bonus after moving this far. */
function stealthAfter(statBlocks: StatBlocks, creature: Creature, squares: number): number {
  const noisy = squares > QUIET_SQUARES && !featuresOf(statBlocks, creature).cunningSneak;
  return (getStatBlock(statBlocks, creature.statBlockId).skills?.stealth ?? 0) - (noisy ? NOISE_PENALTY : 0);
}

export interface HideOption {
  enemies: Creature[];
  bonus: number;
}

/** Who the active creature could hide from right now. Nobody, if it hasn't just moved. */
export function hideOption(statBlocks: StatBlocks, state: GameState): HideOption {
  const creature = activeCreature(state);
  const { lastMove } = creature;
  return {
    enemies: lastMove ? hideableFrom(statBlocks, state, creature, lastMove, creature.pos) : [],
    bonus: stealthAfter(statBlocks, creature, lastMove?.squares ?? 0),
  };
}

export type HideProblem =
  | { reason: "hidden" | "notMoved" }
  /** It would work if the move had ended further from where it started. */
  | { reason: "tooClose"; distance: number; needed: number }
  | { reason: "noCover" };

/** What keeps the active creature from hiding right now, or null if it can. */
export function hideProblem(statBlocks: StatBlocks, state: GameState): HideProblem | null {
  const creature = activeCreature(state);
  const { lastMove, pos, team } = creature;
  if (hideOption(statBlocks, state).enemies.length > 0) return null;
  if (creature.hiddenFrom.length > 0) return { reason: "hidden" };
  if (!lastMove) return { reason: "notMoved" };
  const moved = distance(lastMove.start, pos);
  const covered = state.creatures.some((enemy) => isAlive(enemy) && !enemy.object && enemy.team !== team && outOfClearView(state, enemy, pos));
  return featuresOf(statBlocks, creature).cunningSneak && moved < SNEAK_DISTANCE && covered
    ? { reason: "tooClose", distance: moved, needed: SNEAK_DISTANCE }
    : { reason: "noCover" };
}

/** The active creature's move, once it has gone this way too. */
function plannedMove(statBlocks: StatBlocks, state: GameState, { path }: ReachableSquare, newMove: boolean): LastMove {
  const creature = activeCreature(state);
  const carriesOn = !newMove && movementInProgress(statBlocks, state) > 0;
  const { start, squares, hiddenFrom } = (carriesOn && creature.lastMove) || startOfMove(creature);
  return { start, squares: squares + path.length, hiddenFrom };
}

export interface PlannedHide extends HideOption {
  /** Enemies it is hidden from now, and still would be after the move. */
  staysHiddenFrom: Creature[];
}

/** The same after moving to a square, so the player can plan it. */
export function hideOptionAt(statBlocks: StatBlocks, state: GameState, route: ReachableSquare, newMove = false): PlannedHide {
  const creature = activeCreature(state);
  const move = plannedMove(statBlocks, state, route, newMove);
  const hiddenFrom = move.squares > QUIET_SQUARES ? [] : creature.hiddenFrom;
  return {
    enemies: hideableFrom(statBlocks, state, creature, move, route.pos),
    bonus: stealthAfter(statBlocks, creature, move.squares),
    staysHiddenFrom: hiddenFrom.map((id) => getCreature(state, id)).filter((enemy) => outOfClearView(state, enemy, route.pos)),
  };
}

/**
 * Could it be hidden from at least half of the enemies near this square? Most squares hide it from someone far away,
 * so counting everyone would mark most of the map.
 */
export function isGoodHidingSpot(statBlocks: StatBlocks, state: GameState, route: ReachableSquare, newMove = false): boolean {
  const creature = activeCreature(state);
  const { enemies, staysHiddenFrom } = hideOptionAt(statBlocks, state, route, newMove);
  const nearby = state.creatures.filter(
    (c) => isAlive(c) && !c.object && c.team !== creature.team && distance(c.pos, route.pos) <= NEARBY,
  );
  const canHideFrom = nearby.filter((c) => enemies.includes(c));
  const staysHidden = nearby.filter((c) => staysHiddenFrom.includes(c));
  return canHideFrom.length > 0 && 2 * (canHideFrom.length + staysHidden.length) >= nearby.length;
}

export const startOfMove = ({ pos, hiddenFrom }: Creature): LastMove => ({ start: pos, squares: 0, hiddenFrom });

/** Keep track of a move that just went this many squares further. Going too far gives a hidden creature away. */
export function afterMoving(step: Step, creatureId: string, squares: number): Step {
  const { state, events } = step;
  const creature = getCreature(state, creatureId);
  if (!creature.lastMove) return step;
  const total = creature.lastMove.squares + squares;
  const hiddenFrom = creature.lastMove.hiddenFrom.filter((id) => outOfClearView(state, getCreature(state, id), creature.pos));
  const lastMove = { ...creature.lastMove, squares: total, hiddenFrom };
  const moved = updateCreature(state, creatureId, { lastMove });
  if (total <= QUIET_SQUARES || creature.hiddenFrom.length === 0 || !isAlive(creature)) return { state: moved, events };
  return {
    state: updateCreature(moved, creatureId, { hiddenFrom: [] }),
    events: [...events, { type: "spotted", creatureId, by: creature.hiddenFrom, because: "moved" }],
  };
}

/** Roll Stealth against everyone the active creature could hide from. That ends its move. */
export function hide(statBlocks: StatBlocks, state: GameState): Step {
  const creature = activeCreature(state);
  const { enemies, bonus } = hideOption(statBlocks, state);
  const { result: roll, rng } = rollDie(state.rng, 20);
  const total = roll + bonus;
  const from = enemies.filter((c) => total >= perceptionOf(getStatBlock(statBlocks, c.statBlockId))).map((c) => c.id);
  const hiddenFrom = [...creature.hiddenFrom, ...from];
  // Whoever it was already hidden from still has to beat the earlier check.
  const earlier = creature.hiddenFrom.length > 0 ? creature.hiding?.total ?? 0 : 0;
  const hiding = from.length > 0 ? { total: Math.max(total, earlier), pos: creature.pos } : creature.hiding;
  return {
    state: updateCreature({ ...state, rng }, creature.id, { hiddenFrom, hiding, lastMove: null, movementLeft: 0 }),
    events: [{ type: "hid", creatureId: creature.id, roll, total, from }],
  };
}

/** Enemies hidden in a thicket that this creature could look for from where it is. */
export const searchable = (state: GameState, seeker: Creature): Creature[] =>
  state.creatures.filter((c) => isAlive(c) && c.team !== seeker.team && isLost(state, c, seeker) && hasLineOfEffect(state.map, seeker.pos, c.pos));

const foundBy = (state: GameState, hider: Creature, seekerId: string): GameState =>
  updateCreature(state, hider.id, { hiddenFrom: hider.hiddenFrom.filter((id) => id !== seekerId) });

/** Roll Perception to find a hidden enemy. It has to beat the Stealth check, and the others still can't see it. */
export function search(statBlocks: StatBlocks, { state, events }: Step, seeker: Creature, hider: Creature): Step {
  const { result: roll, rng } = rollDie(state.rng, 20);
  const total = roll + perceptionOf(getStatBlock(statBlocks, seeker.statBlockId)) - 10;
  const stealth = hider.hiding?.total ?? 0;
  const found = total > stealth;
  return {
    state: found ? foundBy({ ...state, rng }, hider, seeker.id) : { ...state, rng },
    events: [...events, { type: "searched", creatureId: seeker.id, targetId: hider.id, total, stealth, found }],
  };
}

/** Walking into its square finds it too. */
export const bumpInto = ({ state, events }: Step, hider: Creature, seekerId: string): Step => ({
  state: foundBy(state, hider, seekerId),
  events: [...events, { type: "spotted", creatureId: hider.id, by: [seekerId], because: "bumped" }],
});

/** Once an action is over: whoever attacked gives itself away, and so does whoever is now in clear view. */
export function updateHiding(step: Step): Step {
  return step.state.creatures.filter((c) => c.hiddenFrom.length > 0).reduce((current, creature) => {
    const { state, events } = current;
    const attacked = events.some((event) => event.type === "attackRolled" && event.creatureId === creature.id);
    const standing = creature.hiddenFrom.filter((id) => isAlive(getCreature(state, id)));
    const hiddenFrom = attacked || !isAlive(creature)
      ? []
      : standing.filter((id) => outOfClearView(state, getCreature(state, id), creature.pos));
    if (hiddenFrom.length === creature.hiddenFrom.length) return current;
    const by = standing.filter((id) => !hiddenFrom.includes(id));
    const spotted: GameEvent[] = by.length > 0 && isAlive(creature)
      ? [{ type: "spotted", creatureId: creature.id, by, ...(attacked && { because: "attacked" as const }) }]
      : [];
    return { state: updateCreature(state, creature.id, { hiddenFrom }), events: [...events, ...spotted] };
  }, step);
}
