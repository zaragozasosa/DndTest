import type * as Phaser from "phaser";
import { byId } from "../ui/dom";
import { centerToShow, fitZoom, limitView, screenToMap, zoomAt, type Point, type Size, type View } from "./viewport";

const BUTTON_ZOOM = 1.3;
const WHEEL_ZOOM = 0.0015;
const GLIDE_MS = 300;
/** How far the mouse can wander during a click before it counts as dragging. */
const DRAG_DISTANCE = 6;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};
/** These use the arrow keys themselves. */
const USES_ARROWS = "select, input, #log, dialog, dialog *";

/** Zooms and moves the map: mouse wheel, dragging, arrow keys, buttons, and gliding to the action. */
export class MapCamera {
  private view: View;
  /** Showing the whole map, and keeping it that way if the window changes size. */
  private fitted = true;
  private press: { start: Point; last: Point; dragging: boolean } | null = null;
  private glide: { tween: Phaser.Tweens.Tween; done: () => void } | null = null;

  /**
   * `tile` is the size of a square. `click`, `rightClick` and `hover` get a point on the map, and
   * `zoom` runs whenever the zoom changes.
   */
  constructor(
    private scene: Phaser.Scene, map: Size, private tile: number,
    private on: {
      click: (point: Point, touch: boolean) => void; rightClick: (point: Point) => void; hover: (point: Point) => void; zoom: (zoom: number) => void;
    },
  ) {
    const { width, height } = scene.scale;
    this.view = { screen: { width, height }, map, center: { x: 0, y: 0 }, zoom: 0 };
    this.fit();

    scene.scale.on("resize", ({ width, height }: Size) => {
      this.view = { ...this.view, screen: { width, height } };
      if (this.fitted) this.fit();
      else this.show(this.view);
    });

    const { input } = scene;
    input.on("pointerdown", ({ x, y, button }: Phaser.Input.Pointer) => {
      if (button === 0) this.press = { start: { x, y }, last: { x, y }, dragging: false };
    });
    input.on("pointermove", (pointer: Phaser.Input.Pointer) => this.onMove(pointer));
    input.on("pointerup", ({ x, y, button, wasTouch }: Phaser.Input.Pointer) => {
      const { press } = this;
      if (button !== 0 || !press) return;
      this.press = null;
      const point = screenToMap(this.view, { x, y });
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
      this.on.rightClick(screenToMap(this.view, { x: event.offsetX * scale, y: event.offsetY * scale }));
    });
    input.on("wheel", (pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      const at = { x: pointer.x, y: pointer.y };
      this.zoomTo(this.view.zoom * Math.exp(-dy * WHEEL_ZOOM), at);
      this.on.hover(screenToMap(this.view, at));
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
    const to = centerToShow(this.view, points, this.tile / 2, this.maxZoom);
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

  private onMove({ x, y }: Phaser.Input.Pointer): void {
    const { press } = this;
    if (!press) return this.on.hover(screenToMap(this.view, { x, y }));
    const far = Math.hypot(x - press.start.x, y - press.start.y) > DRAG_DISTANCE * window.devicePixelRatio;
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
    this.scene.cameras.main.setZoom(zoom).centerOn(center.x, center.y);

    this.fitted = zoom <= fitZoom(screen, map) * 1.001;
    (byId("zoom-in") as HTMLButtonElement).disabled = zoom >= this.maxZoom * 0.999;
    (byId("zoom-out") as HTMLButtonElement).disabled = this.fitted;
    (byId("zoom-fit") as HTMLButtonElement).disabled = this.fitted;
    if (zoom !== before) this.on.zoom(zoom);
  }
}
