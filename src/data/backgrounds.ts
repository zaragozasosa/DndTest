import type { Background } from "../rules/character/types";

// One for each hero, without a choice. Languages and training aren't mentioned, because they wouldn't change anything here.

/** Forgotten Realms Player's Guide. By the book you choose when to reroll. */
export const dalelands: Background = {
  name: "Dalelands",
  text: "+1 initiative. If a Nature check about a monster gets less than 15, you roll again, and the new roll counts.",
  initiative: 1,
  grants: { rerollsSkill: "nature" },
};

/** Forgotten Realms Player's Guide. */
export const luskan: Background = {
  name: "Luskan",
  text: "+1 Stealth and +1 Thievery.",
  skills: { stealth: 1, thievery: 1 },
};

/** Forgotten Realms Player's Guide. */
export const greatDale: Background = {
  name: "Great Dale",
  text: "+1 Arcana and +1 Nature.",
  skills: { arcana: 1, nature: 1 },
};

/** Into the Unknown: The Dungeon Survival Handbook. By the book you choose between Arcana, Athletics and Religion. */
export const cultSurvivor: Background = {
  name: "Cult Survivor",
  text: "+2 Religion.",
  skills: { religion: 2 },
};
