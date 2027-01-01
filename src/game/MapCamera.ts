import type * as Phaser from "phaser";
import { byId, isPhone } from "../ui/dom";
import { HOLD_MS } from "../ui/powerCard";
import { centerToShow, fillZoom, fitZoom, limitView, screenToMap, zoomAt, type Point, type Size, type View } from "./viewport";

const BUTTON_ZOOM = 1.3;
const WHEEL_ZOOM = 0.0015;
const GLIDE_MS = 300;
/** On phones, the map starts filling its panel, with squares at least this big. */
const FINGER_SIZE = 32;
/** How much of the wall around every map to leave out, in squares. */
const TRIM = 0.75;
/** How far the mouse can wander during a click before it counts as dragging. */
const DRAG_DISTANCE = 6;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};
/** These use the arrow keys themselves. */
const USES_ARROWS = "select, input, #log, dialog, dialog *";

const isFar = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) > DRAG_DISTANCE * window.devicePixelRatio;

/** Zooms and moves the map: mouse wheel, dragging, arrow keys, buttons, and gliding to the action. */
export class MapCamera {
  private view: View;
  /** Showing the whole map, and keeping it that way if the window changes size. */
  private fitted = true;
  private press: { start: Point; last: Point; dragging: boolean } | null = null;
  /** Two fingers on the screen: how far apart, and the point between them. */
  private pinch: { distance: number; middle: Point } | null = null;
  /** The corner of the map that the view starts from. */
  private corner: Point;
  private glide: { tween: Phaser.Tweens.Tween; done: () => void } | null = null;

  /**
   * `tile` is the size of a square. `click`, `rightClick` and `hover` get a point on the map.
   * `rightClick` is also for holding a finger there, and says if there was something to open.
   * `zoom` runs whenever the zoom changes. `start` is what to look at if the whole map doesn't fit.
   */
  constructor(
    private scene: Phaser.Scene, map: Size, private tile: number, start: Point,
    private on: {
      click: (point: Point, touch: boolean) => void; rightClick: (point: Point) => boolean; hover: (point: Point) => void; zoom: (zoom: number) => void;
    },
  ) {
    const { width, height } = scene.scale;
    const trim = TRIM * tile;
    this.corner = { x: trim, y: trim };
    const visible = { width: map.width - 2 * trim, height: map.height - 2 * trim };
    this.view = { screen: { width, height }, map: visible, center: { x: 0, y: 0 }, zoom: 0 };
    this.fit();
    if (isPhone()) {
      const comfortable = Math.max(fillZoom(this.view.screen, visible), (FINGER_SIZE * window.devicePixelRatio) / tile);
      this.show({ ...this.view, center: { x: start.x - trim, y: start.y - trim }, zoom: comfortable });
    }

    scene.scale.on("resize", ({ width, height }: Size) => {
      this.view = { ...this.view, screen: { width, height } };
      if (this.fitted) this.fit();
      else this.show(this.view);
    });

    const { input } = scene;
    input.addPointer(1); // for the second finger
    input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      const { x, y, button, wasTouch } = pointer;
      if (input.pointer1.isDown && input.pointer2.isDown) this.press = null;
      else if (button === 0) {
        this.press = { start: { x, y }, last: { x, y }, dragging: false };
        if (wasTouch) this.waitForHold(pointer, this.press);
      }
    });
    input.on("pointermove", (pointer: Phaser.Input.Pointer) => this.onMove(pointer));
    input.on("pointerup", ({ x, y, button, wasTouch }: Phaser.Input.Pointer) => {
      const { press } = this;
      if (button !== 0 || !press) return;
      this.press = null;
      const point = this.toMap({ x, y });
      if (press.dragging) this.on.hover(point);
      else this.on.click(point, wasTouch);
    });
    input.on("pointerupoutside", () => (this.press = null));
    // Instead of the browser's own menu.
    const { canvas } = scene.game;
    canvas.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.press = null; // a long press on a touch screen isn't a click too
      const scale = canvas.width / canvas.clientWidth;
      this.on.rightClick(this.toMap({ x: event.offsetX * scale, y: event.offsetY * scale }));
    });
    input.on("wheel", (pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      const at = { x: pointer.x, y: pointer.y };
      this.zoomTo(this.view.zoom * Math.exp(-dy * WHEEL_ZOOM), at);
      this.on.hover(this.toMap(at));
    });

    byId("zoom-in").addEventListener("click", () => this.zoomTo(this.view.zoom * BUTTON_ZOOM));
    byId("zoom-out").addEventListener("click", () => this.zoomTo(this.view.zoom / BUTTON_ZOOM));
    byId("zoom-fit").addEventListener("click", () => {
      this.stopGlide();
      this.fit();
    });
    window.addEventListener("keydown", (event) => {
      const arrow = ARROWS[event.key];
      if (!arrow || this.fitted || document.activeElement?.matches(USES_ARROWS)) return;
      event.preventDefault();
      this.stopGlide();
      this.moveBy(arrow.x * this.tile, arrow.y * this.tile);
    });
  }

  /** Phaser stops the browser from noticing a long press on the map, so this does it instead. */
  private waitForHold(pointer: Phaser.Input.Pointer, press: NonNullable<MapCamera["press"]>): void {
    window.setTimeout(() => {
      const still = this.press === press && !press.dragging && pointer.isDown && !isFar(press.start, pointer);
      // Letting go shouldn't also count as a tap, unless there was nothing to open.
      if (still && this.on.rightClick(this.toMap(press.start))) this.press = null;
    }, HOLD_MS);
  }

  /** The point of the map under a point of the screen. */
  private toMap(point: Point): Point {
    const { x, y } = screenToMap(this.view, point);
    return { x: x + this.corner.x, y: y + this.corner.y };
  }

  /** Twice the normal size, on any kind of screen. */
  private get maxZoom(): number {
    return 2 * window.devicePixelRatio;
  }

  get zoom(): number {
    return this.view.zoom;
  }

  /**
   * Bring these points into view, then call `done`. Returns false, without calling it, if they are
   * already visible or the player is dragging the map.
   */
  bringIntoView(points: Point[], done: () => void): boolean {
    if (this.press?.dragging) return false;
    const inView = points.map(({ x, y }) => ({ x: x - this.corner.x, y: y - this.corner.y }));
    const to = centerToShow(this.view, inView, this.tile / 2, this.maxZoom);
    if (!to) return false;
    this.stopGlide();
    const moving = { ...this.view.center };
    const tween = this.scene.tweens.add({
      targets: moving,
      ...to,
      duration: GLIDE_MS,
      ease: "Sine.easeInOut",
      onUpdate: () => this.show({ ...this.view, center: { ...moving } }),
      onComplete: () => {
        this.glide = null;
        done();
      },
    });
    this.glide = { tween, done };
    return true;
  }

  /** The player takes over. Whatever was waiting for the glide goes ahead. */
  private stopGlide(): void {
    const { glide } = this;
    if (!glide) return;
    this.glide = null;
    glide.tween.remove();
    glide.done();
  }

  /** Zoom by how far the fingers spread, and move along with them. */
  private onPinch({ pointer1: a, pointer2: b }: Phaser.Input.InputPlugin): void {
    const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const { pinch } = this;
    this.pinch = { distance, middle };
    if (!pinch) return;
    this.zoomTo((this.view.zoom * distance) / pinch.distance, pinch.middle);
    this.moveBy((pinch.middle.x - middle.x) / this.view.zoom, (pinch.middle.y - middle.y) / this.view.zoom);
  }

  private onMove({ x, y, wasTouch }: Phaser.Input.Pointer): void {
    const { input } = this.scene;
    if (input.pointer1.isDown && input.pointer2.isDown) return this.onPinch(input);
    this.pinch = null;
    const { press } = this;
    if (!press) return wasTouch ? undefined : this.on.hover(this.toMap({ x, y }));
    const far = isFar(press.start, { x, y });
    // With the whole map showing there is nowhere to drag it, so it is still a click.
    if (!press.dragging && far && !this.fitted) {
      press.dragging = true;
      this.stopGlide();
    }
    if (!press.dragging) return;
    this.scene.input.setDefaultCursor("grabbing");
    this.moveBy((press.last.x - x) / this.view.zoom, (press.last.y - y) / this.view.zoom);
    press.last = { x, y };
  }

  private moveBy(x: number, y: number): void {
    const { center } = this.view;
    this.show({ ...this.view, center: { x: center.x + x, y: center.y + y } });
  }

  private zoomTo(zoom: number, at?: Point): void {
    this.stopGlide();
    const { screen } = this.view;
    this.show(zoomAt(this.view, at ?? { x: screen.width / 2, y: screen.height / 2 }, zoom, this.maxZoom));
  }

  private fit(): void {
    this.show({ ...this.view, zoom: fitZoom(this.view.screen, this.view.map) });
  }

  private show(view: View): void {
    const { zoom: before } = this.view;
    this.view = limitView(view, this.maxZoom);
    const { center, zoom, screen, map } = this.view;
    this.scene.cameras.main.setZoom(zoom).centerOn(center.x + this.corner.x, center.y + this.corner.y);

    this.fitted = zoom <= fitZoom(screen, map) * 1.001;
    (byId("zoom-in") as HTMLButtonElement).disabled = zoom >= this.maxZoom * 0.999;
    (byId("zoom-out") as HTMLButtonElement).disabled = this.fitted;
    (byId("zoom-fit") as HTMLButtonElement).disabled = this.fitted;
    if (zoom !== before) this.on.zoom(zoom);
  }
}
