import * as Phaser from "phaser";
import { combatAdvantage, flankingPartner } from "../rules/combat/modifiers";
import {
  activeCreature, getCreature, getStatBlock, getWinner, isAlive, isAttack, isBloodied,
} from "../rules/creatures";
import { isLure, legalBlasts, legalMoves, legalNewMoves, legalShifts, legalTargets, slideSquares, stepSquares, teleportSquares, type Blast } from "../rules/combat/legal";
import { samePos, terrainAt, type ReachableSquare } from "../rules/grid";
import type { ConditionType, Creature, GameEvent, Pos, Team } from "../rules/types";
import type { BattleStore } from "../store";
import { MapCamera } from "./MapCamera";
import type { Point } from "./viewport";

export const TILE = 64;
const STEP_MS = 110;
/** Pause after each hit or miss, before whatever comes next. */
const ATTACK_MS = 350;
/** Pause before each monster action, so you can follow what happens. */
const MONSTER_DELAY_MS = 500;
const HP_BAR_WIDTH = TILE * 0.72;

const TERRAIN_COLORS = { floor: 0x3a3f4b, wall: 0x171a21, difficult: 0x4d5a3a, thicket: 0x28504f };
const THICKET_SPOTS = 0x5fa39a;
const TEAM_COLORS: Record<Team, number> = { heroes: 0x4c8dd6, monsters: 0xc9524a };
const HIGHLIGHT = 0xf2c14e;
const TARGET = 0xff7a5c;
const HEALTHY = 0x7bc47f;
/** Zones that only hurt enemies, and zones that hurt anyone. */
const ZONE_COLORS = { enemies: 0xff8a2a, everyone: 0x9a6be0 };
/** Letters shown on a token. The sidebar spells them out. */
const BADGES: Record<ConditionType, string> = {
  marked: "M", slowed: "S", immobilized: "I", weakened: "W", branded: "R", shielded: "+", beacon: "",
  cantShift: "", dazed: "D", blinded: "B", guarded: "+", exposed: "E", riposte: "",
};
const FONT = { fontFamily: "system-ui, sans-serif", fontStyle: "bold", color: "#ffffff" };

const center = (pos: Pos) => ({ x: (pos.x + 0.5) * TILE, y: (pos.y + 0.5) * TILE });

const squareAt = ({ x, y }: Point): Pos => ({ x: Math.floor(x / TILE), y: Math.floor(y / TILE) });
const textResolution = (zoom: number) => Math.max(0.5, Math.ceil(zoom * 4) / 4);

interface Token {
  container: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  badge: Phaser.GameObjects.Text;
}

/** Draws the battle and turns clicks into actions. Contains no rules. */
export class BattleScene extends Phaser.Scene {
  private tokens = new Map<string, Token>();
  private camera!: MapCamera;
  private zones!: Phaser.GameObjects.Graphics;
  private highlights!: Phaser.GameObjects.Graphics;
  private pathPreview!: Phaser.GameObjects.Graphics;
  /** What a click can do right now: squares to move to, creatures to attack, or areas to blast. */
  private moves: ReachableSquare[] = [];
  private targets: Creature[] = [];
  private blasts: Blast[] = [];
  /** Events still to be shown, oldest first. */
  private queue: GameEvent[] = [];
  private playing = false;
  private monsterWaiting = false;

  constructor(private store: BattleStore) {
    super("battle");
  }

  create(): void {
    this.drawMap();
    this.zones = this.add.graphics();
    this.highlights = this.add.graphics();
    this.pathPreview = this.add.graphics();
    this.createTokens();
    const { width, height } = this.store.state.map;
    this.camera = new MapCamera(this, { width: width * TILE, height: height * TILE }, TILE, {
      click: (point) => this.onClick(squareAt(point)),
      hover: (point) => this.onHover(squareAt(point)),
      zoom: (zoom) => this.sharpenText(zoom),
    });
    this.refresh();

    this.store.subscribe((events) => this.onChange(events));

    this.input.keyboard?.on("keydown-ESC", () => this.onEscape());
  }

  private onEscape(): void {
    const { state, selection, controller } = this.store;
    if (selection === null && state.slides.length > 0 && controller === "player" && !this.playing) {
      this.store.dispatch({ type: "slide", creatureId: activeCreature(state).id, targetId: state.slides[0] });
    } else this.store.select(null);
  }

  /** Draw letters at the size they are shown, so they don't look blurry or jagged. */
  private sharpenText(zoom: number): void {
    for (const { label, badge } of this.tokens.values()) {
      label.setResolution(textResolution(zoom));
      badge.setResolution(textResolution(zoom));
    }
  }

  /** The blast aimed at this square: the one centered closest to it, then the one that hits the most. */
  private blastAt(square: Pos): Blast | undefined {
    const gap = ({ center: { x, y } }: Blast) => Math.hypot(x - square.x, y - square.y);
    return this.blasts
      .filter((blast) => samePos(blast.center, square) || blast.squares.some((pos) => samePos(pos, square)))
      .sort((a, b) => gap(a) - gap(b) || b.targets.length - a.targets.length)[0];
  }

  private onClick(square: Pos): void {
    if (this.playing) return;
    const creatureId = activeCreature(this.store.state).id;
    const { selection, stepTargetId, state, statBlocks } = this.store;
    const move = this.moves.find((m) => samePos(m.pos, square));
    const target = this.targets.find((t) => samePos(t.pos, square));
    const blast = this.blastAt(square);

    if (blast && selection && typeof selection !== "string") {
      this.store.dispatch({
        type: "usePower", creatureId, powerId: selection.id, targetId: blast.targets[0].id, to: blast.center,
      });
    } else if (move && selection && typeof selection !== "string") {
      // Without a target, it's a teleport.
      this.store.dispatch({ type: "usePower", creatureId, powerId: selection.id, targetId: stepTargetId ?? creatureId, to: move.pos });
    } else if (move && selection === null && state.slides.length > 0) {
      this.store.dispatch({ type: "slide", creatureId, targetId: state.slides[0], to: move.pos });
    } else if (move) {
      if (selection === "shift") this.store.dispatch({ type: "shift", creatureId, to: move.pos });
      else this.store.dispatch({ type: "move", creatureId, to: move.pos, ...(selection === "extraMove" && { newMove: true }) });
    } else if (target && selection && typeof selection !== "string") {
      if (selection.maxTargets && this.targets.length > 1) {
        if (!stepTargetId) this.store.chooseStep(target.id);
        else {
          const second = target.id === stepTargetId ? {} : { alsoTargetId: target.id };
          this.store.dispatch({ type: "usePower", creatureId, powerId: selection.id, targetId: stepTargetId, ...second });
        }
        return;
      }
      // Some powers take a second click, for a square. Skip it if there is nowhere to go.
      if (stepSquares(statBlocks, state, selection, target.id).some((s) => s.path.length > 0)) {
        this.store.chooseStep(target.id);
        return;
      }
      this.store.dispatch({ type: "usePower", creatureId, powerId: selection.id, targetId: target.id });
    } else {
      this.store.select(null);
    }
  }

  private onHover(square: Pos): void {
    const move = this.moves.find((m) => samePos(m.pos, square));
    const target = this.targets.some((t) => samePos(t.pos, square));
    const blast = this.blastAt(square);
    this.input.setDefaultCursor(move || target || blast ? "pointer" : "default");

    this.pathPreview.clear();
    if (blast) this.drawBlast(blast);
    if (!move) return;
    // Red dots mean the path goes into something harmful.
    this.pathPreview.fillStyle(move.hazards.length > 0 ? TARGET : HIGHLIGHT, 0.9);
    for (const pos of move.path) {
      const { x, y } = center(pos);
      this.pathPreview.fillCircle(x, y, 6);
    }
    // Ring the enemies that would get an opportunity attack.
    this.pathPreview.lineStyle(5, TARGET, 1);
    for (const id of move.provokes) {
      const { x, y } = center(getCreature(this.store.state, id).pos);
      this.pathPreview.strokeCircle(x, y, TILE * 0.43);
    }
    // Join up with the ally that would be flanking an enemy with you from there.
    const { state, statBlocks, selection, stepTargetId } = this.store;
    if (selection === null && state.slides.length > 0) return; // someone else is moving
    const active = activeCreature(state);
    const mover = { ...active, pos: move.pos };
    const luring = selection !== null && typeof selection !== "string" && isLure(selection);
    this.pathPreview.lineStyle(4, HIGHLIGHT, 1);
    for (const creature of state.creatures) {
      // A lured enemy will be standing in the square you leave.
      const enemy = luring && creature.id === stepTargetId ? { ...creature, pos: active.pos } : creature;
      if (enemy.team === mover.team || !isAlive(enemy)) continue;
      const partner = flankingPartner(statBlocks, state, mover, enemy);
      if (!partner) continue;
      const from = center(mover.pos);
      const to = center(partner.pos);
      this.pathPreview.lineBetween(from.x, from.y, to.x, to.y);
    }
  }

  private drawBlast({ squares, targets }: Blast): void {
    this.pathPreview.fillStyle(TARGET, 0.35);
    for (const { x, y } of squares) this.pathPreview.fillRect(x * TILE, y * TILE, TILE, TILE);
    const { team } = activeCreature(this.store.state);
    for (const target of targets) {
      const { x, y } = center(target.pos);
      this.pathPreview.lineStyle(5, target.team === team ? HIGHLIGHT : TARGET, 1);
      this.pathPreview.strokeCircle(x, y, TILE * 0.43);
    }
  }

  private onChange(events: GameEvent[]): void {
    this.queue.push(...events);
    if (!this.playing) this.playNext();
  }

  /** Show queued events one after another, then catch up with the current state. */
  private playNext(): void {
    const event = this.queue.shift();
    this.playing = event !== undefined;
    if (!event) {
      this.refresh();
      return;
    }
    this.moves = [];
    this.targets = [];
    this.blasts = [];
    this.highlights.clear();
    this.pathPreview.clear();

    const points = this.pointsToShow(event);
    if (points.length === 0 || !this.camera.bringIntoView(points, () => this.play(event))) this.play(event);
  }

  /** What has to be on screen to follow this event. The last one matters most. */
  private pointsToShow(event: GameEvent): Point[] {
    const at = (creatureId: string): Point => {
      const { x, y } = this.tokens.get(creatureId)!.container;
      return { x, y };
    };
    switch (event.type) {
      case "turnStarted":
        return [at(event.creatureId)];
      case "moved":
        return event.path.length > 0 ? [at(event.creatureId), center(event.path[event.path.length - 1])] : [];
      case "teleported":
        return [at(event.creatureId), center(event.to)];
      case "attackRolled":
        return [at(event.creatureId), at(event.targetId)];
      default:
        return [];
    }
  }

  private play(event: GameEvent): void {
    switch (event.type) {
      case "moved":
        this.tweens.chain({
          targets: this.tokens.get(event.creatureId)!.container,
          tweens: event.path.map((pos) => ({ ...center(pos), duration: STEP_MS })),
          onComplete: () => this.playNext(),
        });
        return;
      case "attackRolled":
        if (event.outcome !== "miss") break; // the damage event shows the hit
        this.floatText(event.targetId, "Miss");
        this.time.delayedCall(ATTACK_MS, () => this.playNext());
        return;
      case "secondChance":
        this.floatText(event.creatureId, "Second Chance!");
        this.time.delayedCall(2 * ATTACK_MS, () => this.playNext());
        return;
      case "heroicEffort":
        this.floatText(event.creatureId, "Heroic Effort!");
        this.time.delayedCall(2 * ATTACK_MS, () => this.playNext());
        return;
      case "damaged":
        this.floatText(event.creatureId, event.sneakAttack > 0 ? `Sneak! -${event.amount}` : `-${event.amount}`);
        this.showHp(event.creatureId, event.hp);
        this.time.delayedCall(ATTACK_MS, () => this.playNext());
        return;
      case "healed":
        this.floatText(event.creatureId, `+${event.amount}`);
        this.showHp(event.creatureId, event.hp);
        this.time.delayedCall(ATTACK_MS, () => this.playNext());
        return;
      case "stopped":
        this.floatText(event.creatureId, "Stopped");
        this.time.delayedCall(ATTACK_MS, () => this.playNext());
        return;
      case "pushed":
      case "slid":
      case "teleported":
      case "followed":
      case "steppedAway":
      case "lured":
        this.tweens.add({
          targets: this.tokens.get(event.creatureId)!.container,
          ...center(event.to),
          duration: STEP_MS,
          onComplete: () => this.playNext(),
        });
        return;
    }
    this.playNext();
  }

  private showHp(creatureId: string, hp: number): void {
    const { statBlocks, state } = this.store;
    const creature = { ...getCreature(state, creatureId), hp };
    const { container, hpBar } = this.tokens.get(creatureId)!;
    container.setVisible(isAlive(creature));
    const bloodied = isBloodied(statBlocks, creature);
    // You can only see whether a monster is bloodied, not how much HP it has.
    const visible = bloodied ? 0.5 : 1;
    hpBar.scaleX = creature.team === "heroes" ? hp / getStatBlock(statBlocks, creature.statBlockId).maxHp : visible;
    hpBar.setFillStyle(bloodied ? TARGET : HEALTHY);
  }

  private floatText(creatureId: string, message: string): void {
    // Use the token's position: during a move, the state is already at the destination.
    const { x, y } = this.tokens.get(creatureId)!.container;
    const text = this.add
      .text(x, y - TILE * 0.3, message, { ...FONT, fontSize: "26px", stroke: "#000000", strokeThickness: 5 })
      .setResolution(textResolution(this.camera.zoom))
      .setOrigin(0.5)
      .setDepth(1);
    this.tweens.add({
      targets: text,
      y: y - TILE * 0.95,
      alpha: { from: 1, to: 0 },
      ease: "Cubic.easeIn",
      duration: 1100,
      onComplete: () => text.destroy(),
    });
  }

  /** If it's a monster's turn, play its next action after a short pause. */
  private queueMonsterAction(): void {
    if (this.monsterWaiting || this.store.offer || this.store.controller !== "ai") return;
    this.monsterWaiting = true;
    this.time.delayedCall(MONSTER_DELAY_MS, () => {
      this.monsterWaiting = false;
      this.store.playMonsterAction();
    });
  }

  /** Redraw everything that depends on the current state. Runs whenever nothing is moving. */
  private refresh(): void {
    const { state, statBlocks, selection, controller, stepTargetId } = this.store;
    this.queueMonsterAction();
    this.moves = [];
    this.targets = [];
    this.blasts = [];
    if (controller === "player") {
      if (selection === null && state.slides.length > 0) this.moves = slideSquares(state, getCreature(state, state.slides[0]));
      else if (selection === null) this.moves = legalMoves(statBlocks, state);
      else if (selection === "shift") this.moves = legalShifts(state);
      else if (selection === "extraMove") this.moves = legalNewMoves(statBlocks, state);
      else if (selection.target.type === "teleport") this.moves = teleportSquares(state, selection);
      else if (stepTargetId && !selection.maxTargets) this.moves = stepSquares(statBlocks, state, selection, stepTargetId);
      else {
        const { team } = activeCreature(state);
        this.targets = legalTargets(statBlocks, state, selection)
          .filter((target) => !isAttack(selection) || target.team !== team);
        this.blasts = legalBlasts(statBlocks, state, selection);
      }
    }

    this.pathPreview.clear();
    this.highlights.clear();
    this.input.setDefaultCursor("default");

    this.zones.clear();
    for (const { squares, enemiesOnly } of state.zones) {
      this.zones.fillStyle(enemiesOnly ? ZONE_COLORS.enemies : ZONE_COLORS.everyone, 0.35);
      for (const { x, y } of squares) this.zones.fillRect(x * TILE, y * TILE, TILE, TILE);
    }

    this.highlights.fillStyle(HIGHLIGHT, 0.16);
    for (const { pos } of this.moves) {
      this.highlights.fillRect(pos.x * TILE + 2, pos.y * TILE + 2, TILE - 4, TILE - 4);
    }
    for (const target of this.targets) {
      const { pos } = target;
      // Gold outline: you have combat advantage against this one.
      const advantage =
        selection !== null && typeof selection !== "string" && isAttack(selection) &&
        combatAdvantage(statBlocks, state, activeCreature(state), selection, target) !== null;
      const color = target.team === activeCreature(state).team ? HEALTHY : TARGET;
      this.highlights.fillStyle(color, 0.3).fillRect(pos.x * TILE + 2, pos.y * TILE + 2, TILE - 4, TILE - 4);
      this.highlights
        .lineStyle(4, advantage ? HIGHLIGHT : color, 1)
        .strokeRect(pos.x * TILE + 2, pos.y * TILE + 2, TILE - 4, TILE - 4);
    }
    const chosenId = stepTargetId ?? (selection === null && controller === "player" ? state.slides[0] : undefined);
    if (chosenId) {
      const { pos } = getCreature(state, chosenId);
      this.highlights.lineStyle(4, TARGET, 1).strokeRect(pos.x * TILE + 2, pos.y * TILE + 2, TILE - 4, TILE - 4);
    }
    if (!getWinner(state)) {
      const { x, y } = center(activeCreature(state).pos);
      this.highlights.lineStyle(4, HIGHLIGHT, 1).strokeCircle(x, y, TILE * 0.43);
    }

    for (const { id, hp, conditions } of state.creatures) {
      this.showHp(id, hp);
      this.tokens.get(id)!.badge.setText(conditions.map((condition) => BADGES[condition.type]).join(""));
    }
  }

  private drawMap(): void {
    const { map } = this.store.state;
    const graphics = this.add.graphics();
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        graphics.fillStyle(TERRAIN_COLORS[terrainAt(map, { x, y })], 1);
        graphics.fillRect(x * TILE, y * TILE, TILE, TILE);
        if (terrainAt(map, { x, y }) === "thicket") {
          graphics.fillStyle(THICKET_SPOTS, 0.55);
          for (const [dx, dy, size] of [[0.2, 0.25, 6], [0.75, 0.18, 4], [0.85, 0.7, 6], [0.3, 0.82, 5], [0.52, 0.5, 4]]) {
            graphics.fillCircle((x + dx) * TILE, (y + dy) * TILE, size);
          }
        }
        graphics.lineStyle(1, 0x000000, 0.35).strokeRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
  }

  private createTokens(): void {
    for (const creature of this.store.state.creatures) {
      const circle = this.add.circle(0, 0, TILE * 0.36, TEAM_COLORS[creature.team]);
      // First letter plus any number: "Goblin 2" becomes "G2".
      const text = creature.name[0] + (creature.name.match(/\d+$/)?.[0] ?? "");
      const label = this.add.text(0, -2, text, { ...FONT, fontSize: "20px" }).setOrigin(0.5);

      const barY = TILE * 0.36;
      const hpBack = this.add.rectangle(0, barY, HP_BAR_WIDTH + 4, 10, 0x000000);
      const hpBar = this.add.rectangle(-HP_BAR_WIDTH / 2, barY, HP_BAR_WIDTH, 6, HEALTHY).setOrigin(0, 0.5);

      const badge = this.add
        .text(TILE * 0.48, -TILE * 0.48, "", {
          ...FONT, fontSize: "17px", color: "#f2c14e", stroke: "#000000", strokeThickness: 5,
        })
        .setOrigin(1, 0);

      const { x, y } = center(creature.pos);
      const container = this.add.container(x, y, [circle, label, hpBack, hpBar, badge]);
      this.tokens.set(creature.id, { container, hpBar, label, badge });
    }
  }
}
