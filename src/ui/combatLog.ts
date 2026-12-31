import { SKILL_NAMES } from "../rules/character/buildHero";
import { getCreature, getStatBlock } from "../rules/creatures";
import { POWERS_DC, TYPE_DC, knowsDefense } from "../rules/knowledge";
import type { AttackKind, GameEvent } from "../rules/types";
import type { BattleStore } from "../store";
import { DEFENSE_NAMES, WINNER_TEXT, signed } from "./describe";
import { byId, element } from "./dom";

const ATTACK_VERBS: Record<AttackKind, string> = {
  normal: "attacks",
  opportunity: "makes an opportunity attack on",
  challenge: "uses Combat Challenge on",
  riposte: "strikes first at",
};
const OUTCOME_TEXT = { miss: "Miss.", hit: "Hit.", critical: "Critical hit!" };

function describeEvent(store: BattleStore, event: GameEvent, next?: GameEvent): string {
  if (event.type === "battleEnded") return `${WINNER_TEXT[event.winner]}!`;

  if (event.type === "knowledgeChecked") {
    const { name } = getStatBlock(store.statBlocks, event.statBlockId);
    const rolls = event.rolls.map(({ creatureId, total }) => `${getCreature(store.state, creatureId).name} ${total}`).join(", ");
    const best = Math.max(...event.rolls.map(({ total }) => total));
    let learned = "You don't recognize it.";
    if (best >= POWERS_DC) learned = "You know its powers and defenses.";
    else if (best >= TYPE_DC) learned = "You know what it is.";
    return `${name}, ${SKILL_NAMES[event.skill]} check: ${rolls}. ${learned}`;
  }

  const creature = getCreature(store.state, event.creatureId);
  const { name } = creature;
  switch (event.type) {
    case "initiativeRolled":
      return `${name} rolls ${event.roll} for initiative (total ${event.total}).`;
    case "turnStarted":
      return `Round ${event.round}: ${name}'s turn.`;
    case "moved": {
      const squares = `${event.cost} ${event.cost === 1 ? "square" : "squares"}`;
      if (event.continued) return `${name} keeps moving, ${squares} more.`;
      return `${name} ${event.manner === "shift" ? "shifts" : "moves"} ${squares} (${event.spent === "power" ? "part of the attack" : `${event.spent} action`}).`;
    }
    case "attackRolled": {
      const { powers } = getStatBlock(store.statBlocks, creature.statBlockId);
      const power = powers.find((p) => p.id === event.powerId)!;
      const { name: target, team, statBlockId } = getCreature(store.state, event.targetId);
      const sum = `${event.roll} + ${event.total - event.roll} = ${event.total}`;
      const known = team === "heroes" || knowsDefense(store.state, getStatBlock(store.statBlocks, statBlockId), event.vs);
      const versus = `${DEFENSE_NAMES[event.vs]}${known ? ` ${event.defense}` : ""}`;
      const verb = ATTACK_VERBS[event.kind];
      const notes = event.bonuses.map(({ label, value }) => `${signed(value)} from ${label}`);
      const included = notes.length > 0 ? ` (with ${notes.join(", ")})` : "";
      const kept = event.outcome === "miss" && power.reliable && next?.type !== "heroicEffort" ? ` ${power.name} isn't used up.` : "";
      return `${name} ${verb} ${target} (${power.name}): ${sum}${included} vs ${versus}. ${OUTCOME_TEXT[event.outcome]}${kept}`;
    }
    case "damaged": {
      const sneak = event.sneakAttack > 0 ? `, ${event.sneakAttack} of it from Sneak Attack` : "";
      const absorbed = event.absorbed > 0 ? `, ${event.absorbed} of it from temporary HP` : "";
      const { maxHp } = getStatBlock(store.statBlocks, creature.statBlockId);
      const bloodied = event.hp > 0 && event.hp <= Math.floor(maxHp / 2) ? " (bloodied)" : "";
      const left = creature.team === "heroes" ? ` (${event.hp} HP left)` : bloodied;
      return `${name} takes ${event.amount} damage${sneak}${absorbed}${left}.`;
    }
    case "tempHpGained":
      return `${name} gets ${event.amount} temporary HP.`;
    case "actionPointSpent":
      return `${name} spends an action point for another standard action.`;
    case "secondChance":
      return `${name} uses Second Chance: ${getCreature(store.state, event.attackerId).name} has to roll again.`;
    case "heroicEffort":
      return `${name} uses Heroic Effort: +4 to that roll.`;
    case "weaponSwitched":
      return `${name} switches to the ${event.weapon.toLowerCase()} (minor action).`;
    case "defeated":
      return `${name} is defeated.`;
    case "healed":
      return `${name} recovers ${event.amount} HP${creature.team === "heroes" ? ` (${event.hp} HP now)` : ""}.`;
    case "pushed":
      return `${name} is pushed back${event.squares > 1 ? ` ${event.squares} squares` : ""}.`;
    case "slid":
      return `${name} slides 1 square.`;
    case "teleported":
      return `${name} teleports.`;
    case "zoneCreated":
      return `${event.name} fills the area.`;
    case "zoneHurt":
      return `${name} is caught in ${event.name}.`;
    case "followed":
      return `${name} steps into the gap.`;
    case "steppedAway":
      return `${name} shifts 1 square.`;
    case "lured":
      return `${name} is lured into the gap.`;
    case "attackLost":
      return `${name} can no longer reach ${getCreature(store.state, event.targetId).name}, and loses the attack.`;
    case "stopped":
      return `${name} is stopped in its tracks.`;
    case "conditionApplied":
      switch (event.condition) {
        case "marked":
          return `${name} is marked by ${getCreature(store.state, event.sourceId).name}.`;
        case "slowed":
          return `${name} is slowed (speed 2).`;
        case "immobilized":
          return `${name} is immobilized (can't move).`;
        case "weakened":
          return `${name} is weakened (deals half damage).`;
        case "branded":
          return `${name} is branded: ${getCreature(store.state, event.allyId!).name} gets +3 to hit it in melee.`;
        case "exposed":
          return `${name} is exposed: ${getCreature(store.state, event.allyId!).name} gets +2 to hit it with their next attack.`;
        case "riposte":
          return `${getCreature(store.state, event.sourceId).name} is ready to riposte if ${name} attacks.`;
        case "shielded":
          return `${name} gets +1 AC.`;
        case "beacon":
          return `${name}'s healing is stronger for the rest of the battle.`;
        case "cantShift":
          return `${name} can't shift.`;
        case "dazed":
          return `${name} is dazed (one action per turn, grants combat advantage).`;
        case "blinded":
          return `${name} is blinded (-5 to hit, no opportunity attacks, grants combat advantage).`;
        case "guarded":
          return `${name} gets +2 to all defenses until its next turn.`;
      }
  }
}

/** Adds a line to the combat log for everything that happens. */
export function setupCombatLog(store: BattleStore, openingEvents: GameEvent[]): void {
  const log = byId("log");
  const add = (events: GameEvent[]) => {
    if (events.length === 0) return;
    log.append(...events.map((event, i) => element("p", describeEvent(store, event, events[i + 1]))));
    log.scrollTop = log.scrollHeight;
  };
  store.subscribe(add);
  add(openingEvents);
}
