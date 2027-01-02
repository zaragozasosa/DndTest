import type { Power } from "../rules/types";

/** What an action does, drawn on its button. They are different shapes, so nobody has to rely on the colors. */
const PATHS = {
  melee: "M20 4 10 14M20 4h-5M20 4v5M6 12l6 6M9 15l-5 5",
  ranged: "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M9.500 12a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0M12 1v5M12 18v5M1 12h5M18 12h5",
  area: "M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.500 3.500M15.500 15.500 19 19M19 5l-3.500 3.500M8.500 15.500 5 19",
  heal: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  move: "M3 12h17M13 5l7 7-7 7",
  swap: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  delay: "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 7.500V12l3 2",
  hide: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM4 21 20 3M9.500 12a2.500 2.500 0 1 0 5 0 2.500 2.500 0 1 0-5 0",
};
export type ActionIcon = keyof typeof PATHS;

export function iconFor({ target, attack }: Power): ActionIcon {
  if (target.type === "teleport") return "move";
  if (!attack) return "heal";
  if (target.type === "melee" || target.type === "ranged") return target.type;
  return "area";
}

const SVG = "http://www.w3.org/2000/svg";

export function actionIcon(icon: ActionIcon): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.classList.add("action-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true"); // the button's name and details say it in words
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", PATHS[icon]);
  svg.append(path);
  return svg;
}
