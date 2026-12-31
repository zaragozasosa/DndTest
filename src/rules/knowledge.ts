// What the party knows about the monsters: from a check when the battle starts, and from fighting them.
import { getCreature, getStatBlock } from "./creatures";
import { rollDie } from "./dice";
import type { Creature, Defense, GameEvent, GameState, Knowledge, Range, StatBlock, StatBlocks } from "./types";

/** The check needed to know what it is. */
export const TYPE_DC = 15;
/** The check needed to know its powers too. Our own rule: it also gives its defenses. */
export const POWERS_DC = 20;

const NOTHING: Knowledge = { best: 0, powers: [], defenses: {} };
const about = (state: GameState, statBlockId: string): Knowledge => state.knowledge[statBlockId] ?? NOTHING;

export const bestCheck = (state: GameState, statBlockId: string): number => about(state, statBlockId).best;
export const knowsType = (state: GameState, statBlockId: string): boolean => about(state, statBlockId).best >= TYPE_DC;
export const knowsEverything = (state: GameState, statBlockId: string): boolean => about(state, statBlockId).best >= POWERS_DC;
export const knowsPower = (state: GameState, statBlockId: string, powerId: string): boolean =>
  knowsEverything(state, statBlockId) || about(state, statBlockId).powers.includes(powerId);
/** What the party knows about one of its defenses. The exact number has the same min and max. */
export function knownDefense(state: GameState, { id, defenses }: StatBlock, defense: Defense): Range {
  if (knowsEverything(state, id)) return { min: defenses[defense], max: defenses[defense] };
  return about(state, id).defenses[defense] ?? {};
}
export function knowsDefense(state: GameState, statBlock: StatBlock, defense: Defense): boolean {
  const { min, max } = knownDefense(state, statBlock, defense);
  return min !== undefined && min === max;
}

/** Every hero rolls once for each kind of monster. It takes no action, and the best roll counts for the party. */
export function checkKnowledge(
  statBlocks: StatBlocks, creatures: Creature[], seed: number,
): { knowledge: GameState["knowledge"]; events: GameEvent[] } {
  const knowledge: GameState["knowledge"] = {};
  const events: GameEvent[] = [];
  let rng = seed;
  const kinds = new Set(creatures.filter((c) => c.team === "monsters").map((c) => c.statBlockId));
  for (const statBlockId of kinds) {
    const skill = getStatBlock(statBlocks, statBlockId).knowledge;
    if (!skill) continue;
    const rolls = creatures.flatMap((hero) => {
      const bonus = getStatBlock(statBlocks, hero.statBlockId).skills?.[skill];
      if (hero.team !== "heroes" || bonus === undefined) return [];
      const roll = rollDie(rng, 20);
      rng = roll.rng;
      return [{ creatureId: hero.id, total: roll.result + bonus }];
    });
    if (rolls.length === 0) continue;
    knowledge[statBlockId] = { ...NOTHING, best: Math.max(...rolls.map(({ total }) => total)) };
    events.push({ type: "knowledgeChecked", statBlockId, skill, rolls });
  }
  return { knowledge, events };
}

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
    if (event.type !== "attackRolled") continue;
    const attacker = getCreature(state, event.creatureId);
    const target = getCreature(state, event.targetId);
    if (attacker.team === "monsters") learn(attacker.statBlockId, (known) => ({ ...known, powers: including(known.powers, event.powerId) }));
    if (target.team === "monsters") learn(target.statBlockId, (known) => {
      const normal = getStatBlock(statBlocks, target.statBlockId).defenses[event.vs];
      return { ...known, defenses: { ...known.defenses, [event.vs]: narrow(known.defenses[event.vs] ?? {}, event, normal) } };
    });
  }
  return knowledge === state.knowledge ? state : { ...state, knowledge };
}
