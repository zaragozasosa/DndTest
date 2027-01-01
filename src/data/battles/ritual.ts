import { parseMap } from "../../rules/grid";
import type { Battle, Spawn } from "../../rules/types";

const cultist = (id: string, name: string, statBlockId: string, x: number, y: number): Spawn =>
  ({ id, name, statBlockId, team: "monsters", pos: { x, y } });
const initiate = (number: number, x: number, y: number) => cultist(`initiate-${number}`, `Initiate ${number}`, "cult-initiate", x, y);
const crystal = (number: number, x: number, y: number): Spawn =>
  ({ ...cultist(`crystal-${number}`, `Crystal ${number}`, "cult-crystal", x, y), object: true });

/**
 * The last fight. The heroes start in the west, joined by the wizard, and the prophet in the east.
 * The pillars (single walls) give the rogue places to hide without Cunning Sneak.
 * The crystals that protect him are at the sides, away from the middle, where his followers are.
 */
export const ritual: Battle = {
  id: "ritual",
  name: "The prophet's ritual",
  summary: "The wizard joins you for the last fight. Break the crystals that protect the prophet, and stay off ground that is about to erupt.",
  preview: { x: 11.6, y: 1.9, width: 12 },
  // "#" wall, "~" difficult terrain, "*" fungus thicket (concealment), "." floor
  map: parseMap([
    "########################",
    "#......................#",
    "#.....**........**.....#",
    "#....***#......***.....#",
    "#....**....##..........#",
    "#..........##......**..#",
    "#......~~.....#.~..**..#",
    "#......~~......~~.#....#",
    "#..........##......**..#",
    "#..........##......**..#",
    "#....**.#.......**.....#",
    "#....***.......***.....#",
    "#.....**........**.....#",
    "########################",
  ]),
  spawns: [
    { id: "fighter", name: "Fighter", statBlockId: "fighter", team: "heroes", pos: { x: 3, y: 6 } },
    { id: "rogue", name: "Rogue", statBlockId: "rogue", team: "heroes", pos: { x: 3, y: 5 } },
    { id: "cleric", name: "Cleric", statBlockId: "cleric", team: "heroes", pos: { x: 2, y: 7 } },
    { id: "wizard", name: "Wizard", statBlockId: "wizard", team: "heroes", pos: { x: 1, y: 6 } },
    cultist("prophet", "Prophet", "cult-prophet", 21, 6),
    cultist("brute-1", "Brute 1", "cult-brute", 16, 5),
    cultist("brute-2", "Brute 2", "cult-brute", 16, 8),
    cultist("slinger", "Slinger", "cult-slinger", 20, 10),
    initiate(1, 13, 4),
    initiate(2, 13, 9),
    crystal(1, 18, 2),
    crystal(2, 18, 11),
  ],
};
