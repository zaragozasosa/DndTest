import type { Dice } from "./types";

/**
 * Roll one die from a seeded generator (mulberry32).
 * Returns the result and the next generator state, which the caller must store.
 */
export function rollDie(rng: number, sides: number): { result: number; rng: number } {
  const next = (rng + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const fraction = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { result: Math.floor(fraction * sides) + 1, rng: next };
}

function parseDice(dice: Dice): { count: number; sides: number } {
  const [count, sides] = dice.split("d").map(Number);
  return { count, sides };
}

/** Roll dice such as "2d6" and add them up. With brutal, dice that show that number or less are rolled again until they don't. */
export function rollDice(rng: number, dice: Dice, brutal = 0): { result: number; rng: number } {
  const { count, sides } = parseDice(dice);
  let result = 0;
  for (let i = 0; i < count; i++) {
    // Rolling again until it is higher leaves the other sides, all equally likely.
    const roll = rollDie(rng, sides - brutal);
    result += roll.result + brutal;
    rng = roll.rng;
  }
  return { result, rng };
}

export function averageDice(dice: Dice, brutal = 0): number {
  const { count, sides } = parseDice(dice);
  return (count * (sides + brutal + 1)) / 2;
}

export function maxDice(dice: Dice): number {
  const { count, sides } = parseDice(dice);
  return count * sides;
}
