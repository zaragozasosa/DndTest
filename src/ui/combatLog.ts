import { SKILL_NAMES } from "../rules/character/buildHero";
import { DEATH_SAVE_DC } from "../rules/combat/dying";
import { SAVE_DC } from "../rules/combat/saves";
import { DEADLY_FAILURES, getCreature, getStatBlock } from "../rules/creatures";
import { POWERS_DC, TYPE_DC, WEAKNESSES_DC, bestResult, knowsDefense } from "../rules/knowledge";
import type { AttackKind, GameEvent } from "../rules/types";
import type { BattleStore } from "../store";
import { DEFENSE_NAMES, WINNER_TEXT, conditionName, damageName, describeRoll, signed } from "./describe";
import { byId, element } from "./dom";

const ATTACK_VERBS: Record<AttackKind, string> = {
  normal: "attacks",
  opportunity: "makes an opportunity attack on",
  challenge: "uses Combat Challenge on",
  riposte: "strikes first at",
};

/** Part of a line: plain text, or something that stands out. */
type Part = string | HTMLElement | Part[];
const line = (texts: TemplateStringsArray, ...parts: Part[]): Part[] =>
  texts.flatMap((text, i) => (i < parts.length ? [text, parts[i]] : [text]));
const flatten = (part: Part): (string | HTMLElement)[] => (Array.isArray(part) ? part.flatMap(flatten) : [part]);
const bold = (text: string): HTMLElement => element("strong", text);
const listed = (parts: Part[]): Part[] => parts.flatMap((part, i) => (i > 0 ? [", ", part] : [part]));

/** Bold means that something happened, so a miss stays plain. */
const OUTCOME_TEXT = { miss: () => "Miss.", hit: () => bold("Hit."), critical: () => element("strong", "Critical hit!", "critical") };

function describeEvent(store: BattleStore, event: GameEvent, next?: GameEvent): Part {
  if (event.type === "battleEnded") return bold(`${WINNER_TEXT[event.winner]}!`);
  /** A creature's name, in its side's color. */
  const who = (id: string): HTMLElement => {
    const { name, team } = getCreature(store.state, id);
    return element("strong", name, team);
  };

  if (event.type === "knowledgeChecked") {
    const { name } = getStatBlock(store.statBlocks, event.statBlockId);
    const rolls = listed(event.rolls.map(({ creatureId, skill, total, rerolled, natural20 }) => line`${who(creatureId)} ${String(total)} (${SKILL_NAMES[skill]}${rerolled === undefined ? "" : `, rerolled from ${rerolled}`}${natural20 ? ", natural 20!" : ""})`));
    const best = bestResult(event.rolls);
    // Everyone can see what an object does, so only its weaknesses are left to learn.
    const isObject = store.state.creatures.some(({ statBlockId, object }) => object && statBlockId === event.statBlockId);
    let learned = "You don't recognize it.";
    if (best >= WEAKNESSES_DC) learned = `You know its ${isObject ? "" : "powers, "}weaknesses and resistances.`;
    else if (isObject) learned = "You don't know its weaknesses.";
    else if (best >= POWERS_DC) learned = "You know its powers.";
    else if (best >= TYPE_DC) learned = "You know what it is.";
    return line`${element("strong", name, "monsters")}: ${rolls}. ${learned}`;
  }

  const creature = getCreature(store.state, event.creatureId);
  const name = who(event.creatureId);
  switch (event.type) {
    case "initiativeRolled":
      return line`${name} rolls ${String(event.roll)} for initiative (total ${String(event.total)}).`;
    case "delayed":
      return line`${name} delays, and will act after ${who(event.afterId)} from now on.`;
    case "turnStarted":
      return line`Round ${String(event.round)}: ${name}`;
    case "moved": {
      const squares = `${event.cost} ${event.cost === 1 ? "square" : "squares"}`;
      if (event.continued) return line`${name} keeps moving, ${squares} more.`;
      if (event.spent === "fear") return line`${name} runs away in fear, ${squares}.`;
      if (event.spent === "charge") return line`${name} charges ${squares}.`;
      return line`${name} ${event.manner === "shift" ? "shifts" : "moves"} ${squares} (${event.spent === "power" ? "part of the attack" : `${event.spent} action`}).`;
    }
    case "attackRolled": {
      const { powers } = getStatBlock(store.statBlocks, creature.statBlockId);
      const power = powers.find((p) => p.id === event.powerId)!;
      const { team, statBlockId } = getCreature(store.state, event.targetId);
      // The sum would give away a monster's attack bonus.
      const sum = creature.team === "heroes" ? `${event.roll} + ${event.total - event.roll} = ${event.total}` : `${event.total}`;
      const known = team === "heroes" || knowsDefense(store.state, getStatBlock(store.statBlocks, statBlockId), event.vs);
      const versus = `${DEFENSE_NAMES[event.vs]}${known ? ` ${event.defense}` : ""}`;
      const verb = ATTACK_VERBS[event.kind];
      const notes = event.bonuses.map(({ label, value }) => `${signed(value)} from ${label}`);
      const included = notes.length > 0 ? ` (with ${notes.join(", ")})` : "";
      const kept = event.outcome === "miss" && power.reliable && next?.type !== "heroicEffort" ? ` ${power.name} isn't used up.` : "";
      return line`${name} ${verb} ${who(event.targetId)} (${power.name}): ${sum}${included} vs ${versus}. ${OUTCOME_TEXT[event.outcome]()}${kept}`;
    }
    case "damaged": {
      // Only for heroes: a monster's dice are its secret.
      const byHero = event.rolled && getCreature(store.state, event.rolled.userId).team === "heroes";
      const sum = byHero ? describeRoll(event.rolled!, event.changed, event.damageType) : "";
      const sneak = event.sneakAttack > 0 ? `, ${event.sneakAttack} of it from Sneak Attack` : "";
      const absorbed = event.absorbed > 0 ? `, ${event.absorbed} of it from temporary HP` : "";
      const { changed = 0 } = event;
      const weakness = changed > 0 ? `, ${changed} of it from a weakness to ${event.damageType}` : changed < 0 ? `, after resisting ${-changed}` : "";
      const { maxHp } = getStatBlock(store.statBlocks, creature.statBlockId);
      const bloodied = event.hp > 0 && event.hp <= Math.floor(maxHp / 2) ? line` (${bold("bloodied")})` : "";
      const left = creature.team === "heroes" ? ` (${event.hp} HP left)` : bloodied;
      if (event.ongoing) return line`${name} takes ${bold(`${event.amount} ongoing ${damageName(event.damageType)}`)}${weakness}${absorbed}${left}.`;
      const how = sum ? `: ${sum}` : `${sneak}${weakness}`;
      return line`${name} takes ${bold(`${event.amount} ${damageName(event.damageType)}`)}${how}${absorbed}${left}.`;
    }
    case "tempHpGained":
      return line`${name} gets ${bold(`${event.amount} temporary HP`)}.`;
    case "actionPointSpent":
      return line`${name} spends an action point for another standard action.`;
    case "secondChance":
      return line`${name} uses Second Chance: ${who(event.attackerId)} has to roll again.`;
    case "heroicEffort":
      return line`${name} uses Heroic Effort: +4 to that roll.`;
    case "hid": {
      const fooled = listed(event.from.map((id) => line`${who(id)}`));
      const check = `${event.roll} + ${event.total - event.roll} = ${event.total}`;
      return event.from.length > 0
        ? line`${name} tries to hide (Stealth): ${check}. ${bold("Hidden")} from ${fooled}.`
        : line`${name} tries to hide (Stealth): ${check}. Nobody is fooled.`;
    }
    case "searched":
      return line`${name} searches for ${who(event.targetId)} (Perception): ${String(event.total)} vs Stealth ${String(event.stealth)}. ${event.found ? bold("Found") : "Finds nothing"}.`;
    case "hitNobody":
      return line`${name} attacks the place where someone hid (${getStatBlock(store.statBlocks, creature.statBlockId).powers.find((p) => p.id === event.powerId)!.name}), but hits nobody.`;
    case "spotted":
      if (event.because === "bumped") return line`${listed(event.by.map((id) => line`${who(id)}`))} bumps into ${name}, and ${bold("finds")} them.`;
      if (event.because) return line`${name} is no longer hidden after ${event.because === "attacked" ? "attacking" : "moving more than 2 squares"}.`;
      return line`${listed(event.by.map((id) => line`${who(id)}`))} can see ${name} again.`;
    case "weaponSwitched":
      return line`${name} switches to the ${event.weapon.toLowerCase()} (minor action).`;
    case "defeated":
      if (event.dying) return line`${name} falls, and is ${bold("dying")}. Healing would wake them up.`;
      if (event.burned) return line`${name} is ${bold("defeated")}, and burns to ash. There are no bones to raise.`;
      return creature.object ? line`${name} ${bold("shatters")}.` : line`${name} is ${bold("defeated")}.`;
    case "transformed":
      return line`${name} ${bold("transforms")}! It shakes off every effect, and attacks everyone next to it from now on.`;
    case "raised":
      return line`${who(event.byId)} raises ${name} from its bones.`;
    case "savingThrow":
      return line`${name} makes a saving throw against ${conditionName(event.condition)}: ${String(event.roll)}. ${event.saved ? line`${bold("Saved")}, so it ends.` : line`${bold("Failed")}, it takes ${String(SAVE_DC)} or more.`}`;
    case "deathSave": {
      const rolled = line`${name} makes a death save: ${String(event.roll)}.`;
      if (event.failures >= DEADLY_FAILURES) return line`${rolled} ${bold("Failed")} for the third time. ${who(event.creatureId)} ${bold("dies")}.`;
      if (event.roll < DEATH_SAVE_DC) return line`${rolled} ${bold("Failed")} (${String(event.failures)} of ${String(DEADLY_FAILURES)}).`;
      return line`${rolled} ${event.roll === 20 ? bold("Back in the fight!") : "No change."}`;
    }
    case "stoodUp":
      return line`${name} stands up.`;
    case "moveUndone":
      return line`${name} takes that move back.`;
    case "healed":
      if (event.revived) return line`${name} recovers ${bold(`${event.amount} HP`)} and ${bold("wakes up")}.`;
      return line`${name} recovers ${bold(`${event.amount} HP`)}${creature.team === "heroes" ? ` (${event.hp} HP now)` : ""}.`;
    case "pushed":
      return line`${name} is pushed back${event.squares > 1 ? ` ${event.squares} squares` : ""}.`;
    case "pulled":
      return line`${name} is pulled ${event.squares === 1 ? "1 square" : `${event.squares} squares`}.`;
    case "slid":
      return line`${name} slides 1 square.`;
    case "teleported":
      return line`${name} teleports.`;
    case "zoneCreated":
      return event.erupts
        ? line`${name} starts an ${bold(event.name)}. It goes off at the start of ${who(event.creatureId)}'s next turn: ${bold("get out of the area!")}`
        : line`${event.name} fills the area.`;
    case "zoneErupted":
      return line`${name}'s ${bold(event.name)} goes off.`;
    case "zoneHurt":
      return line`${name} is caught in ${event.name}.`;
    case "followed":
      return line`${name} steps into the gap.`;
    case "goblinTactics":
      return line`${name} uses Goblin Tactics, and shifts 1 square.`;
    case "steppedAway":
      return line`${name} shifts 1 square.`;
    case "swapped":
      return line`${name} and ${who(event.allyId)} switch places.`;
    case "lured":
      return line`${name} is lured into the gap.`;
    case "attackLost":
      return line`${name} can no longer reach ${who(event.targetId)}, and loses the attack.`;
    case "stopped":
      return line`${name} is stopped in its tracks.`;
    case "conditionApplied":
      switch (event.condition) {
        case "marked":
          return line`${name} is ${bold("marked")} by ${who(event.sourceId)}.`;
        case "slowed":
          return line`${name} is ${bold("slowed")} (speed 2).`;
        case "immobilized":
          return line`${name} is ${bold("immobilized")} (can't move).`;
        case "prone":
          return line`${name} is ${bold("prone")} (-2 to hit, and has to stand up to move).`;
        case "weakened":
          return line`${name} is ${bold("weakened")} (deals half damage).`;
        case "branded":
          return line`${name} is ${bold("branded")}: ${who(event.allyId!)} gets +3 to hit it in melee.`;
        case "exposed":
          return line`${name} is ${bold("exposed")}: ${who(event.allyId!)} gets +2 to hit it with their next attack.`;
        case "emboldened":
          return line`${name} gets ${bold("+2 to attack rolls")} (Battle Cleric's Lore).`;
        case "riposte":
          return line`${who(event.sourceId)} is ready to riposte if ${name} attacks.`;
        case "shielded":
          return line`${name} gets ${bold("+1 AC")}.`;
        case "beacon":
          return line`${name}'s healing is stronger for the rest of the battle.`;
        case "cantShift":
          return line`${name} ${bold("can't shift")}.`;
        case "dazed":
          return line`${name} is ${bold("dazed")} (one action per turn, grants combat advantage).`;
        case "blinded":
          return line`${name} is ${bold("blinded")} (-5 to hit, no opportunity attacks, grants combat advantage).`;
        case "ongoing":
          return line`${name} takes ${bold(conditionName({ type: "ongoing", ongoing: event.ongoing }))} each turn, until a saving throw ends it.`;
        case "guarded":
          return line`${name} gets ${bold("+2 to all defenses")} until its next turn.`;
      }
  }
}

/** What an attack, a zone or a raised skeleton leads to. The rest starts a line of its own. */
const CAUSES: GameEvent["type"][] = ["attackRolled", "zoneHurt", "raised", "zoneErupted", "transformed", "deathSave"];
const RESULTS: GameEvent["type"][] = [
  "damaged", "healed", "defeated", "tempHpGained", "conditionApplied", "pushed", "pulled", "slid", "followed", "steppedAway", "lured",
  "swapped", "goblinTactics", "stopped", "zoneCreated",
];

/** A divider for each turn, and an indent for whatever was caused by an earlier event. */
function styleOf(events: GameEvent[], i: number): string {
  if (events[i].type === "turnStarted") return "turn";
  const thisTurn = events.slice(events.slice(0, i).findLastIndex((event) => event.type === "turnStarted") + 1, i);
  return RESULTS.includes(events[i].type) && thisTurn.some((event) => CAUSES.includes(event.type)) ? "result" : "";
}

/** Adds a line to the combat log for everything that happens. */
export function setupCombatLog(store: BattleStore, openingEvents: GameEvent[]): void {
  const log = byId("log");
  const add = (events: GameEvent[]) => {
    if (events.length === 0) return;
    log.append(...events.map((event, i) => {
      const row = element("p", "", styleOf(events, i));
      const parts = flatten(describeEvent(store, event, events[i + 1]));
      // The divider is a flex box, which would split up its text.
      if (event.type === "turnStarted") {
        const title = element("span", "");
        title.append(...parts);
        row.append(title);
      } else row.append(...parts);
      return row;
    }));
    log.scrollTop = log.scrollHeight;
  };
  store.subscribe(add);
  add(openingEvents);
}
