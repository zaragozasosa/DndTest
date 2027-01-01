import * as Phaser from "phaser";
import type { Team } from "../rules/types";
import { TILE, drawHiddenEye } from "./mapArt";

// What creatures look like. Everything here is drawn around the middle of the token.

type Graphics = Phaser.GameObjects.Graphics;

/** First letter plus any number: "Goblin 2" becomes "G2". */
export const lettersOf = (name: string): string => name[0] + (name.match(/\d+$/)?.[0] ?? "");

export const TOKEN_RADIUS = TILE * 0.36;
export const TEAM_COLORS: Record<Team, number> = { heroes: 0x4c8dd6, monsters: 0xc9524a };
export const FONT = { fontFamily: "system-ui, sans-serif", fontStyle: "bold", color: "#ffffff" };
/** A dying hero's token fades, and its letter lies on its side. */
export const DYING_ALPHA = 0.4;
/** The lower half of a bloodied monster. */
const BLOODIED = 0x571b18;
const CRYSTAL = 0x14796e;
const CRACKED = 0x0a3632;
/**
 * Circles that show marking, one pair of colors for each creature that marks others, in the
 * order they start. They differ in brightness, so they don't rely on seeing color.
 */
const MARK_COLORS = [
  { fill: 0x000000, line: 0xffffff }, // black
  { fill: 0xffffff, line: 0x000000 }, // white
  { fill: 0xe69f00, line: 0x000000 }, // orange
  { fill: 0x0072b2, line: 0xffffff }, // blue
];
export const MARK_RADIUS = 10;
/** The outline of a shield, measured from the middle of the circle. */
const SHIELD = [[-5.5, -5.5], [5.5, -5.5], [5.5, 0], [4.6, 2.8], [2.6, 5.2], [0, 7], [-2.6, 5.2], [-4.6, 2.8], [-5.5, 0]];

/** Crystals are diamonds, so they don't look like creatures. */
export function drawDiamond(graphics: Graphics): void {
  const r = TOKEN_RADIUS + 3;
  const points = [[0, -r], [r, 0], [0, r], [-r, 0]].map(([x, y]) => new Phaser.Math.Vector2(x, y));
  graphics.fillStyle(CRYSTAL, 1).fillPoints(points, true).lineStyle(3, 0xffffff, 1).strokePoints(points, true, true);
}

/** Eight of them, around the token. Draw them behind it. */
export function drawTentacles(graphics: Graphics): void {
  graphics.lineStyle(7, TEAM_COLORS.monsters, 1).fillStyle(TEAM_COLORS.monsters, 1);
  for (let i = 0; i < 8; i++) {
    const at = (radius: number, turn: number) => {
      const angle = (i * Math.PI) / 4 + turn;
      return new Phaser.Math.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius);
    };
    const [from, bend, tip] = [at(TOKEN_RADIUS - 4, 0), at(TOKEN_RADIUS + 5, 0.05), at(TOKEN_RADIUS + 9, 0.35)];
    graphics.lineBetween(from.x, from.y, bend.x, bend.y).lineBetween(bend.x, bend.y, tip.x, tip.y).fillCircle(tip.x, tip.y, 3.5);
  }
}

export function drawDarkHalf(graphics: Graphics, object = false): void {
  if (object) {
    const r = TOKEN_RADIUS + 1;
    graphics.fillStyle(CRACKED, 1).fillTriangle(-r, 0, r, 0, 0, r);
    return;
  }
  graphics.fillStyle(BLOODIED, 1).slice(0, 0, TOKEN_RADIUS, 0, Math.PI).fillPath();
}

/** A dashed line around a hidden creature. */
export function drawDashedOutline(graphics: Graphics): void {
  const dashes = 12;
  for (const [width, color] of [[6, 0x171a21], [3, 0xffffff]]) {
    graphics.lineStyle(width, color, 1);
    for (let i = 0; i < dashes; i++) {
      const start = (i * 2 * Math.PI) / dashes;
      graphics.beginPath().arc(0, 0, TOKEN_RADIUS, start, start + Math.PI / dashes).strokePath();
    }
  }
}

/** On an enemy that can't see the hidden hero. The circles for marking go on the other side. */
export const drawTokenEye = (graphics: Graphics): void => drawHiddenEye(graphics, -0.27 * TILE, -0.27 * TILE, 0.8);

/** A plain circle for whoever is marked, or one with a shield for whoever marked them. */
export function drawMark(graphics: Graphics, color: number, isMarker: boolean, shift = 0): void {
  const { fill, line } = MARK_COLORS[color % MARK_COLORS.length];
  const [x, y] = [TILE * 0.32 + shift, -TILE * 0.32];
  graphics.fillStyle(fill, 1).fillCircle(x, y, MARK_RADIUS);
  graphics.lineStyle(2.5, line, 1).strokeCircle(x, y, MARK_RADIUS);
  if (!isMarker) return;
  graphics.fillStyle(line, 1).fillPoints(SHIELD.map(([dx, dy]) => new Phaser.Math.Vector2(x + dx, y + dy)), true);
}
