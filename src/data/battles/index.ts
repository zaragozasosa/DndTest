import type { Battle } from "../../rules/types";
import { crypt } from "./crypt";
import { firstMap, firstSpawns } from "./firstBattle";
import { goblinHideout } from "./goblinHideout";
import { koboldLair } from "./koboldLair";

/** Every battle, in the order they are played. */
export const battles: Battle[] = [
  { id: "ambush", name: "Ambush", map: firstMap, spawns: firstSpawns },
  goblinHideout,
  crypt,
  koboldLair,
];
