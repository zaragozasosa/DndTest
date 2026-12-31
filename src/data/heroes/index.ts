import { buildHero } from "../../rules/character/buildHero";
import type { Hero } from "../../rules/character/types";
import { cleric } from "./cleric";
import { fighter } from "./fighter";
import { rogue } from "./rogue";
import { wizard } from "./wizard";

/** Every hero as they are by default, by id. The id is also the id of the hero's stat block. */
export const heroes: Record<string, Hero> = Object.fromEntries(
  [fighter, rogue, cleric, wizard].map((character) => [character.id, buildHero(character)]),
);
