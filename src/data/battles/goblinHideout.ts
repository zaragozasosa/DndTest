import { parseMap } from "../../rules/grid";
import type { Battle } from "../../rules/types";

/**
 * The heroes start in a walled room. Goblins can come through its east door, or
 * around through the south room. The boss starts in a den at the far east with a
 * runt, so they join the fight later than the others. The heroes start where nobody
 * can shoot them on the first turn. The party's daily can go to the boss (Brute Strike)
 * or the runts (Blinding Barrage).
 */
export const goblinHideout: Battle = {
  id: "goblin-hideout",
  name: "Goblin hideout",
  // "#" wall, "~" difficult terrain, "." floor
  map: parseMap([
    "############################",
    "#......##...........##.....#",
    "#......##...........##.....#",
    "#......##....~~.....##.....#",
    "#............~~..#.........#",
    "#......##........#..##.....#",
    "#......##...........##..~~.#",
    "###.#####....##.....##..~~.#",
    "#......##....##..~~.##.....#",
    "#......##........~~.##.....#",
    "#...~~..............##.....#",
    "#...~~.##........#.........#",
    "#......##........#..##.....#",
    "#......##...........##.....#",
    "############################",
  ]),
  spawns: [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 1, y: 4 } },
    { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 1, y: 5 } },
    { id: "boss", name: "Boss", statBlockId: "goblin-boss", team: "monsters", pos: { x: 23, y: 5 } },
    { id: "slinger", name: "Slinger", statBlockId: "goblin-slinger", team: "monsters", pos: { x: 18, y: 3 } },
    { id: "runt-1", name: "Runt 1", statBlockId: "goblin-runt", team: "monsters", pos: { x: 15, y: 10 } },
    { id: "runt-2", name: "Runt 2", statBlockId: "goblin-runt", team: "monsters", pos: { x: 15, y: 11 } },
    { id: "runt-3", name: "Runt 3", statBlockId: "goblin-runt", team: "monsters", pos: { x: 23, y: 9 } },
  ],
};
