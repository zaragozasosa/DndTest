import { parseMap } from "../../rules/grid";
import type { Battle, Spawn } from "../../rules/types";

const kobold = (id: string, name: string, statBlockId: string, x: number, y: number): Spawn =>
  ({ id, name, statBlockId, team: "monsters", pos: { x, y } });
const whelp = (number: number, x: number, y: number) => kobold(`whelp-${number}`, `Whelp ${number}`, "kobold-whelp", x, y);

/** Not in the game right now: the ritual took its place. Add it to index.ts to play it. An open cavern. The heroes start in the west, joined by the wizard, and the kobolds come from the east. */
export const koboldLair: Battle = {
  id: "kobold-lair",
  name: "Kobold lair",
  summary: "Kobolds in their lair. Not in the game right now.",
  preview: { x: 0, y: 0, width: 12 },
  // "#" wall, "~" difficult terrain, "*" fungus thicket (concealment), "." floor
  map: parseMap([
    "########################",
    "#......................#",
    "#.....***......~~......#",
    "#....****......~~..**..#",
    "#....***..........***..#",
    "#..........##......**..#",
    "#..........##..........#",
    "#....~~.........***....#",
    "#....~~........****....#",
    "#..**..........***.....#",
    "#..***....~~...........#",
    "#...**....~~......**...#",
    "#.................**...#",
    "########################",
  ]),
  spawns: [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 3, y: 6 } },
    { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 3, y: 5 } },
    { id: "cleric", name: "Cleric", statBlockId: "cleric", team: "heroes", pos: { x: 2, y: 7 } },
    { id: "wizard", name: "Wizard", statBlockId: "wizard", team: "heroes", pos: { x: 1, y: 6 } },
    kobold("guard-1", "Guard 1", "kobold-guard", 15, 4),
    kobold("guard-2", "Guard 2", "kobold-guard", 16, 7),
    kobold("guard-3", "Guard 3", "kobold-guard", 15, 9),
    kobold("slinger", "Slinger", "goblin-slinger", 22, 10),
    kobold("priest", "Priest", "kobold-priest", 22, 4),
    whelp(1, 14, 2),
    whelp(2, 13, 3),
    whelp(3, 14, 6),
    whelp(4, 14, 8),
    whelp(5, 12, 11),
    whelp(6, 13, 10),
  ],
};
