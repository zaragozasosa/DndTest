import * as Phaser from "phaser";
import { getCreature, isAlive, isBones } from "../rules/creatures";
import { samePos, terrainAt } from "../rules/grid";
import { knowsStats } from "../rules/knowledge";
import type { GameMap, GameState, Pos, StatBlocks, Terrain, Zone, ZoneElement } from "../rules/types";
import { damageName } from "../ui/describe";

// What the ground looks like. Everything is told apart by its marks and outline, with color
// only as an extra, so it doesn't rely on seeing color.

export const TILE = 64;

type Graphics = Phaser.GameObjects.Graphics;
/** Offsets in pixels from the point where a mark is drawn. */
type Shape = Phaser.Math.Vector2[];

const FLOOR = 0x3a3f4b;
const WALL = 0x171a21;
const STONE = 0xa39c8a;
const GRASS = 0xa9dcb2;
const BONE = 0xf1ead6;
/** Position in the square and size, as fractions of it. */
const STONES = [[0.24, 0.3, 0.2], [0.68, 0.24, 0.15], [0.5, 0.56, 0.22], [0.2, 0.76, 0.15], [0.8, 0.74, 0.18]];
/** Where each tuft touches the ground. */
const TUFTS = [[0.22, 0.42], [0.68, 0.36], [0.42, 0.76], [0.82, 0.86]];
/** Where each flame or wisp touches the ground. */
const ZONE_MARKS = [[0.25, 0.45], [0.73, 0.41], [0.42, 0.93], [0.83, 0.9]];
const TERRAIN_LABELS: Partial<Record<Terrain, string>> = {
  difficult: "Difficult terrain: costs 2 squares",
  thicket: "Thicket: -2 to hit anyone inside, except with area powers",
};

/** Join curves end to end. Each one gives two control points and where it ends. */
function curve(start: [number, number], ...parts: number[][]): Shape {
  let from = new Phaser.Math.Vector2(...start);
  return parts.flatMap(([ax, ay, bx, by, x, y]) => {
    const to = new Phaser.Math.Vector2(x, y);
    const points = new Phaser.Curves.CubicBezier(from, new Phaser.Math.Vector2(ax, ay), new Phaser.Math.Vector2(bx, by), to).getPoints(8);
    from = to;
    return points;
  });
}

/** How each element looks: a tint, and marks in a lighter color. Add an entry here for a new one. */
const ZONE_LOOKS: Record<ZoneElement, { tint: number; line: number; filled: boolean; mark: Shape }> = {
  fire: {
    tint: 0xff8a2a, line: 0xffc27a, filled: true,
    mark: curve([0, -20], [4, -13, 9, -10, 8, -5], [6, 0, -6, 0, -8, -5], [-9, -10, -3, -11, 0, -20]),
  },
  shadow: {
    tint: 0x9a6be0, line: 0xd8c4ff, filled: false,
    // A plain wave: with a hook at the top it would look like a question mark.
    mark: curve([-2, 0], [-11, -8, 11, -12, 2, -20]),
  },
  farRealm: {
    tint: 0x2fc4b2, line: 0xa8f5ea, filled: false,
    // A ring.
    mark: curve([0, -20], [12, -20, 12, -2, 0, -2], [-12, -2, -12, -20, 0, -20]),
  },
};

export function drawTerrain(graphics: Graphics, map: GameMap): void {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const terrain = terrainAt(map, { x, y });
      drawFloor(graphics, x, y, terrain === "wall" ? WALL : FLOOR);
      if (terrain === "difficult") drawStones(graphics, x, y);
      if (terrain === "thicket") drawGrass(graphics, x, y);
    }
  }
}

function drawFloor(graphics: Graphics, x: number, y: number, color: number): void {
  graphics.fillStyle(color, 1).fillRect(x * TILE, y * TILE, TILE, TILE);
  graphics.lineStyle(1, 0x000000, 0.35).strokeRect(x * TILE, y * TILE, TILE, TILE);
}

function drawStones(graphics: Graphics, x: number, y: number): void {
  graphics.fillStyle(STONE, 1);
  for (const [dx, dy, size] of STONES) {
    graphics.fillEllipse((x + dx) * TILE, (y + dy) * TILE, size * TILE, size * TILE * 0.7);
  }
}

/** Each tuft is three blades. If they met at the ground, they would look like arrows. */
function drawGrass(graphics: Graphics, x: number, y: number): void {
  graphics.lineStyle(3, GRASS, 1);
  for (const [dx, dy] of TUFTS) {
    const [footX, footY] = [(x + dx) * TILE, (y + dy) * TILE];
    for (const [foot, tip, height] of [[-5, -9, 10], [0, 0, 16], [5, 9, 10]]) {
      graphics.lineBetween(footX + tip, footY - height, footX + foot, footY);
    }
  }
}

/** The sides of these squares that don't touch another one of them, as start and end points. */
function edgesOf(squares: Pos[]): [Pos, Pos][] {
  const inside = (x: number, y: number) => squares.some((pos) => samePos(pos, { x, y }));
  return squares.flatMap(({ x, y }) => {
    const [topLeft, topRight, bottomLeft, bottomRight] = [{ x, y }, { x: x + 1, y }, { x, y: y + 1 }, { x: x + 1, y: y + 1 }];
    const sides: [boolean, Pos, Pos][] = [
      [inside(x, y - 1), topLeft, topRight], [inside(x, y + 1), bottomLeft, bottomRight],
      [inside(x - 1, y), topLeft, bottomLeft], [inside(x + 1, y), topRight, bottomRight],
    ];
    return sides.filter(([shared]) => !shared).map(([, from, to]): [Pos, Pos] => [from, to]);
  });
}

/** Draw part of the way along an edge, from 0 to 1. */
function drawEdge(graphics: Graphics, [from, to]: [Pos, Pos], start: number, end: number): void {
  const at = (from: number, to: number, share: number) => (from + (to - from) * share) * TILE;
  graphics.lineBetween(at(from.x, to.x, start), at(from.y, to.y, start), at(from.x, to.x, end), at(from.y, to.y, end));
}

/** A solid line around thickets, so you can tell who is inside even when a token hides the grass. */
export function outlineThickets(graphics: Graphics, { width, tiles }: GameMap): void {
  const squares = tiles.flatMap((terrain, i) => (terrain === "thicket" ? [{ x: i % width, y: Math.floor(i / width) }] : []));
  graphics.lineStyle(4, GRASS, 1);
  // A little longer than the edge, to fill the corners.
  for (const edge of edgesOf(squares)) drawEdge(graphics, edge, -0.03, 1.03);
}

/** Zones cover the marks of the terrain below. A dashed line goes around each, and a "!" on those that can hurt heroes. */
export function drawZones(graphics: Graphics, zones: Zone[]): void {
  for (const { squares, element } of zones) {
    const { tint, line, filled, mark } = ZONE_LOOKS[element];
    for (const { x, y } of squares) {
      drawFloor(graphics, x, y, FLOOR);
      graphics.fillStyle(tint, 0.22).fillRect(x * TILE, y * TILE, TILE, TILE);
      graphics.fillStyle(line, 1).lineStyle(3, line, 1);
      for (const [dx, dy] of ZONE_MARKS) {
        const points = mark.map((point) => new Phaser.Math.Vector2((x + dx) * TILE + point.x, (y + dy) * TILE + point.y));
        if (filled) graphics.fillPoints(points, true);
        else graphics.strokePoints(points);
      }
    }
  }
  for (const { squares, element } of zones) {
    graphics.lineStyle(4, ZONE_LOOKS[element].line, 1);
    for (const edge of edgesOf(squares)) {
      // Half a dash at each end, so they join up at the corners.
      for (const [start, end] of [[0, 1 / 12], [3 / 12, 5 / 12], [7 / 12, 9 / 12], [11 / 12, 1]]) drawEdge(graphics, edge, start, end);
    }
  }
  for (const { squares, enemiesOnly, team } of zones) {
    if (enemiesOnly && team === "heroes") continue;
    const [corner] = [...squares].sort((a, b) => a.y - b.y || a.x - b.x);
    if (corner) drawWarning(graphics, corner.x * TILE, corner.y * TILE);
  }
}

/** A small crossed-out eye in the corner of a square: the active hero could hide here. */
export const drawHidingSpot = (graphics: Graphics, { x, y }: Pos): void =>
  drawHiddenEye(graphics, (x + 0.74) * TILE, (y + 0.78) * TILE, 1);

export function drawHiddenEye(graphics: Graphics, x: number, y: number, scale: number): void {
  const [width, height] = [14 * scale, 8.5 * scale];
  const lid = (side: 1 | -1) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    new Phaser.Math.Vector2(x + side * width * (i / 4 - 1), y - side * height * Math.sin((Math.PI * i) / 8)));
  const eye = [...lid(1), ...lid(-1)];
  graphics.fillStyle(0xffffff, 1).fillPoints(eye, true).lineStyle(1.5 * scale, WALL, 1).strokePoints(eye, true);
  graphics.fillStyle(WALL, 1).fillCircle(x, y, 5 * scale);
  // From corner to corner, with a dark edge to keep it apart from the eye.
  const [across, up] = [10 * scale, 10 * scale];
  for (const [line, color] of [[5, WALL], [2.2, 0xffffff]]) {
    graphics.lineStyle(line * scale, color, 1).lineBetween(x - across, y - up, x + across, y + up);
  }
}

function drawWarning(graphics: Graphics, x: number, y: number): void {
  const triangle: [number, number, number, number, number, number] = [x, y - 16, x + 17, y + 13, x - 17, y + 13];
  graphics.fillStyle(0xffffff, 1).fillTriangle(...triangle).lineStyle(3, WALL, 1).strokeTriangle(...triangle);
  graphics.fillStyle(WALL, 1).fillRect(x - 1.75, y - 6, 3.5, 10).fillCircle(x, y + 8, 2.2);
}

/** Two crossed bones, where a skeleton fell. */
export function drawBones(graphics: Graphics, { x, y }: Pos): void {
  const [middleX, middleY] = [(x + 0.5) * TILE, (y + 0.5) * TILE];
  graphics.lineStyle(5, BONE, 1).fillStyle(BONE, 1);
  for (const side of [-1, 1]) {
    const [dx, dy] = [15 * side, 9];
    graphics.lineBetween(middleX - dx, middleY - dy, middleX + dx, middleY + dy);
    for (const end of [-1, 1]) {
      graphics.fillCircle(middleX + end * dx, middleY + end * dy - 3.5, 4);
      graphics.fillCircle(middleX + end * (dx + 3 * side), middleY + end * dy + 3, 4);
    }
  }
}

/** Rules for this square, one per line, or nothing if it's plain floor. */
export function labelFor(statBlocks: StatBlocks, state: GameState, square: Pos): string {
  const { map, zones, creatures } = state;
  const terrain = TERRAIN_LABELS[terrainAt(map, square)];
  const here = zones.filter(({ squares }) => squares.some((pos) => samePos(pos, square))).map((zone) => {
    // The damage of a monster's zone is only for those who know the monster.
    const source = zone.sourceId === null ? undefined : getCreature(state, zone.sourceId);
    const exact = !source || zone.team === "heroes" || knowsStats(state, source.statBlockId);
    if (!zone.erupts) return describeZone(zone, exact);
    const cost = `${exact ? `${zone.damage} ` : ""}${damageName(zone.damageType)}`;
    return `${zone.name}: ${cost} for ${zone.team === "heroes" ? "enemies" : "heroes"} still here at the start of ${source?.name}'s next turn`;
  });
  const crystal = creatures.some((c) => c.object && isAlive(c) && samePos(c.pos, square));
  const bones = creatures.some((c) => isBones(statBlocks, c) && samePos(c.pos, square));
  return [...(crystal ? ["Crystal: makes the prophet harder to hit until you destroy it"] : []), ...here, ...(bones ? ["Bones: can be raised again, unless someone stands here"] : []), ...(terrain ? [terrain] : [])].join("\n");
}

function describeZone({ name, damage, damageType, slows, enemiesOnly, endTurn, team }: Zone, exact: boolean): string {
  const cost = `${exact ? `${damage} ` : ""}${damageName(damageType)}${slows ? " and slowed" : ""}`;
  if (!enemiesOnly) return `${name}: ${cost} for anyone who enters${endTurn ? " or ends their turn here" : ""}`;
  return `${name}: ${cost} for ${team === "heroes" ? "enemies" : "heroes"} who enter${endTurn ? " or end their turn here" : ""}`;
}
