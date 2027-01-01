import * as Phaser from "phaser";
import type { Battle, Team, Terrain, Zone } from "../rules/types";
import { TILE, drawBones, drawHiddenEye, drawTerrain, drawZones, outlineThickets } from "./mapArt";
import { DYING_ALPHA, FONT, TEAM_COLORS, TOKEN_RADIUS, drawDarkHalf, drawDashedOutline, drawDiamond, drawMark, drawTokenEye, lettersOf } from "./tokenArt";

export type PictureId =
  | "wall" | "difficult" | "thicket" | "healthy" | "bloodied" | "dying" | "prone" | "marker" | "marked" | "safeZone" | "dangerousZone" | "eruption" | "crystal" | "bones" | "hide" | "hidden" | "unaware";

/** One square, with a strip of the ones around it. */
const SIZE = TILE * 1.6;

/** A small picture for the map guide, made with the same code that draws the map. */
export function mapPicture(scene: Phaser.Scene, id: PictureId): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.round(SIZE);
  const graphics = scene.make.graphics({}, false);

  // The square in the middle of a 3 by 3 map.
  const offset = (SIZE - 3 * TILE) / 2;
  graphics.translateCanvas(offset, offset);
  const terrain: Terrain = id === "wall" || id === "difficult" || id === "thicket" ? id : "floor";
  const map = { width: 3, height: 3, tiles: Array.from({ length: 9 }, (_, i): Terrain => (i === 4 ? terrain : "floor")) };
  drawTerrain(graphics, map);
  outlineThickets(graphics, map);
  if (id === "bones") drawBones(graphics, { x: 1, y: 1 });
  if (id === "hide") drawHiddenEye(graphics, 1.5 * TILE, 1.5 * TILE, 1.5);
  if (id === "safeZone" || id === "dangerousZone" || id === "eruption") {
    const zone: Zone = {
      id, name: "", element: "fire", sourceId: "fighter", team: "heroes", squares: [{ x: 1, y: 1 }], damage: 0, until: null, hurt: [],
      ...(id === "safeZone" && { enemiesOnly: true }),
      ...(id === "eruption" && { element: "farRealm" as const, erupts: true }),
    };
    drawZones(graphics, [zone]);
  }

  const token: Partial<Record<PictureId, [Team, string]>> = {
    healthy: ["monsters", "G"], bloodied: ["monsters", "G"], dying: ["heroes", "R"], prone: ["heroes", "F"], marker: ["heroes", "F"], marked: ["monsters", "G"],
    crystal: ["monsters", "C"], hidden: ["heroes", "R"], unaware: ["monsters", "G"],
  };
  const [team, letter] = token[id] ?? [];
  if (team) {
    graphics.translateCanvas(1.5 * TILE, 1.5 * TILE);
    if (id === "crystal") drawDiamond(graphics);
    else graphics.fillStyle(TEAM_COLORS[team], id === "dying" ? DYING_ALPHA : 1).fillCircle(0, 0, TOKEN_RADIUS);
    if (id === "bloodied") drawDarkHalf(graphics);
    if (id === "hidden") drawDashedOutline(graphics);
    if (id === "unaware") drawTokenEye(graphics);
    if (id === "marker" || id === "marked") drawMark(graphics, 0, id === "marker");
  }
  graphics.generateTexture(canvas);
  graphics.destroy();

  const context = canvas.getContext("2d");
  if (letter && context) drawLetters(context, letter, SIZE / 2, SIZE / 2, id === "dying" || id === "prone");
  return canvas;
}

function drawLetters(context: CanvasRenderingContext2D, letters: string, x: number, y: number, lyingDown = false): void {
  if (lyingDown) context.setTransform(0, 1, -1, 0, x, y);
  else context.setTransform(1, 0, 0, 1, x, y);
  context.font = `${FONT.fontStyle} 20px ${FONT.fontFamily}`;
  context.fillStyle = FONT.color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(letters, 0, 1);
}

/** Width divided by height. style.css uses the same number. */
const PREVIEW_RATIO = 2.25;

/** Part of a battle's map, with everyone where they start. */
function battlePicture(scene: Phaser.Scene, { map, spawns, hazards = [], preview }: Battle): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(preview.width * TILE);
  canvas.height = Math.round(canvas.width / PREVIEW_RATIO);
  const [left, top] = [-preview.x * TILE, -preview.y * TILE];

  const graphics = scene.make.graphics({}, false);
  graphics.translateCanvas(left, top);
  drawTerrain(graphics, map);
  outlineThickets(graphics, map);
  drawZones(graphics, hazards.map((hazard, i): Zone => ({ ...hazard, id: String(i), sourceId: null, team: null, until: null, hurt: [] })));
  const tokens = spawns.map(({ name, team, pos, object }) => ({
    name, team, x: (pos.x + 0.5) * TILE, y: (pos.y + 0.5) * TILE, object,
  }));
  for (const { team, x, y, object } of tokens) {
    graphics.save();
    graphics.translateCanvas(x, y);
    if (object) drawDiamond(graphics);
    else graphics.fillStyle(TEAM_COLORS[team], 1).fillCircle(0, 0, TOKEN_RADIUS);
    graphics.restore();
  }
  graphics.generateTexture(canvas);
  graphics.destroy();

  const context = canvas.getContext("2d");
  if (context) for (const { name, x, y } of tokens) drawLetters(context, lettersOf(name), left + x, top + y);
  return canvas;
}

/** Draw a preview of each battle and hand it over. Phaser only runs for as long as that takes. */
export function battlePictures(battles: Battle[], show: (battle: Battle, picture: HTMLCanvasElement) => void): void {
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    width: 1,
    height: 1,
    parent: document.createElement("div"), // never on the page
    banner: false,
    audio: { noAudio: true },
    scene: {
      create(this: Phaser.Scene) {
        for (const battle of battles) show(battle, battlePicture(this, battle));
        game.destroy(true);
      },
    },
  });
}
