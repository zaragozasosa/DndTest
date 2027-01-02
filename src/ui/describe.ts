// Rules text for people to read.
import { BEACON_HEALING } from "../rules/combat/effects";
import { SAVE_DC } from "../rules/combat/saves";
import { DEADLY_FAILURES, activeCreature, getCreature, getStatBlock, isAlive, isBloodied, isDying } from "../rules/creatures";
import type { ActiveCondition, ConditionType, Creature, DamageRoll, DamageType, Defense, Effect, GameState, Power, Range, StatBlocks, Team, Usage } from "../rules/types";
import type { Weapon } from "../rules/character/types";

export const DEFENSE_NAMES: Record<Defense, string> = { ac: "AC", fortitude: "Fortitude", reflex: "Reflex", will: "Will" };
export const WINNER_TEXT: Record<Team, string> = { heroes: "The heroes win", monsters: "The monsters win" };
export const CONDITION_NAMES: Record<ConditionType, string> = {
  marked: "marked", slowed: "slowed", immobilized: "immobilized", cantShift: "can't shift", dazed: "dazed",
  prone: "prone", blinded: "blinded", weakened: "weakened", guarded: "+2 defenses", shielded: "+1 AC", branded: "branded",
  beacon: "+5 healing", exposed: "exposed", emboldened: "+2 to hit", riposte: "riposte ready", ongoing: "ongoing damage",
};

/** The same, with the numbers of ongoing damage. */
export const conditionName = ({ type, ongoing }: Pick<ActiveCondition, "type" | "ongoing">): string =>
  ongoing ? `ongoing ${ongoing.amount} ${damageName(ongoing.damageType)}` : CONDITION_NAMES[type];

/** What each condition does. `by` caused it, and `ally` is who it helps. */
const CONDITION_RULES: Record<ConditionType, (by: string, ally: string) => string> = {
  marked: (by) => `-2 to attack rolls that don't target ${by}.`,
  slowed: () => "Speed 2 at most.",
  immobilized: () => "Can't move.",
  cantShift: () => "Can move, but not shift.",
  dazed: () => "One action per turn. No opportunity or immediate attacks, no flanking, and grants combat advantage.",
  blinded: () => "-5 to melee and ranged attack rolls. No opportunity attacks, no flanking, and grants combat advantage.",
  prone: () => "-2 to attack rolls, and can't move before standing up (a move action). Grants combat advantage to melee attacks, but ranged attacks from farther away get -2.",
  weakened: () => "Deals half damage.",
  guarded: () => "+2 to all defenses.",
  shielded: () => "+1 to AC.",
  branded: (_, ally) => `${ally} gets +3 to hit it in melee.`,
  exposed: (_, ally) => `${ally} gets +2 to hit it with their next attack.`,
  emboldened: () => "+2 to attack rolls.",
  beacon: () => `Healing powers give ${BEACON_HEALING} more HP.`,
  riposte: (by) => `If it attacks ${by}, ${by} strikes first.`,
  ongoing: () => "Takes this damage at the start of each turn.",
};

/** A condition a hero's power can cause, explained to whoever uses it. */
export const explainCondition = (type: ConditionType): { name: string; text: string } => ({
  name: CONDITION_NAMES[type], text: CONDITION_RULES[type]("you", "An ally"),
});

/** Name, who caused it, what it does and how long it lasts. */
export function describeCondition(state: GameState, condition: ActiveCondition): { name: string; text: string } {
  const { type, sourceId, allyId, until, saveEnds } = condition;
  const nameOf = (id: string) => getCreature(state, id).name;
  const by = nameOf(sourceId);
  const now = until && until.skip === 0 && until.when === "end" && activeCreature(state).id === until.creatureId;
  const lasts = until ? ` Until the ${until.when} of ${nameOf(until.creatureId)}'s ${now ? "current" : "next"} turn.` : saveEnds ? ` A saving throw at the end of each turn ends it, with ${SAVE_DC} or more on a d20.` : "";
  const name = conditionName(condition);
  return {
    name: `${name[0].toUpperCase()}${name.slice(1)} (${by})`,
    text: CONDITION_RULES[type](by, allyId ? nameOf(allyId) : "An ally") + lasts,
  };
}

/** Exact HP for heroes. For monsters, only what you could see. */
export function describeHp(statBlocks: StatBlocks, creature: Creature): string {
  if (isDying(creature)) return `Dying (${creature.deathFailures} of ${DEADLY_FAILURES} saves failed)`;
  if (!isAlive(creature)) return creature.object ? "Destroyed" : creature.team === "heroes" ? "Dead" : "Defeated";
  const { maxHp } = getStatBlock(statBlocks, creature.statBlockId);
  const bloodied = isBloodied(statBlocks, creature);
  if (creature.object) return bloodied ? "Cracked" : creature.hp < maxHp ? "Damaged" : "Intact";
  if (creature.team === "monsters") return bloodied ? "Bloodied" : creature.hp < maxHp ? "Hurt" : "Unhurt";
  return `${bloodied ? "Bloodied " : ""}${creature.hp}/${maxHp}${creature.tempHp ? ` +${creature.tempHp}` : ""}`;
}

export function describeRange({ min, max }: Range): string {
  if (min === undefined) return max === undefined ? "?" : `${max} or less`;
  if (max === undefined) return `${min} or more`;
  return min === max ? String(min) : `${min} to ${max}`;
}

export const signed = (value: number): string => (value < 0 ? `${value}` : `+${value}`);

/** "necrotic damage", or just "damage". */
export const damageName = (type?: DamageType): string => (type ? `${type} damage` : "damage");

/**
 * How damage adds up, like "7 (1d8) + 5 + 9 (2d8 Sneak Attack)". changed is what a weakness added or a
 * resistance took off. Empty if it's just a fixed amount, with nothing to explain.
 */
export function describeRoll({ parts, critical, halved }: DamageRoll, changed = 0, type?: DamageType): string {
  if (!parts.some(({ dice }) => dice) && parts.length < 2 && halved === 0 && changed === 0) return "";
  const join = (amount: number, i: number) => (i === 0 ? `${amount}` : `${amount < 0 ? "-" : "+"} ${Math.abs(amount)}`);
  const sum = parts.map(({ amount, dice, from }, i) => {
    const maximum = critical && dice && from !== "high crit" ? "max" : "";
    const notes = [maximum, dice, from].filter(Boolean).join(" ");
    return `${join(amount, i)}${notes ? ` (${notes})` : ""}`;
  }).join(" ");
  const half = ["", ", halved", ", halved twice"][halved];
  const change = changed === 0 ? "" : `${half ? "," : ""} ${join(changed, 1)} (${changed > 0 ? "weak to" : "resists"} ${type})`;
  return `${sum}${half}${change}`;
}

/** What its brutal and high crit properties do. Empty if it has neither. */
export const weaponExtras = ({ dice, brutal, highCrit }: Weapon): string =>
  [...(brutal ? [`rerolls damage dice of ${brutal} or less`] : []), ...(highCrit ? [`+${dice} on a critical hit`] : [])].join(", ");

function describeEffect(effect: Effect, detail: PowerDetail = "full"): string {
  switch (effect.type) {
    case "damage": {
      const name = damageName(effect.damageType);
      if (detail === "seen") return name;
      if (!effect.dice) return `${effect.bonus} ${name}`;
      return `${effect.dice}${effect.bonus ? signed(effect.bonus) : ""} ${name}`;
    }
    case "damageAnother":
      return `${effect.amount} damage to another enemy next to you`;
    case "pushAndFollow":
      return "push 1 and follow";
    case "push":
      return `push ${effect.squares}`;
    case "pull":
      return `pull ${effect.squares}`;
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
    case "flee": {
      const extra = effect.plus === 0 ? "" : effect.plus > 0 ? ` plus ${effect.plus}` : ` minus ${-effect.plus}`;
      return `the target runs as far from you as it can, up to its speed${extra}, and provokes opportunity attacks`;
    }
    case "condition":
      return effect.condition === "prone" ? "knock prone" : CONDITION_NAMES[effect.condition];
    case "ongoing":
      return `${detail === "seen" ? "ongoing damage" : conditionName({ type: "ongoing", ongoing: effect })} (save ends)`;
    case "raise":
      return "it stands back up";
    case "secondWind":
      return "recover a quarter of your HP, +2 to all defenses until your next turn";
  }
}

const USAGE_NAMES: Record<Usage, string> = { encounter: "Encounter", daily: "Daily" };

/**
 * How much of a power to tell. Players never learn a monster's attack bonus. "known" leaves only
 * that out, and "seen" is for monsters they haven't identified: no attack, and no damage numbers.
 */
export type PowerDetail = "full" | "known" | "seen";

export type PowerSection = "Usage" | "Weapon" | "Target" | "Attack" | "Hit" | "Effect" | "Special" | "Miss" | "Area";

/** The rules text, shown on sheets, as a tooltip and while the power is selected. */
export const describePower = (power: Power, detail: PowerDetail = "full"): string =>
  `${powerParts(power, detail).map(([, text]) => text).join(", ")}.`;

/** Every rule of a power, in order, and which section of its card it goes in. */
export function powerParts(power: Power, detail: PowerDetail = "full"): [PowerSection, string][] {
  const { maxTargets, zone, target, attack, hit, usage, uses, effect, moveFirst, halfOnMiss, missDamage, riposte, reliable, secondAttack, invigorating, swap } = power;
  const parts: [PowerSection, string][] = [];
  const add = (section: PowerSection, ...texts: string[]) => parts.push(...texts.map((text): [PowerSection, string] => [section, text]));
  add("Usage", usage ? USAGE_NAMES[usage] : "At-will");
  // Their names don't say which weapon they use.
  if ((power.basic || power.rangedBasic) && power.weapon) add("Weapon", `with your ${power.weapon.toLowerCase()}`);
  if (uses) add("Usage", `${uses} times per battle`);
  if (target.type === "ally") add("Target", `you or an ally within ${target.range} squares`);
  if (target.type === "fallen") add("Target", `the bones of a fallen skeleton within ${target.range} squares, unless someone stands on them`);
  if (target.type === "burst") {
    add("Target", `every ${target.undeadOnly ? "undead " : ""}enemy ${target.radius === 1 ? "next to you" : `within ${target.radius} squares`}`);
  }
  if (target.type === "melee") add("Target", `melee ${target.reach}`);
  if (target.type === "ranged") add("Target", `ranged ${target.range}`);
  if (maxTargets) add("Target", secondAttack ? "one attack on each of two targets" : "one or two targets");
  const caught = (everyone?: true) => (everyone ? "everyone, allies included," : "every enemy");
  if (target.type === "blast") add("Target", `${caught(target.everyone)} in a ${target.size}×${target.size} area next to you`);
  if (target.type === "area") {
    const size = 2 * target.radius + 1;
    if (zone?.lasts === "eruption") add("Target", `a ${size}×${size} area up to ${target.range} squares away`);
    else add("Target", `${caught(target.everyone)} in a ${size}×${size} area up to ${target.range} squares away`);
  }
  if (target.type === "teleport") add("Target", `teleport up to ${target.range} squares to a place you can see`);
  if (moveFirst) add("Target", `move ${moveFirst} first`);
  if (power.charge) add("Target", "first move 2 or more squares, up to your speed, each one closer to the target");
  if (attack && detail !== "seen") add("Attack", `${detail === "full" ? `+${attack.bonus} ` : ""}vs ${DEFENSE_NAMES[attack.vs]}`);
  add(attack ? "Hit" : "Effect", ...hit.map((item) => describeEffect(item, detail)));
  if (riposte) parts[parts.length - 1][1] += ` (+${riposte.attack.bonus} vs AC, ${riposte.hit.map((item) => describeEffect(item)).join(", ")})`;
  if (effect) add("Effect", ...effect.map((item) => `hit or miss, ${describeEffect(item, detail)}`));
  if (invigorating) add("Special", `${invigorating} temporary HP for you if you hit (invigorating)`);
  if (swap) add("Special", "hit or miss, you can switch places with an ally next to you");
  if (power.charge) add("Special", "ends your turn, unless you spend an action point");
  if (power.safe) add("Special", "doesn't provoke opportunity attacks");
  if (halfOnMiss) add("Miss", "half damage on a miss");
  if (zone?.lasts === "eruption") {
    const cost = `${detail === "seen" ? "" : `${zone.damage} `}${damageName(zone.damageType)}`;
    add("Area", `nothing happens until the start of your next turn, and then it erupts: ${cost} for ${zone.enemiesOnly ? "every enemy" : "anyone"} still inside`);
  } else if (zone) {
    const time = zone.lasts === "battle" ? "for the rest of the battle" : "until the end of your next turn";
    const who = zone.enemiesOnly ? "enemies" : "anyone";
    const when = `${zone.enemiesOnly ? "enter" : "entering"} it${zone.endTurn ? " or end their turn there" : ""}`;
    const cost = `${detail === "seen" ? "" : `${zone.damage} `}${damageName(zone.damageType)}${zone.slows ? " and slowed" : ""}`;
    add("Area", `the area stays ${time} (${cost} for ${who}${zone.enemiesOnly ? " that" : ""} ${when})`);
  }
  if (missDamage) add("Miss", `${detail === "seen" ? "" : `${missDamage} `}damage on a miss`);
  if (reliable) add("Miss", "not used up on a miss");
  return parts;
}
