import * as Phaser from "phaser";
import { combatAdvantage, flankingPartner } from "../rules/combat/modifiers";
import {
  activeCreature, getCreature, getStatBlock, getWinner, hasCondition, isAlive, isAttack, isBloodied, isBones, isDying, markerOf, takesUpSpace,
} from "../rules/creatures";
import { isLure, legalBlasts, legalMoves, legalNewMoves, legalShifts, legalTargets, slideSquares, stepSquares, teleportSquares, type Blast } from "../rules/combat/legal";
import { hideOptionAt, isGoodHidingSpot, type PlannedHide } from "../rules/combat/hiding";
import { samePos, type ReachableSquare } from "../rules/grid";
import type { Creature, GameEvent, Pos } from "../rules/types";
import type { BattleStore } from "../store";
import { shortPower, situation } from "../ui/attackText";
import { signed } from "../ui/describe";
import { element, isPhone } from "../ui/dom";
import { MapCamera } from "./MapCamera";
import { TILE, drawBones, drawHidingSpot, drawTerrain, drawZones, labelFor, outlineThickets } from "./mapArt";
import { DYING_ALPHA, FONT, MARK_RADIUS, TEAM_COLORS, TOKEN_RADIUS, drawDarkHalf, drawDashedOutline, drawDiamond, drawMark, drawTentacles, drawTokenEye, lettersOf } from "./tokenArt";
import type { Point } from "./viewport";

const STEP_MS = 110;
/** Pause after each hit or miss, before whatever comes next. Phones take longer, because the map is small. */
const attackPause = () => (isPhone() ? 600 : 350);
/** On phones, floating numbers and words are at least this big on the screen, and stay still for a moment. */
const PHONE_NUMBER_SIZE = 30;
const PHONE_WORD_SIZE = 20;
const PHONE_HOLD_MS = 500;
/** Pause before each monster action, so you can follow what happens. */
const MONSTER_DELAY_MS = 500;
const HP_BAR_WIDTH = TILE * 0.72;

const HIGHLIGHT = 0xf2c14e;
const TARGET = 0xff7a5c;
const HEALTHY = 0x7bc47f;

const center = (pos: Pos) => ({ x: (pos.x + 0.5) * TILE, y: (pos.y + 0.5) * TILE });

const squareAt = ({ x, y }: Point): Pos => ({ x: Math.floor(x / TILE), y: Math.floor(y / TILE) });
const textResolution = (zoom: number) => Math.max(0.5, Math.ceil(zoom * 4) / 4);

const HIDDEN_ALPHA = 0.6;

const namesOf = (creatures: Creature[]): string => creatures.map(({ name }) => name).join(", ");
const hidingLabel = ({ enemies, bonus, staysHiddenFrom }: PlannedHide): string =>
  [
    ...(enemies.length > 0
      ? [isPhone() ? `Hide ${signed(bonus)} from ${enemies.length > 2 ? `${enemies.length} enemies` : namesOf(enemies)}` : `You could hide here (${signed(bonus)}) from ${namesOf(enemies)}`]
      : []),
    ...(staysHiddenFrom.length > 0 ? [`You stay hidden from ${namesOf(staysHiddenFrom)}`] : []),
  ].join("\n");

interface Token {
  container: Phaser.GameObjects.Container;
  circle: Phaser.GameObjects.Arc;
  /** Shows while it is hidden. */
  outline: Phaser.GameObjects.Graphics;
  /** Shows while it can't see a hidden enemy, or wouldn't in the square under the mouse. */
  eye: Phaser.GameObjects.Graphics;
  /** Only heroes have a bar, because you don't know a monster's HP. */
  hpBar?: Phaser.GameObjects.Rectangle;
  /** Only monsters have one. It shows when they are bloodied. */
  darkHalf?: Phaser.GameObjects.Graphics;
  /** For monsters that transform. */
  tentacles?: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  marks: Phaser.GameObjects.Graphics;
}

/** Draws the battle and turns clicks into actions. Contains no rules. */
export class BattleScene extends Phaser.Scene {
  private tokens = new Map<string, Token>();
  /** Everyone who has marked someone this battle, in order. */
  private markers: string[] = [];
  private camera!: MapCamera;
  private zones!: Phaser.GameObjects.Graphics;
  private bones!: Phaser.GameObjects.Graphics;
  private highlights!: Phaser.GameObjects.Graphics;
  private pathPreview!: Phaser.GameObjects.Graphics;
  /** Ids of everyone that can't see a hidden enemy right now. */
  private unaware: string[] = [];
  /** What a click can do right now: squares to move to, creatures to attack, or areas to blast. */
  private moves: ReachableSquare[] = [];
  private targets: Creature[] = [];
  private blasts: Blast[] = [];
  /** The square under the mouse. */
  private hovered?: Pos;
  /** On a touch screen, the square tapped once. The second tap moves there, or attacks. */
  private tapped?: Pos;
  /** A finger doesn't stay over a square like the mouse does. */
  private touching = false;
  /** Events still to be shown, oldest first. */
  private queue: GameEvent[] = [];
  private playing = false;
  private monsterWaiting = false;

  constructor(private store: BattleStore, private openSheet: (creatureId: string) => void) {
    super("battle");
  }

  create(): void {
    const { map } = this.store.state;
    drawTerrain(this.add.graphics(), map);
    this.zones = this.add.graphics();
    outlineThickets(this.add.graphics(), map);
    this.bones = this.add.graphics();
    this.highlights = this.add.graphics();
    this.pathPreview = this.add.graphics();
    this.createTokens();
    const { x, y } = this.tokens.get(activeCreature(this.store.state).id)!.container;
    this.camera = new MapCamera(this, { width: map.width * TILE, height: map.height * TILE }, TILE, { x, y }, {
      click: (point, touch) => (touch ? this.onTap(squareAt(point)) : this.onClick(squareAt(point))),
      rightClick: (point) => this.onRightClick(squareAt(point)),
      hover: (point) => {
        this.touching = false;
        this.onHover(squareAt(point));
      },
      zoom: (zoom) => this.sharpenText(zoom),
    });
    this.refresh();

    this.store.subscribe((events) => this.onChange(events));

    this.input.keyboard?.on("keydown-ESC", () => this.onEscape());
    this.input.on("gameout", () => this.showLabel());
  }

  private onEscape(): void {
    const { state, selection, controller } = this.store;
    if (selection === null && state.slides.length > 0 && controller === "player" && !this.playing) {
      this.store.dispatch({ type: "slide", creatureId: activeCreature(state).id, targetId: state.slides[0] });
    } else this.store.select(null);
  }

  /** Draw letters at the size they are shown, so they don't look blurry or jagged. */
  private sharpenText(zoom: number): void {
    for (const { label } of this.tokens.values()) label.setResolution(textResolution(zoom));
  }

  /** The blast aimed at this square: the one centered closest to it, then the one that hits the most. */
  private blastAt(square: Pos): Blast | undefined {
    const gap = ({ center: { x, y } }: Blast) => Math.hypot(x - square.x, y - square.y);
    return this.blasts
      .filter((blast) => samePos(blast.center, square) || blast.squares.some((pos) => samePos(pos, square)))
      .sort((a, b) => gap(a) - gap(b) || b.targets.length - a.targets.length)[0];
  }

  /** There is no hovering with a finger, so the first tap shows what moving there or attacking would mean. */
  private onTap(square: Pos): void {
    if (this.playing) return;
    this.touching = true;
    const blast = this.blastAt(square);
    // Any square of the same area will do.
    const again = this.tapped !== undefined && (samePos(this.tapped, square) || (blast !== undefined && blast === this.blastAt(this.tapped)));
    this.tapped = !again && this.confirmation(square) ? square : undefined;
    this.onHover(square);
    if (this.tapped) return;
    this.onClick(square);
    if (again) this.showLabel();
  }

  /** What a second tap here would do, or nothing if a tap doesn't commit to anything yet. */
  private confirmation(square: Pos): string[] | undefined {
    const { selection, stepTargetId, state, statBlocks } = this.store;
    const power = selection !== null && typeof selection !== "string" ? selection : undefined;
    const blast = this.blastAt(square);
    if (power && blast) return [`Tap again to use it on ${namesOf(blast.targets)}`, shortPower(power)];
    if (this.moves.some(({ pos }) => samePos(pos, square))) {
      if (power) return ["Tap again to choose this square"];
      return [this.choosingMove() ? "Tap again to move" : `Tap again to slide ${getCreature(state, state.slides[0]).name} here`];
    }
    const target = this.targets.find(({ pos }) => samePos(pos, square));
    if (!power || !target) return undefined;
    const details = [shortPower(power), situation(this.store, power, target)].filter(Boolean);
    if (power.maxTargets && this.targets.length > 1) {
      if (!stepTargetId) return undefined;
      const first = getCreature(state, stepTargetId).name;
      return [`Tap again to attack ${target.id === stepTargetId ? `only ${first}` : `${first} and ${target.name}`}`, ...details];
    }
    if (stepSquares(statBlocks, state, power, target.id).some(({ path }) => path.length > 0)) return undefined;
    return [isAttack(power) ? `Tap again to attack ${target.name}` : `Tap again to choose ${target.name}`, ...details];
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

  /** Open the sheet of whoever is there, if anyone. Goes by the tokens, since the state is ahead of them during a move. */
  private onRightClick(square: Pos): boolean {
    const found = [...this.tokens].find(([, { container }]) => container.visible && samePos(squareAt(container), square));
    if (found) this.openSheet(found[0]);
    return found !== undefined;
  }

  private showLabel(square?: Pos): void {
    this.hovered = square;
    const hiding = square && this.hidingAt(square);
    this.showEyes(hiding && [...hiding.enemies, ...hiding.staysHiddenFrom].map(({ id }) => id));
    const [tapAgain, ...details] = (square && this.tapped && samePos(this.tapped, square) && this.confirmation(square)) || [];
    const text = square ? [...details, hiding && hidingLabel(hiding), labelFor(this.store.statBlocks, this.store.state, square)].filter(Boolean).join("\n") : "";
    const label = document.getElementById("terrain-label")!;
    label.replaceChildren(...(tapAgain ? [element("strong", tapAgain), text && "\n"] : []), text);
    label.classList.toggle("confirming", details.length > 0);
    label.hidden = !tapAgain && !text;
  }

  private showEyes(ids = this.unaware): void {
    for (const [id, { eye }] of this.tokens) eye.setVisible(ids.includes(id));
  }

  /** Is the player choosing where the active hero moves? */
  private choosingMove(): boolean {
    const { state, selection } = this.store;
    return selection === null ? state.slides.length === 0 : selection === "extraMove" || selection === "shift";
  }

  /** Who the hero could try to hide from after moving here, if they can. */
  private hidingAt(square: Pos): PlannedHide | undefined {
    const { statBlocks, state, selection } = this.store;
    const route = this.choosingMove() ? this.moves.find(({ pos }) => samePos(pos, square)) : undefined;
    return route && hideOptionAt(statBlocks, state, route, selection !== null);
  }

  private onHover(square: Pos): void {
    this.showLabel(square);
    const move = this.moves.find((m) => samePos(m.pos, square));
    const target = this.targets.some((t) => samePos(t.pos, square));
    const blast = this.blastAt(square);
    this.input.setDefaultCursor(move || target || blast ? "pointer" : "default");

    this.pathPreview.clear();
    if (blast) this.drawBlast(blast);
    else if (target && this.tapped) {
      const { x, y } = center(square);
      this.pathPreview.lineStyle(5, 0xffffff, 1).strokeCircle(x, y, TILE * 0.43);
    }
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
    const { state: now, statBlocks, selection, stepTargetId } = this.store;
    if (selection === null && now.slides.length > 0) return; // someone else is moving
    const active = activeCreature(now);
    // An ally you switch places with ends up in your square.
    const creatures = now.creatures.map((c) => (c.id !== active.id && isAlive(c) && samePos(c.pos, move.pos) ? { ...c, pos: active.pos } : c));
    const state = { ...now, creatures };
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
    this.showEyes();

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
      case "raised":
      case "deathSave":
      case "savingThrow":
        return [at(event.creatureId)];
      case "moved":
        return event.path.length > 0 ? [at(event.creatureId), center(event.path[event.path.length - 1])] : [];
      case "teleported":
        return [at(event.creatureId), center(event.to)];
      case "attackRolled":
        return [at(event.creatureId), at(event.targetId)];
      case "transformed":
        return [at(event.creatureId)];
      case "zoneCreated":
      case "zoneErupted":
        return [center(event.center)];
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
        this.time.delayedCall(attackPause(), () => this.playNext());
        return;
      case "secondChance":
        this.floatText(event.creatureId, "Second Chance!");
        this.time.delayedCall(2 * attackPause(), () => this.playNext());
        return;
      case "heroicEffort":
        this.floatText(event.creatureId, "Heroic Effort!");
        this.time.delayedCall(2 * attackPause(), () => this.playNext());
        return;
      case "damaged":
        this.floatText(event.creatureId, event.sneakAttack > 0 ? `Sneak!${isPhone() ? "\n" : " "}-${event.amount}` : `-${event.amount}`);
        this.showHp(event.creatureId, event.hp);
        this.time.delayedCall(attackPause(), () => this.playNext());
        return;
      case "savingThrow":
        this.floatText(event.creatureId, event.saved ? "Saved!" : "Save failed");
        this.time.delayedCall(2 * attackPause(), () => this.playNext());
        return;
      case "deathSave":
        this.floatText(event.creatureId, `Death save: ${event.roll}`);
        this.time.delayedCall(2 * attackPause(), () => this.playNext());
        return;
      case "healed":
        this.floatText(event.creatureId, `+${event.amount}`);
        this.showHp(event.creatureId, event.hp);
        this.time.delayedCall(attackPause(), () => this.playNext());
        return;
      case "raised":
        this.showHp(event.creatureId, getCreature(this.store.state, event.creatureId).hp);
        this.floatText(event.creatureId, "Raised!");
        this.time.delayedCall(2 * attackPause(), () => this.playNext());
        return;
      case "transformed":
        this.tokens.get(event.creatureId)!.tentacles?.setVisible(true);
        this.floatText(event.creatureId, "Transforms!");
        this.time.delayedCall(3 * attackPause(), () => this.playNext());
        return;
      case "searched":
        this.floatText(event.creatureId, event.found ? "Found!" : "Where...?");
        this.time.delayedCall(attackPause(), () => this.playNext());
        return;
      case "stopped":
        this.floatText(event.creatureId, "Stopped");
        this.time.delayedCall(attackPause(), () => this.playNext());
        return;
      case "swapped":
        for (const [id, to] of [[event.creatureId, event.to], [event.allyId, event.allyTo]] as const) {
          this.tweens.add({ targets: this.tokens.get(id)!.container, ...center(to), duration: STEP_MS });
        }
        this.time.delayedCall(STEP_MS, () => this.playNext());
        return;
      case "pushed":
      case "pulled":
      case "slid":
      case "teleported":
      case "moveUndone":
      case "followed":
      case "steppedAway":
      case "goblinTactics":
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
    const { container, circle, label, hpBar, darkHalf } = this.tokens.get(creatureId)!;
    container.setVisible(takesUpSpace(creature));
    const dying = isDying(creature);
    const hiddenAlpha = creature.hiddenFrom.length > 0 ? HIDDEN_ALPHA : 1;
    circle.setAlpha(dying ? DYING_ALPHA : hiddenAlpha);
    label.setAlpha(dying ? 1 : hiddenAlpha).setAngle(dying || hasCondition(creature, "prone") ? 90 : 0);
    const bloodied = isBloodied(statBlocks, creature);
    darkHalf?.setVisible(bloodied);
    hpBar?.setScale(hp / getStatBlock(statBlocks, creature.statBlockId).maxHp, 1).setFillStyle(bloodied ? TARGET : HEALTHY);
  }

  private floatText(creatureId: string, message: string): void {
    // Use the token's position: during a move, the state is already at the destination.
    const { x, y } = this.tokens.get(creatureId)!.container;
    const phone = isPhone();
    const { zoom } = this.camera;
    const smallest = phone ? ((/\d$/.test(message) && !message.includes(":") ? PHONE_NUMBER_SIZE : PHONE_WORD_SIZE) * window.devicePixelRatio) / zoom : 0;
    const fontSize = Math.max(26, smallest);
    const text = this.add
      .text(x, y - TILE * 0.3, message, { ...FONT, fontSize, align: "center", stroke: "#000000", strokeThickness: fontSize / 5 })
      .setResolution(textResolution(zoom))
      .setOrigin(0.5)
      .setDepth(1);
    if (phone) {
      // Right above the token, but never past the edge of the screen.
      const view = this.cameras.main.worldView;
      text.setPosition(
        Phaser.Math.Clamp(x, view.left + text.width / 2, Math.max(view.left + text.width / 2, view.right - text.width / 2)),
        Math.max(view.top + text.height / 2, y - TILE * 0.25 - text.height / 2),
      );
    }
    this.tweens.add({
      targets: text,
      y: text.y - TILE * (phone ? 0.3 : 0.65),
      alpha: { from: 1, to: 0 },
      ease: "Cubic.easeIn",
      delay: phone ? PHONE_HOLD_MS : 0,
      duration: phone ? 700 : 1100,
      onComplete: () => text.destroy(),
    });
  }

  /** If it's a monster's turn, play its next action after a short pause. It waits while the player is reading something. */
  private queueMonsterAction(): void {
    if (this.monsterWaiting || this.store.offer || this.store.controller !== "ai") return;
    this.monsterWaiting = true;
    this.time.delayedCall(MONSTER_DELAY_MS, () => {
      this.monsterWaiting = false;
      if (document.querySelector("dialog[open]")) this.queueMonsterAction();
      else this.store.playMonsterAction();
    });
  }

  /** Redraw everything that depends on the current state. Runs whenever nothing is moving. */
  private refresh(): void {
    const { state, statBlocks, selection, controller, stepTargetId } = this.store;
    this.queueMonsterAction();
    this.tapped = undefined;
    if (this.touching) this.hovered = undefined;
    this.moves = [];
    this.targets = [];
    this.blasts = [];
    if (controller === "player") {
      if (selection === null && state.slides.length > 0) this.moves = slideSquares(state, getCreature(state, state.slides[0]));
      else if (selection === null) this.moves = legalMoves(statBlocks, state);
      else if (selection === "shift") this.moves = legalShifts(state);
      else if (selection === "extraMove") this.moves = legalNewMoves(statBlocks, state);
      else if (selection === "delay") this.moves = []; // chosen in the turn order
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
    drawZones(this.zones, state.zones);
    this.bones.clear();
    for (const creature of state.creatures) {
      if (isBones(statBlocks, creature)) drawBones(this.bones, creature.pos);
      const { container, outline } = this.tokens.get(creature.id)!;
      outline.setVisible(creature.hiddenFrom.length > 0);
      // A revived hero can get up next to where they fell.
      const { x, y } = center(creature.pos);
      container.setPosition(x, y);
    }
    this.unaware = state.creatures.flatMap(({ hiddenFrom }) => hiddenFrom);
    this.showLabel(this.hovered);

    this.highlights.fillStyle(HIGHLIGHT, 0.16);
    for (const { pos } of this.moves) {
      this.highlights.fillRect(pos.x * TILE + 2, pos.y * TILE + 2, TILE - 4, TILE - 4);
      // A token covers most of its square, so outline the ones to switch places with.
      if (stepTargetId && state.creatures.some((c) => isAlive(c) && samePos(c.pos, pos))) {
        this.highlights.lineStyle(4, HIGHLIGHT, 1).strokeRect(pos.x * TILE + 2, pos.y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
    if (this.choosingMove()) {
      for (const route of this.moves) {
        if (isGoodHidingSpot(statBlocks, state, route, selection !== null)) drawHidingSpot(this.highlights, route.pos);
      }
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

    for (const { id, hp } of state.creatures) this.showHp(id, hp);
    this.drawMarks();
  }

  /** A plain circle on whoever is marked, and one with a shield on whoever marked them. */
  private drawMarks(): void {
    const { state } = this.store;
    for (const { marks } of this.tokens.values()) marks.clear();
    const marking = new Set<string>();
    for (const creature of state.creatures) {
      const marker = isAlive(creature) && markerOf(state, creature);
      if (!marker) continue;
      marking.add(marker.id);
      if (!this.markers.includes(marker.id)) this.markers.push(marker.id);
      this.drawMark(creature.id, marker.id);
    }
    for (const id of marking) {
      // Whoever is marked too gets both circles, side by side.
      const alsoMarked = markerOf(state, getCreature(state, id)) !== undefined;
      this.drawMark(id, id, alsoMarked ? -2 * MARK_RADIUS - 3 : 0);
    }
  }

  private drawMark(creatureId: string, markerId: string, shift = 0): void {
    const { marks } = this.tokens.get(creatureId)!;
    drawMark(marks, this.markers.indexOf(markerId), creatureId === markerId, shift);
  }

  private createTokens(): void {
    for (const creature of this.store.state.creatures) {
      const circle = this.add.circle(0, 0, TOKEN_RADIUS, TEAM_COLORS[creature.team]);
      const isHero = creature.team === "heroes";
      const label = this.add.text(0, isHero ? -2 : 0, lettersOf(creature.name), { ...FONT, fontSize: "20px" }).setOrigin(0.5);
      const marks = this.add.graphics();
      const outline = this.add.graphics().setVisible(false);
      drawDashedOutline(outline);
      const eye = this.add.graphics().setVisible(false);
      drawTokenEye(eye);

      const { x, y } = center(creature.pos);
      if (isHero) {
        const hpBack = this.add.rectangle(0, TOKEN_RADIUS, HP_BAR_WIDTH + 4, 10, 0x000000);
        const hpBar = this.add.rectangle(-HP_BAR_WIDTH / 2, TOKEN_RADIUS, HP_BAR_WIDTH, 6, HEALTHY).setOrigin(0, 0.5);
        const container = this.add.container(x, y, [circle, label, outline, hpBack, hpBar, marks, eye]);
        this.tokens.set(creature.id, { container, circle, outline, eye, hpBar, label, marks });
      } else {
        const darkHalf = this.add.graphics().setVisible(false);
        drawDarkHalf(darkHalf, creature.object);
        const tentacles = this.add.graphics().setVisible(false);
        drawTentacles(tentacles);
        const diamond = this.add.graphics();
        if (creature.object) drawDiamond(diamond);
        circle.setVisible(!creature.object);
        const container = this.add.container(x, y, [tentacles, circle, diamond, darkHalf, label, outline, marks, eye]);
        this.tokens.set(creature.id, { container, circle, outline, eye, darkHalf, tentacles, label, marks });
      }
    }
  }
}
