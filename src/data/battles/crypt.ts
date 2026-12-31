import { parseMap } from "../../rules/grid";
import type { Battle, Spawn } from "../../rules/types";

const minion = (number: number, x: number, y: number): Spawn => ({
  id: `bones-${number}`, name: `Bones ${number}`, statBlockId: "crumbling-skeleton", team: "monsters", pos: { x, y },
});

/**
 * Four tombs around a central hall. The heroes start in the northwest one, joined by
 * the cleric, where no monster can reach them on its first turn.
 */
export const crypt: Battle = {
  id: "crypt",
  name: "Crypt",
  // "#" wall, "~" difficult terrain, "." floor
  map: parseMap([
    "##################",
    "#....#......#....#",
    "#....#..##..#....#",
    "#.......##.......#",
    "#....#......#....#",
    "##.###......###.##",
    "#.......~~.......#",
    "#.......~~.......#",
    "##.###......###.##",
    "#....#......#....#",
    "#.......##.......#",
    "#....#..##..#....#",
    "##################",
  ]),
  spawns: [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 2, y: 3 } },
    { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 1, y: 1 } },
    { id: "cleric", name: "Cleric", statBlockId: "cleric", team: "heroes", pos: { x: 2, y: 2 } },
    { id: "guard-1", name: "Guard 1", statBlockId: "skeleton-guard", team: "monsters", pos: { x: 12, y: 6 } },
    { id: "guard-2", name: "Guard 2", statBlockId: "skeleton-guard", team: "monsters", pos: { x: 12, y: 7 } },
    { id: "guard-3", name: "Guard 3", statBlockId: "skeleton-guard", team: "monsters", pos: { x: 14, y: 6 } },
    { id: "archer", name: "Archer", statBlockId: "bone-archer", team: "monsters", pos: { x: 16, y: 11 } },
    minion(1, 14, 2),
    minion(2, 15, 3),
    minion(3, 3, 11),
    minion(4, 2, 11),
    minion(5, 14, 10),
    minion(6, 15, 10),
  ],
};
