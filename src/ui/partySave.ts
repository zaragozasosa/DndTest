import { defaultChoices, readChoices, type HeroChoices, type HeroOptions } from "../rules/character/choices";

const KEY = "dnd-party";

/** What was chosen for each hero. */
export type Party = Record<string, HeroChoices>;

/** The party remembered by this browser, with defaults for anything missing or out of date. */
export function loadParty(options: Record<string, HeroOptions>): Party {
  let saved: { choices?: Record<string, unknown> } = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    // Unreadable or blocked storage: start with the defaults.
  }
  const party: Party = {};
  for (const [id, option] of Object.entries(options)) {
    party[id] = readChoices(option, saved.choices?.[id]) ?? defaultChoices(option);
  }
  return party;
}

export function saveParty(party: Party): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ choices: party }));
  } catch {
    // The game still works, it just won't remember the party.
  }
}
