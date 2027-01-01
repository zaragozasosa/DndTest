import { parseMap } from "../../rules/grid";
import type { Battle, Spawn } from "../../rules/types";

const minion = (number: number, x: number, y: number): Spawn => ({
  id: `skeleton-${number}`, name: `Skeleton ${number}`, statBlockId: "crumbling-skeleton", team: "monsters", pos: { x, y },
});

/**
 * An open hall on the left, where the heroes start with the cleric, and two tombs on the right.
 * The necromancer hides in one of them, and keeps raising the skeletons unless someone stands on
 * their bones. The long wall blocks its view, so it has to come to the middle to attack the left side.
 * The thicket near its tomb is for a rogue with Cunning Sneak. It's too big for one Grave Ground, and the row below is free.
 */
export const crypt: Battle = {
  id: "crypt",
  name: "Crypt",
  summary: "The cleric joins you. A necromancer keeps raising fallen skeletons, so choose who to stop first.",
  preview: { x: 9.8, y: 6.87, width: 14 },
  // "#" wall, "~" difficult terrain, "*" fungus thicket (concealment), "." floor
  map: parseMap([
    "########################",
    "#................#.....#",
    "#......................#",
    "#................#.....#",
    "#.....#....##....#.....#",
    "#..........#.....###.###",
    "#..........#...........#",
    "#....##....#..~~.......#",
    "#....##....#..~~.......#",
    "#..........#...........#",
    "#..........#.....###.###",
    "#.....#....##****#.....#",
    "#............****#.....#",
    "#......................#",
    "########################",
  ]),
  spawns: [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 2, y: 7 } },
    { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 1, y: 6 } },
    { id: "cleric", name: "Cleric", statBlockId: "cleric", team: "heroes", pos: { x: 1, y: 8 } },
    { id: "guard-1", name: "Guard 1", statBlockId: "skeleton-guard", team: "monsters", pos: { x: 16, y: 7 } },
    { id: "guard-2", name: "Guard 2", statBlockId: "skeleton-guard", team: "monsters", pos: { x: 16, y: 8 } },
    { id: "necromancer", name: "Necromancer", statBlockId: "cult-necromancer", team: "monsters", pos: { x: 20, y: 12 } },
    minion(1, 18, 2),
    minion(2, 17, 6),
    minion(3, 18, 12),
    minion(4, 17, 9),
  ],
};
