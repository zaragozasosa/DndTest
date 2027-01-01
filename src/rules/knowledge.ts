// What the party knows about the monsters: from a check when the battle starts, and from fighting them.
import { getCreature, getStatBlock } from "./creatures";
import { rollDie } from "./dice";
import type { Creature, DamageType, Defense, GameEvent, GameState, Knowledge, KnowledgeRoll, Range, Skill, StatBlock, StatBlocks } from "./types";

/** The check needed to know what it is. */
export const TYPE_DC = 15;
/** The check needed to know its powers too. No check gives its defenses: you learn those by attacking. */
export const POWERS_DC = 20;
/** The check needed to know its weaknesses and resistances as well. */
export const WEAKNESSES_DC = 25;

const NOTHING: Knowledge = { best: 0, powers: [], defenses: {}, damageTypes: [] };
const about = (state: GameState, statBlockId: string): Knowledge => state.knowledge[statBlockId] ?? NOTHING;

export const bestCheck = (state: GameState, statBlockId: string): number => about(state, statBlockId).best;
export const knowsType = (state: GameState, statBlockId: string): boolean => about(state, statBlockId).best >= TYPE_DC;
export const knowsStats = (state: GameState, statBlockId: string): boolean => about(state, statBlockId).best >= POWERS_DC;
export const knowsPower = (state: GameState, statBlockId: string, powerId: string): boolean =>
  knowsStats(state, statBlockId) || about(state, statBlockId).powers.includes(powerId);
/** What hits and misses have shown about one of its defenses. The exact number has the same min and max. */
export const knownDefense = (state: GameState, { id }: StatBlock, defense: Defense): Range => about(state, id).defenses[defense] ?? {};
export function knowsDefense(state: GameState, statBlock: StatBlock, defense: Defense): boolean {
  const { min, max } = knownDefense(state, statBlock, defense);
  return min !== undefined && min === max;
}

export const knowsWeaknesses = (state: GameState, statBlockId: string): boolean => about(state, statBlockId).best >= WEAKNESSES_DC;
/** Does the party know what this type of damage does to it, from the check or from seeing it? */
export const knowsDamageType = (state: GameState, statBlockId: string, type: DamageType): boolean =>
  knowsWeaknesses(state, statBlockId) || about(state, statBlockId).damageTypes.includes(type);

/** The skill with the highest bonus. If several are tied, the first one. */
const bestSkill = (skills: Skill[], bonuses: Record<Skill, number>): Skill =>
  skills.reduce((best, skill) => (bonuses[skill] > bonuses[best] ? skill : best));

/** The result that counts for the party. Our own rule: a natural 20 always gives everything a check can. */
export const bestResult = (rolls: KnowledgeRoll[]): number =>
  Math.max(...rolls.map(({ total, natural20 }) => (natural20 ? Math.max(total, WEAKNESSES_DC) : total)));

/**
 * Every hero rolls once for each kind of monster, with their best skill for it. It takes no
 * action, and the best roll counts for the party.
 */
export function checkKnowledge(
  statBlocks: StatBlocks, creatures: Creature[], seed: number,
): { knowledge: GameState["knowledge"]; events: GameEvent[] } {
  const knowledge: GameState["knowledge"] = {};
  const events: GameEvent[] = [];
  let rng = seed;
  const kinds = new Set(creatures.filter((c) => c.team === "monsters").map((c) => c.statBlockId));
  for (const statBlockId of kinds) {
    const allowed = getStatBlock(statBlocks, statBlockId).knowledge;
    if (!allowed) continue;
    const rolls = creatures.flatMap((hero) => {
      const { skills, features } = getStatBlock(statBlocks, hero.statBlockId);
      if (hero.team !== "heroes" || !skills) return [];
      const skill = bestSkill(allowed, skills);
      const first = rollDie(rng, 20);
      const again = features?.rerollsSkill === skill && first.result < 20 && first.result + skills[skill] < TYPE_DC;
      const roll = again ? rollDie(first.rng, 20) : first;
      rng = roll.rng;
      return [{ creatureId: hero.id, skill, total: roll.result + skills[skill], ...(again && { rerolled: first.result + skills[skill] }), ...(roll.result === 20 && { natural20: true as const }) }];
    });
    if (rolls.length === 0) continue;
    knowledge[statBlockId] = { ...NOTHING, best: bestResult(rolls) };
    events.push({ type: "knowledgeChecked", statBlockId, rolls });
  }
  return { knowledge, events };
}

/** Listed with the powers it has used, although they are features. */
export const GOBLIN_TACTICS = "goblin-tactics";
export const SHIELD_WALL = "shield-wall";

const including = <T>(list: T[], item: T): T[] => (list.includes(item) ? list : [...list, item]);

type AttackRolled = Extract<GameEvent, { type: "attackRolled" }>;

/** What an attack shows about the defense, without the bonuses the target had at the time. */
function narrow(range: Range, { roll, total, outcome, defense }: AttackRolled, normal: number): Range {
  if (roll === 1) return range; // always misses, so it proves nothing
  const needed = total - (defense - normal);
  // A 20 always hits, but it's only a critical if the total was enough.
  const enough = roll === 20 ? outcome === "critical" : outcome !== "miss";
  return enough
    ? { ...range, max: Math.min(range.max ?? needed, needed) }
    : { ...range, min: Math.max(range.min ?? needed + 1, needed + 1) };
}

/** Seeing a monster use a power, or attacking one of its defenses, teaches the party about it. */
export function learnFrom(statBlocks: StatBlocks, state: GameState, events: GameEvent[]): GameState {
  let { knowledge } = state;
  const learn = (id: string, change: (known: Knowledge) => Knowledge) => {
    knowledge = { ...knowledge, [id]: change(knowledge[id] ?? NOTHING) };
  };
  for (const event of events) {
    if (event.type === "goblinTactics") {
      learn(getCreature(state, event.creatureId).statBlockId, (known) => ({ ...known, powers: including(known.powers, GOBLIN_TACTICS) }));
    }
    if (event.type === "raised") {
      learn(getCreature(state, event.byId).statBlockId, (known) => ({ ...known, powers: including(known.powers, event.powerId) }));
    }
    if (event.type === "zoneCreated" && getCreature(state, event.creatureId).team === "monsters") {
      learn(getCreature(state, event.creatureId).statBlockId, (known) => ({ ...known, powers: including(known.powers, event.powerId) }));
    }
    if (event.type === "damaged" && event.changed && event.damageType) {
      const { statBlockId, team } = getCreature(state, event.creatureId);
      const type = event.damageType;
      if (team === "monsters") learn(statBlockId, (known) => ({ ...known, damageTypes: including(known.damageTypes, type) }));
    }
    if (event.type !== "attackRolled") continue;
    const attacker = getCreature(state, event.creatureId);
    const target = getCreature(state, event.targetId);
    if (attacker.team === "monsters") learn(attacker.statBlockId, (known) => ({ ...known, powers: including(known.powers, event.powerId) }));
    if (target.team === "monsters") learn(target.statBlockId, (known) => {
      const { defenses, features } = getStatBlock(statBlocks, target.statBlockId);
      const normal = defenses[event.vs];
      // The shields only show when they get in the way.
      const walled = features?.shieldWall && event.defense > normal;
      const powers = walled ? including(known.powers, SHIELD_WALL) : known.powers;
      return { ...known, powers, defenses: { ...known.defenses, [event.vs]: narrow(known.defenses[event.vs] ?? {}, event, normal) } };
    });
  }
  return knowledge === state.knowledge ? state : { ...state, knowledge };
}
