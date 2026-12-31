import type { Hero } from "../rules/character/types";
import type { StatBlocks } from "../rules/types";
import { heroes } from "./heroes";
import { cultists } from "./monsters/cultists";
import { goblins } from "./monsters/goblins";
import { kobolds } from "./monsters/kobolds";
import { undead } from "./monsters/undead";

/** Every creature in the game, by id, with these versions of the heroes. */
export const statBlocksWith = (party: Record<string, Hero>): StatBlocks =>
  Object.fromEntries(
    [...Object.values(party).map((hero) => hero.statBlock), ...cultists, ...goblins, ...undead, ...kobolds].map((statBlock) => [statBlock.id, statBlock]),
  );

/** The same with the default heroes. */
export const statBlocks: StatBlocks = statBlocksWith(heroes);
