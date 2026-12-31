import type { Bonus } from "./types";

/**
 * The bonuses that count, by the 4e stacking rules:
 * - Bonuses of the same type don't stack: only the highest counts.
 * - Untyped bonuses stack, unless they come from the same source.
 * - Penalties have no type, and all of them count.
 */
export function stackBonuses(bonuses: Bonus[]): Bonus[] {
  const rivals = (a: Bonus, b: Bonus) => a.type === b.type && (a.type !== undefined || a.label === b.label);
  return bonuses.filter((bonus, i) => {
    if (bonus.value <= 0) return bonus.value < 0;
    // On a tie, the first one listed counts.
    return !bonuses.some(
      (other, j) => i !== j && rivals(bonus, other) && (other.value > bonus.value || (other.value === bonus.value && j < i)),
    );
  });
}

/** What a list of bonuses adds up to, once stacked. */
export const totalBonus = (bonuses: Bonus[]): number =>
  stackBonuses(bonuses).reduce((total, { value }) => total + value, 0);
