import { totalBonus } from "../rules/bonuses";
import { attackBonus, damageBonus, sneakAttackDice } from "../rules/combat/modifiers";
import { activeCreature, isAttack } from "../rules/creatures";
import type { Creature, Power } from "../rules/types";
import type { BattleStore } from "../store";
import { powerParts, signed } from "./describe";

/** "Tide of Iron: +8 vs AC, 1d8+5 damage, push 1" */
export function shortPower(power: Power): string {
  const parts = powerParts(power).filter(([section]) => section === "Attack" || section === "Hit" || (!power.attack && section === "Effect"));
  return [power.name, parts.map(([, text]) => text).join(", ")].filter(Boolean).join(": ");
}

/** What changes the active creature's attack roll and damage against this target. Empty if nothing does. */
export function situation({ state, statBlocks }: BattleStore, power: Power, target: Creature): string {
  if (!isAttack(power)) return "";
  const attacker = activeCreature(state);
  const { advantage, bonuses } = attackBonus(statBlocks, state, attacker, power, target, "normal");
  const sneak = sneakAttackDice(statBlocks, attacker, advantage);
  const damage = damageBonus(statBlocks, attacker, power, advantage);
  return [
    ...(bonuses.length > 0 ? [`${signed(totalBonus(bonuses))} to hit (${bonuses.map(({ label }) => label).join(", ")})`] : []),
    ...(sneak ? [`+${sneak} Sneak Attack`] : []),
    ...(damage ? [`${signed(damage)} damage`] : []),
  ].join(", ");
}
