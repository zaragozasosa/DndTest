// The math behind zooming and moving the map. No Phaser here, so it can be tested.

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** What part of the map is on screen. `center` is a point on the map, and `zoom` is screen pixels per map pixel. */
export interface View {
  screen: Size;
  map: Size;
  center: Point;
  zoom: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The zoom that shows the whole map. */
export const fitZoom = (screen: Size, map: Size): number =>
  Math.min(screen.width / map.width, screen.height / map.height);

/** The zoom that leaves no empty space around the map, even if part of it doesn't fit. */
export const fillZoom = (screen: Size, map: Size): number =>
  Math.max(screen.width / map.width, screen.height / map.height);

/** Keep the zoom within limits, and don't move past the edges of the map. */
export function limitView(view: View, maxZoom: number): View {
  const { screen, map, center } = view;
  const smallest = Math.min(fitZoom(screen, map), maxZoom);
  const zoom = clamp(view.zoom, smallest, maxZoom);
  const along = (value: number, screenSize: number, mapSize: number) => {
    const half = screenSize / zoom / 2;
    return half * 2 >= mapSize ? mapSize / 2 : clamp(value, half, mapSize - half);
  };
  return {
    screen, map, zoom,
    center: { x: along(center.x, screen.width, map.width), y: along(center.y, screen.height, map.height) },
  };
}

export const screenToMap = ({ screen, center, zoom }: View, { x, y }: Point): Point => ({
  x: center.x + (x - screen.width / 2) / zoom,
  y: center.y + (y - screen.height / 2) / zoom,
});

/** Change the zoom while the map stays put under this point of the screen. */
export function zoomAt(view: View, point: Point, zoom: number, maxZoom: number): View {
  const { zoom: allowed } = limitView({ ...view, zoom }, maxZoom);
  const fixed = screenToMap(view, point);
  const center = {
    x: fixed.x - (point.x - view.screen.width / 2) / allowed,
    y: fixed.y - (point.y - view.screen.height / 2) / allowed,
  };
  return limitView({ ...view, center, zoom: allowed }, maxZoom);
}

/**
 * Where to move so these points are on screen, `margin` away from its edges, or null if they
 * already are. If they don't all fit, only the last one counts.
 */
export function centerToShow(view: View, points: Point[], margin: number, maxZoom: number): Point | null {
  const { screen, center, zoom } = view;
  const reach = { x: screen.width / zoom / 2 - margin, y: screen.height / zoom / 2 - margin };
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const fits = spread(xs) <= reach.x * 2 && spread(ys) <= reach.y * 2;
  const wanted = fits ? points : points.slice(-1);
  if (wanted.every(({ x, y }) => Math.abs(x - center.x) <= reach.x && Math.abs(y - center.y) <= reach.y)) return null;

  const target = { x: middle(wanted.map(({ x }) => x)), y: middle(wanted.map(({ y }) => y)) };
  const { center: to } = limitView({ ...view, center: target }, maxZoom);
  return Math.hypot(to.x - center.x, to.y - center.y) < 1 ? null : to;
}
