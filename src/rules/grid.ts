import { hasCondition, isAlive, takesUpSpace } from "./creatures";
import type { Creature, GameMap, GameState, Pos, Terrain } from "./types";
import { zonesEntered } from "./zones";

export const samePos = (a: Pos, b: Pos): boolean => a.x === b.x && a.y === b.y;

/** Distance in squares. Diagonals count as 1, as in 4e. */
export const distance = (a: Pos, b: Pos): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** Anything outside the map counts as wall. */
export function terrainAt(map: GameMap, pos: Pos): Terrain {
  const inside = pos.x >= 0 && pos.y >= 0 && pos.x < map.width && pos.y < map.height;
  return inside ? map.tiles[pos.y * map.width + pos.x] : "wall";
}

/** Only the creature's own square matters, not the ones an attack passes through. */
export const hasConcealment = (map: GameMap, pos: Pos): boolean => terrainAt(map, pos) === "thicket";

/**
 * Hidden in a thicket, where even someone next to it can't see it. The seeker can't target it, and only
 * knows where it hid. Behind a wall there is no need to search: a few steps are enough to see it.
 */
export const isLost = ({ map }: GameState, hider: Creature, seeker: Creature): boolean =>
  hider.hiddenFrom.includes(seeker.id) && hasConcealment(map, hider.pos);

/** Where it was last seen, for whoever it is hidden from. */
export const hidingPlace = ({ hiding, pos }: Creature): Pos => hiding?.pos ?? pos;

/** Build a map from text rows: "#" wall, "~" difficult terrain, "*" thicket, "." floor. */
export function parseMap(rows: string[]): GameMap {
  const width = rows[0]?.length ?? 0;
  const tiles = rows.flatMap((row, y) => {
    if (row.length !== width) throw new Error(`Map row ${y} is ${row.length} wide, expected ${width}`);
    return [...row].map((char): Terrain => {
      if (char === ".") return "floor";
      if (char === "#") return "wall";
      if (char === "~") return "difficult";
      if (char === "*") return "thicket";
      throw new Error(`Unknown map character "${char}" in row ${y}`);
    });
  });
  return { width, height: rows.length, tiles };
}

/**
 * Can an attack get from one square to the other? True if a straight line joins
 * any corner of one to any corner of the other without touching a wall.
 */
export function hasLineOfEffect(map: GameMap, from: Pos, to: Pos): boolean {
  const walls = wallsBetween(map, from, to);
  return corners(from, 0.01).some((a) => corners(to, 0.01).some((b) => !walls.some((wall) => crossesSquare(a, b, wall, true))));
}

/** Walls in the rectangle between two squares: the only ones that could be in the way. */
export function wallsBetween(map: GameMap, from: Pos, to: Pos): Pos[] {
  const walls: Pos[] = [];
  for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
    for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
      if (terrainAt(map, { x, y }) === "wall") walls.push({ x, y });
    }
  }
  return walls;
}

/**
 * For cover: how many of the four corners of `to` are blocked from the best corner of `from`,
 * and by which squares. Lines that only run along the edge of a square aren't blocked by it.
 */
export function blockedCorners(from: Pos, to: Pos, obstacles: Pos[]): { count: number; by: Pos[] } {
  const ends = corners(to);
  const blocked = (a: Pos, b: Pos) => obstacles.some((square) => crossesSquare(a, b, square, false));
  let best = { corner: from, count: Infinity };
  // The AI asks this all the time, so stop as soon as nothing is in the way.
  for (const corner of corners(from)) {
    const count = ends.filter((end) => blocked(corner, end)).length;
    if (count === 0) return { count, by: [] };
    if (count < best.count) best = { corner, count };
  }
  const by = obstacles.filter((square) => ends.some((end) => crossesSquare(best.corner, end, square, false)));
  return { count: best.count, by };
}

/** With an inset, corners sit just inside the square, so standing against a wall doesn't block you. */
function corners({ x, y }: Pos, inset = 0): Pos[] {
  return [x + inset, x + 1 - inset].flatMap((cx) => [y + inset, y + 1 - inset].map((cy) => ({ x: cx, y: cy })));
}

/** Does the line from a to b go through the given square? Its edges can count too, or not. */
function crossesSquare(a: Pos, b: Pos, square: Pos, edges: boolean): boolean {
  // Narrow down the part of the line (0 = a, 1 = b) that is inside the square on both axes.
  let enter = 0;
  let exit = 1;
  for (const axis of ["x", "y"] as const) {
    const low = square[axis];
    const high = low + 1;
    const delta = b[axis] - a[axis];
    if (delta === 0) {
      if (edges ? a[axis] < low || a[axis] > high : a[axis] <= low || a[axis] >= high) return false;
      continue;
    }
    const t1 = (low - a[axis]) / delta;
    const t2 = (high - a[axis]) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    exit = Math.min(exit, Math.max(t1, t2));
  }
  return edges ? enter <= exit + 1e-9 : enter < exit - 1e-9;
}

export interface ReachableSquare {
  pos: Pos;
  cost: number;
  /** Squares entered, in order, ending at pos. */
  path: Pos[];
  /** Ids of enemies that would get an opportunity attack along this path. */
  provokes: string[];
  /** Ids of zones that would hurt the mover along this path. */
  hazards: string[];
}

// Straight steps come first, so equally good paths prefer them.
const STEPS: Pos[] = [
  { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
  { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
];

/**
 * Every square the creature could end on when moving up to `speed` squares.
 * Paths avoid free attacks and harmful zones where possible, then are as short as possible.
 * Enemies it can't find don't block the way, because it doesn't know they are there.
 * `threatsAt` gives the ids of enemies that punish leaving a square. With `closerTo`, every step has to get closer to it.
 */
export function reachableSquares(
  state: GameState, mover: Creature, speed: number, threatsAt: (pos: Pos) => string[] = () => [], closerTo?: Pos,
): ReachableSquare[] {
  if (hasCondition(mover, "prone")) return []; // it has to stand up first
  const { map } = state;
  const keyOf = (pos: Pos) => pos.y * map.width + pos.x;
  const occupants = new Map(
    state.creatures
      .filter((c) => c.id !== mover.id && takesUpSpace(c) && !isLost(state, c, mover))
      .sort((a, b) => Number(isAlive(a)) - Number(isAlive(b))) // in a shared square, whoever stands counts
      .map((c) => [keyOf(c.pos), c]),
  );

  // Dijkstra, except each square can keep several routes: a short one that
  // provokes, and a longer one that doesn't. Routes worse on both counts are dropped.
  const start: ReachableSquare = { pos: mover.pos, cost: 0, path: [], provokes: [], hazards: [] };
  const routes = new Map<number, ReachableSquare[]>([[keyOf(mover.pos), [start]]]);
  const frontier = [start];
  const danger = (route: ReachableSquare) => route.provokes.length + route.hazards.length;
  const beats = (a: ReachableSquare, b: ReachableSquare) => a.cost <= b.cost && danger(a) <= danger(b);

  while (frontier.length > 0) {
    // Re-sorting is fine at battle-map sizes.
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift()!;
    if (!routes.get(keyOf(current.pos))!.includes(current)) continue; // a better route was found
    const provokes = [...new Set([...current.provokes, ...threatsAt(current.pos)])];

    for (const step of STEPS) {
      const pos = { x: current.pos.x + step.x, y: current.pos.y + step.y };
      const terrain = terrainAt(map, pos);
      if (terrain === "wall") continue;
      if (closerTo && distance(pos, closerTo) >= distance(current.pos, closerTo)) continue;

      // No cutting across the corner of a wall.
      const cutsCorner =
        step.x !== 0 &&
        step.y !== 0 &&
        (terrainAt(map, { x: pos.x, y: current.pos.y }) === "wall" ||
          terrainAt(map, { x: current.pos.x, y: pos.y }) === "wall");
      if (cutsCorner) continue;

      // You can move through allies and the dying, but not enemies.
      const occupant = occupants.get(keyOf(pos));
      if (occupant && isAlive(occupant) && occupant.team !== mover.team) continue;

      const cost = current.cost + squareCost(map, pos);
      if (cost > speed) continue;
      const entered = zonesEntered(state, mover, current.pos, pos).map((zone) => zone.id);
      const hazards = entered.length > 0 ? [...new Set([...current.hazards, ...entered])] : current.hazards;
      const route = { pos, cost, path: [...current.path, pos], provokes, hazards };
      const known = routes.get(keyOf(pos)) ?? [];
      if (known.some((other) => beats(other, route))) continue;

      routes.set(keyOf(pos), [...known.filter((other) => !beats(route, other)), route]);
      frontier.push(route);
    }
  }

  // You can't end on another creature's square, and staying put isn't a move.
  routes.delete(keyOf(mover.pos));
  return [...routes]
    .filter(([key]) => !occupants.has(key))
    .map(([, options]) => options.sort((a, b) => danger(a) - danger(b) || a.cost - b.cost)[0]);
}

/** Squares of movement it takes to enter a square. */
export const squareCost = (map: GameMap, pos: Pos): number => (terrainAt(map, pos) === "difficult" ? 2 : 1);
