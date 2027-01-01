import type { Battle } from "../../rules/types";
import { crypt } from "./crypt";
import { firstMap, firstSpawns } from "./firstBattle";
import { goblinHideout } from "./goblinHideout";
import { ritual } from "./ritual";

/** The tutorial's fights, in the order they are meant to be played. */
export const battles: Battle[] = [
  {
    id: "ambush", name: "Ambush", map: firstMap, spawns: firstSpawns,
    summary: "Cultists attack the fighter and the rogue. Learn to move, attack and flank.",
    preview: { x: 1.6, y: 2.95, width: 11.5 },
  },
  goblinHideout,
  crypt,
  ritual,
];
