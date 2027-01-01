import { parseMap } from "../../rules/grid";
import type { Battle } from "../../rules/types";

/**
 * One open cave, without doors to hold. The slinger pushes heroes west, towards the first brazier, and
 * Tide of Iron pushes the boss east, towards the second. The party's daily can go to the boss (Brute
 * Strike) or the runts (Blinding Barrage). Everyone starts too far away to be attacked on the first turn.
 */
export const goblinHideout: Battle = {
  id: "goblin-hideout",
  name: "Goblin hideout",
  summary: "A goblin boss and his pack, in their own cave. Mind the braziers: anyone can be pushed into them.",
  preview: { x: 2.6, y: 2.9, width: 14.2 },
  // "#" wall, "~" difficult terrain, "." floor
  map: parseMap([
    "####################",
    "#..................#",
    "#.......##.........#",
    "#...........~~..#..#",
    "#...........~~..#..#",
    "#..................#",
    "#.....##...........#",
    "#.....##...........#",
    "#...~~..........#..#",
    "#...~~..........#..#",
    "#.......##.........#",
    "#..................#",
    "####################",
  ]),
  hazards: [{ x: 4, y: 6 }, { x: 10, y: 6 }].map((pos) => ({
    name: "Brazier", element: "fire" as const, damage: 5, damageType: "fire" as const, squares: [pos],
  })),
  spawns: [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 1, y: 5 } },
    { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 1, y: 7 } },
    { id: "boss", name: "Boss", statBlockId: "goblin-boss", team: "monsters", pos: { x: 16, y: 6 } },
    { id: "slinger", name: "Slinger", statBlockId: "goblin-slinger", team: "monsters", pos: { x: 18, y: 6 } },
    { id: "runt-1", name: "Runt 1", statBlockId: "goblin-runt", team: "monsters", pos: { x: 13, y: 2 } },
    { id: "runt-2", name: "Runt 2", statBlockId: "goblin-runt", team: "monsters", pos: { x: 13, y: 10 } },
    { id: "runt-3", name: "Runt 3", statBlockId: "goblin-runt", team: "monsters", pos: { x: 15, y: 5 } },
    { id: "runt-4", name: "Runt 4", statBlockId: "goblin-runt", team: "monsters", pos: { x: 17, y: 8 } },
  ],
};
