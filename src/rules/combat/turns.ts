import { getCreature, getStatBlock, getWinner, hasCondition, isAlive, mainWeapon } from "../creatures";
import { rollDie } from "../dice";
import { checkKnowledge, learnFrom } from "../knowledge";
import type { Creature, GameEvent, GameMap, Hazard, Pool, Spawn, StatBlocks, Zone } from "../types";
import { deathSave } from "./dying";
import { endTurnInZones, erupt, expireConditions } from "./effects";
import { freshActions, updateCreature, type Step } from "./step";

/** Our own rule, so the party has to choose. By the book, each hero has their own. */
const PARTY_POOL: Pool = { dailies: 1, actionPoints: 1 };
const NOTHING: Pool = { dailies: 0, actionPoints: 0 };

/** Roll initiative and start round 1. */
export function startBattle(statBlocks: StatBlocks, map: GameMap, spawns: Spawn[], seed: number, hazards: Hazard[] = []): Step {
  if (spawns.length === 0) throw new Error("A battle needs at least one creature");

  let rng = seed;
  const events: GameEvent[] = [];
  const modifier = (spawn: Spawn) => getStatBlock(statBlocks, spawn.statBlockId).initiativeMod;

  const rollInitiative = (spawn: Spawn): number => {
    if (spawn.object) return 0;
    const roll = rollDie(rng, 20);
    rng = roll.rng;
    const total = roll.result + modifier(spawn);
    events.push({ type: "initiativeRolled", creatureId: spawn.id, roll: roll.result, total });
    return total;
  };
  const creatures = spawns.map((spawn): Creature => {
    const initiative = rollInitiative(spawn);
    return {
      ...spawn,
      hp: getStatBlock(statBlocks, spawn.statBlockId).maxHp,
      tempHp: 0,
      deathFailures: 0,
      initiative,
      actions: freshActions(),
      movementLeft: 0,
      lastMove: null,
      hiddenFrom: [],
      hiding: null,
      opportunityUsed: false,
      immediateUsed: false,
      sneakAttackUsed: false,
      hasActed: spawn.object === true, // First Strike is for creatures it can surprise
      extraStandard: false,
      surging: false,
      wielding: mainWeapon(getStatBlock(statBlocks, spawn.statBlockId)),
      usedPowers: [],
      conditions: [],
    };
  });

  // Ties go to the higher modifier, then to whoever is listed first.
  const turnOrder = creatures
    .filter((c) => !c.object)
    .sort((a, b) => b.initiative - a.initiative || modifier(b) - modifier(a))
    .map((c) => c.id);

  // Its own dice, so the checks don't change the rolls of the battle.
  const checked = checkKnowledge(statBlocks, creatures, ~seed);
  events.push(...checked.events, { type: "turnStarted", creatureId: turnOrder[0], round: 1 });
  const zones = hazards.map((hazard, i): Zone => (
    { ...hazard, id: `hazard-${i}`, sourceId: null, team: null, endTurn: true, until: null, hurt: [] }
  ));
  const pools = { heroes: PARTY_POOL, monsters: NOTHING };
  const state = { map, creatures, turnOrder, turnIndex: 0, round: 1, zones, pools, knowledge: checked.knowledge, slides: [], rng };
  const extraStandard = hasTwoActions(statBlocks, getCreature(state, turnOrder[0]));
  return { state: updateCreature(state, turnOrder[0], { hasActed: true, extraStandard }), events };
}

const hasTwoActions = (statBlocks: StatBlocks, creature: Creature): boolean =>
  getStatBlock(statBlocks, creature.statBlockId).features?.twoActions === true && !hasCondition(creature, "dazed");

export function nextTurn(statBlocks: StatBlocks, before: Step): Step {
  const ended = endTurnInZones(statBlocks, before, before.state.turnOrder[before.state.turnIndex]);
  const state = learnFrom(statBlocks, ended.state, ended.events.slice(before.events.length));
  let { events } = ended;
  if (getWinner(state)) return { state, events };
  let { turnIndex, round } = state;
  let current = state;
  /** Also for creatures that are down: their conditions still run out, and the dying roll to stay alive. */
  const endTurnOf = (id: string) => {
    ({ state: current, events } = deathSave(statBlocks, { state: expireConditions(current, id, "end"), events }, id));
  };
  endTurnOf(state.turnOrder[turnIndex]);
  let nextId: string;
  let erupting: Zone[];
  for (;;) {
    turnIndex = (turnIndex + 1) % state.turnOrder.length;
    if (turnIndex === 0) round++;
    nextId = state.turnOrder[turnIndex];
    erupting = current.zones.filter((zone) => zone.erupts && zone.sourceId === nextId);
    current = expireConditions(current, nextId, "start");
    if (isAlive(getCreature(current, nextId))) break;
    endTurnOf(nextId);
  }

  const creatures = current.creatures.map((c) => ({ ...c, opportunityUsed: false }));
  const started: Step = {
    state: updateCreature({
      ...current, creatures, turnIndex, round, slides: [], zones: current.zones.map((zone) => ({ ...zone, hurt: [] })),
    }, nextId, {
      actions: freshActions(),
      movementLeft: 0,
      lastMove: null,
      immediateUsed: false,
      sneakAttackUsed: false,
      extraStandard: hasTwoActions(statBlocks, getCreature(current, nextId)),
      surging: false,
      hasActed: true,
    }),
    events: [...events, { type: "turnStarted", creatureId: nextId, round }],
  };
  return erupting.reduce((step, zone) => erupt(statBlocks, step, zone), started);
}
