import { getCreature, getStatBlock, getWinner, isAlive, mainWeapon } from "../creatures";
import { rollDie } from "../dice";
import { checkKnowledge } from "../knowledge";
import type { Creature, GameEvent, GameMap, Pool, Spawn, StatBlocks } from "../types";
import { endTurnInZones, expireConditions } from "./effects";
import { freshActions, updateCreature, type Step } from "./step";

/** Our own rule, so the party has to choose. By the book, each hero has their own. */
const PARTY_POOL: Pool = { dailies: 1, actionPoints: 1 };
const NOTHING: Pool = { dailies: 0, actionPoints: 0 };

/** Roll initiative and start round 1. */
export function startBattle(statBlocks: StatBlocks, map: GameMap, spawns: Spawn[], seed: number): Step {
  if (spawns.length === 0) throw new Error("A battle needs at least one creature");

  let rng = seed;
  const events: GameEvent[] = [];
  const modifier = (spawn: Spawn) => getStatBlock(statBlocks, spawn.statBlockId).initiativeMod;

  const creatures = spawns.map((spawn): Creature => {
    const roll = rollDie(rng, 20);
    rng = roll.rng;
    const initiative = roll.result + modifier(spawn);
    events.push({ type: "initiativeRolled", creatureId: spawn.id, roll: roll.result, total: initiative });
    return {
      ...spawn,
      hp: getStatBlock(statBlocks, spawn.statBlockId).maxHp,
      tempHp: 0,
      initiative,
      actions: freshActions(),
      movementLeft: 0,
      opportunityUsed: false,
      immediateUsed: false,
      sneakAttackUsed: false,
      hasActed: false,
      extraStandard: false,
      surging: false,
      wielding: mainWeapon(getStatBlock(statBlocks, spawn.statBlockId)),
      usedPowers: [],
      conditions: [],
    };
  });

  // Ties go to the higher modifier, then to whoever is listed first.
  const turnOrder = [...creatures]
    .sort((a, b) => b.initiative - a.initiative || modifier(b) - modifier(a))
    .map((c) => c.id);

  // Its own dice, so the checks don't change the rolls of the battle.
  const checked = checkKnowledge(statBlocks, creatures, ~seed);
  events.push(...checked.events, { type: "turnStarted", creatureId: turnOrder[0], round: 1 });
  const pools = { heroes: PARTY_POOL, monsters: NOTHING };
  const state = { map, creatures, turnOrder, turnIndex: 0, round: 1, zones: [], pools, knowledge: checked.knowledge, slides: [], rng };
  return { state: updateCreature(state, turnOrder[0], { hasActed: true }), events };
}

export function nextTurn(before: Step): Step {
  const { state, events } = endTurnInZones(before, before.state.turnOrder[before.state.turnIndex]);
  if (getWinner(state)) return { state, events };
  let { turnIndex, round } = state;
  let current = expireConditions(state, state.turnOrder[turnIndex], "end");
  let nextId: string;
  for (;;) {
    turnIndex = (turnIndex + 1) % state.turnOrder.length;
    if (turnIndex === 0) round++;
    nextId = state.turnOrder[turnIndex];
    current = expireConditions(current, nextId, "start");
    if (isAlive(getCreature(current, nextId))) break;
    // Skipped, but conditions that wait for this turn still run out.
    current = expireConditions(current, nextId, "end");
  }

  const creatures = current.creatures.map((c) => ({ ...c, opportunityUsed: false }));
  return {
    state: updateCreature({
      ...current, creatures, turnIndex, round, slides: [], zones: current.zones.map((zone) => ({ ...zone, hurt: [] })),
    }, nextId, {
      actions: freshActions(),
      movementLeft: 0,
      immediateUsed: false,
      sneakAttackUsed: false,
      extraStandard: false,
      surging: false,
      hasActed: true,
    }),
    events: [...events, { type: "turnStarted", creatureId: nextId, round }],
  };
}
