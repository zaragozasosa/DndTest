import { parseMap } from "../../rules/grid";
import type { Spawn } from "../../rules/types";

/** "#" wall, "~" difficult terrain, "." floor */
export const firstMap = parseMap([
  "##############",
  "#............#",
  "#......##....#",
  "#......#.....#",
  "#..~~........#",
  "#..~~~.......#",
  "#......#.....#",
  "#......##....#",
  "#............#",
  "##############",
]);

/**
 * The party has one daily power to share: Brute Strike suits the brute, and Blinding Barrage the crowd.
 */
export const firstSpawns: Spawn[] = [
  { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 2, y: 3 } },
  { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 2, y: 6 } },
  { id: "brute", name: "Brute", statBlockId: "cult-brute", team: "monsters", pos: { x: 10, y: 3 } },
  { id: "slinger", name: "Slinger", statBlockId: "cult-slinger", team: "monsters", pos: { x: 10, y: 7 } },
  { id: "initiate-1", name: "Initiate 1", statBlockId: "cult-initiate", team: "monsters", pos: { x: 11, y: 5 } },
  { id: "initiate-2", name: "Initiate 2", statBlockId: "cult-initiate", team: "monsters", pos: { x: 9, y: 4 } },
  { id: "initiate-3", name: "Initiate 3", statBlockId: "cult-initiate", team: "monsters", pos: { x: 10, y: 5 } },
];
