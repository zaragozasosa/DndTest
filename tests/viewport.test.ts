import { describe, expect, it } from "vitest";
import { centerToShow, fillZoom, fitZoom, limitView, screenToMap, zoomAt, type View } from "../src/game/viewport";

const MAX = 2;
const view = (zoom: number, x = 500, y = 250): View =>
  limitView({ screen: { width: 400, height: 300 }, map: { width: 1000, height: 500 }, center: { x, y }, zoom }, MAX);

describe("the map view", () => {
  it("can't zoom out past the whole map, or in past the limit", () => {
    expect(fitZoom(view(1).screen, view(1).map)).toBe(0.4);
    expect(fillZoom(view(1).screen, view(1).map)).toBe(0.6);
    expect(view(0.1).zoom).toBe(0.4);
    expect(view(9).zoom).toBe(MAX);
  });

  it("stops at the edges, and centers a side that fits", () => {
    expect(view(1, -100, 9999).center).toEqual({ x: 200, y: 350 });
    expect(view(0.5, 0, 0).center).toEqual({ x: 400, y: 250 });
  });

  it("keeps the same spot under the mouse while zooming", () => {
    const mouse = { x: 300, y: 100 };
    const before = screenToMap(view(1), mouse);
    const after = screenToMap(zoomAt(view(1), mouse, 1.7, MAX), mouse);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("only moves for things that are off screen", () => {
    expect(centerToShow(view(1), [{ x: 550, y: 300 }], 32, MAX)).toBeNull();
    expect(centerToShow(view(1), [{ x: 800, y: 250 }], 32, MAX)).toEqual({ x: 800, y: 250 });
    // Both fit, so it shows both.
    expect(centerToShow(view(1), [{ x: 600, y: 250 }, { x: 800, y: 250 }], 32, MAX)).toEqual({ x: 700, y: 250 });
    // They don't fit together, so the last one wins.
    expect(centerToShow(view(1), [{ x: 100, y: 250 }, { x: 790, y: 250 }], 32, MAX)).toEqual({ x: 790, y: 250 });
    // Always visible with the whole map showing, even in a corner.
    expect(centerToShow(view(0.4), [{ x: 32, y: 32 }, { x: 968, y: 468 }], 32, MAX)).toBeNull();
  });
});
