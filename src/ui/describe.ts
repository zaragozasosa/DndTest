// Rules text for people to read.
import { BEACON_HEALING } from "../rules/combat/effects";
import { getStatBlock, isAlive, isBloodied } from "../rules/creatures";
import type { ConditionType, Creature, Defense, Effect, Power, Range, StatBlocks, Team, Usage } from "../rules/types";

export const DEFENSE_NAMES: Record<Defense, string> = { ac: "AC", fortitude: "Fortitude", reflex: "Reflex", will: "Will" };
export const WINNER_TEXT: Record<Team, string> = { heroes: "The heroes win", monsters: "The monsters win" };
export const CONDITION_NAMES: Record<ConditionType, string> = {
  marked: "marked", slowed: "slowed", immobilized: "immobilized", cantShift: "can't shift", dazed: "dazed",
  blinded: "blinded", weakened: "weakened", guarded: "+2 defenses", shielded: "+1 AC", branded: "branded",
  beacon: "+5 healing", exposed: "exposed", riposte: "riposte ready",
};
/** Exact HP for heroes. For monsters, only what you could see. */
export function describeHp(statBlocks: StatBlocks, creature: Creature): string {
  if (!isAlive(creature)) return "Defeated";
  const { maxHp } = getStatBlock(statBlocks, creature.statBlockId);
  const bloodied = isBloodied(statBlocks, creature);
  if (creature.team === "monsters") return bloodied ? "Bloodied" : creature.hp < maxHp ? "Hurt" : "Unhurt";
  return `${bloodied ? "Bloodied " : ""}${creature.hp}/${maxHp}${creature.tempHp ? ` +${creature.tempHp}` : ""}`;
}

export function describeRange({ min, max }: Range): string {
  if (min === undefined) return max === undefined ? "?" : `${max} or less`;
  if (max === undefined) return `${min} or more`;
  return min === max ? String(min) : `${min} to ${max}`;
}

export const signed = (value: number): string => (value < 0 ? `${value}` : `+${value}`);

function describeEffect(effect: Effect): string {
  switch (effect.type) {
    case "damage":
      if (!effect.dice) return `${effect.bonus} damage`;
      return `${effect.dice}${effect.bonus ? signed(effect.bonus) : ""} damage`;
    case "damageAnother":
      return `${effect.amount} damage to another enemy next to you`;
    case "pushAndFollow":
      return "push 1 and follow";
    case "push":
      return `push ${effect.squares}`;
    case "heal":
      return `recover a quarter of their HP plus ${effect.dice}`;
    case "healAlly":
      return `you or an ally within ${effect.range} squares, whoever is worst hurt, recovers a quarter of their HP`;
    case "beacon":
      return `you and allies within ${effect.radius} squares recover ${BEACON_HEALING} HP, and your healing gives ${BEACON_HEALING} more all battle`;
    case "brand":
      return "your ally closest to the target gets +3 to hit it in melee";
    case "slide":
      return "slide 1 square, where you choose";
    case "expose":
      return "your ally closest to the target gets +2 to hit it with their next attack";
    case "tempHp":
      return `your worst hurt ally gets ${effect.amount} temporary HP`;
    case "riposte":
      return "if the target attacks you before your next turn, you strike first";
    case "shieldAlly":
      return "+1 AC for you and an ally next to you";
    case "lure":
      return "shift 1 and slide the target into the square you left";
    case "condition":
      return CONDITION_NAMES[effect.condition];
    case "secondWind":
      return "recover a quarter of your HP, +2 to all defenses until your next turn";
  }
}

const USAGE_NAMES: Record<Usage, string> = { encounter: "Encounter", daily: "Daily" };

/** The full rules text, shown as a tooltip and while the power is selected. */
export function describePower(power: Power): string {
  const { maxTargets, zone, target, attack, hit, usage, uses, effect, moveFirst, halfOnMiss, missDamage, riposte, reliable } = power;
  const parts = [usage ? USAGE_NAMES[usage] : "At-will"];
  // Their names don't say which weapon they use.
  if ((power.basic || power.rangedBasic) && power.weapon) parts.push(`with your ${power.weapon.toLowerCase()}`);
  if (uses) parts.push(`${uses} times per battle`);
  if (target.type === "ally") parts.push(`you or an ally within ${target.range} squares`);
  if (target.type === "burst") {
    parts.push(`every ${target.undeadOnly ? "undead " : ""}enemy within ${target.radius} squares`);
  }
  if (target.type === "melee") parts.push(`melee ${target.reach}`);
  if (target.type === "ranged") parts.push(`ranged ${target.range}`);
  if (maxTargets) parts.push("one or two targets");
  const caught = (everyone?: true) => (everyone ? "everyone, allies included," : "every enemy");
  if (target.type === "blast") parts.push(`${caught(target.everyone)} in a ${target.size}×${target.size} area next to you`);
  if (target.type === "area") {
    const size = 2 * target.radius + 1;
    parts.push(`${caught(target.everyone)} in a ${size}×${size} area up to ${target.range} squares away`);
  }
  if (target.type === "teleport") parts.push(`teleport up to ${target.range} squares to a place you can see`);
  if (moveFirst) parts.push(`move ${moveFirst} first`);
  if (attack) parts.push(`+${attack.bonus} vs ${DEFENSE_NAMES[attack.vs]}`);
  parts.push(...hit.map(describeEffect));
  if (riposte) parts[parts.length - 1] += ` (+${riposte.attack.bonus} vs AC, ${riposte.hit.map(describeEffect).join(", ")})`;
  if (effect) parts.push(...effect.map((item) => `hit or miss, ${describeEffect(item)}`));
  if (halfOnMiss) parts.push("half damage on a miss");
  if (zone) {
    const time = zone.lasts === "battle" ? "for the rest of the battle" : "until the end of your next turn";
    const who = zone.enemiesOnly ? "enemies" : "anyone";
    const when = `${zone.enemiesOnly ? "enter" : "entering"} it${zone.endTurn ? " or end their turn there" : ""}`;
    const cost = `${zone.damage} damage${zone.slows ? " and slowed" : ""}`;
    parts.push(`the area stays ${time} (${cost} for ${who}${zone.enemiesOnly ? " that" : ""} ${when})`);
  }
  if (missDamage) parts.push(`${missDamage} damage on a miss`);
  if (reliable) parts.push("not used up on a miss");
  return `${parts.join(", ")}.`;
}
