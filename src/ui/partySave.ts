import { defaultChoices, problemsWith, readChoices, type HeroChoices, type HeroOptions } from "../rules/character/choices";

const KEY = "dnd-party";
// Only for this browser tab, and only while going from one battle to another.
const LOCKED_KEY = "dnd-locked";
const CONTINUING_KEY = "dnd-continuing";

export interface Party {
  choices: Record<string, HeroChoices>;
  /** Heroes who have finished a battle since the game was started. Their choices are final. */
  locked: string[];
}

/** Call before loading the page for another battle, or for the Tutorial screen. Loading it any other way starts the game again, with nobody locked. */
export function keepLocks(): void {
  try {
    sessionStorage.setItem(CONTINUING_KEY, "yes");
  } catch {
    // Heroes just won't stay locked.
  }
}

/** Make these heroes' choices final, because they finished a battle. */
export function lockHeroes(ids: string[]): void {
  saveLocks([...new Set([...readLocks(), ...ids])]);
}

function saveLocks(ids: string[]): void {
  try {
    sessionStorage.setItem(LOCKED_KEY, JSON.stringify(ids));
  } catch {
    // Heroes just won't stay locked.
  }
}

function readLocks(): string[] {
  try {
    const ids: unknown = JSON.parse(sessionStorage.getItem(LOCKED_KEY) ?? "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

/** Whoever is still locked from the last battle. Call it once when the page loads: it forgets the locks of an earlier game. */
export function locksOnLoad(): string[] {
  try {
    const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    // The browser's own Back and Forward buttons don't start the game again either.
    const continuing = sessionStorage.getItem(CONTINUING_KEY) !== null || visit?.type === "back_forward";
    sessionStorage.removeItem(CONTINUING_KEY);
    if (!continuing) sessionStorage.removeItem(LOCKED_KEY);
  } catch {
    return [];
  }
  return readLocks();
}

/** The party remembered by this browser, with defaults for anything missing or out of date. */
export function loadParty(options: Record<string, HeroOptions>): Party {
  let saved: { choices?: Record<string, unknown> } = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    // Unreadable or blocked storage: start with the defaults.
  }
  const locks = locksOnLoad();
  const party: Party = { choices: {}, locked: [] };
  for (const [id, option] of Object.entries(options)) {
    const choices = readChoices(option, saved.choices?.[id]);
    party.choices[id] = choices ?? defaultChoices(option);
    if (locks.includes(id) && choices && problemsWith(option, choices).length === 0) party.locked.push(id);
  }
  return party;
}

export function saveParty(party: Party): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ choices: party.choices }));
  } catch {
    // The game still works, it just won't remember the party.
  }
  saveLocks(party.locked);
}
