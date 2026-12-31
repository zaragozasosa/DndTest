import {
  activeCreature, basicAttack, getCreature, getStatBlock, hasCondition, isAlive, surgeValue,
} from "../creatures";
import { maxDice, rollDice } from "../dice";
import { distance, hasLineOfEffect, samePos, terrainAt } from "../grid";
import type {
  ActiveCondition, ConditionType, Creature, Dice, Effect, GameEvent, GameState, Pos, Power, StatBlocks, Zone,
} from "../types";
import { inZone, zoneAffects, zonesEntered } from "../zones";
import { shiftSquares } from "./legal";
import { updateCreature, type Step } from "./step";

/** What Beacon of Hope heals, and adds to later healing. */
export const BEACON_HEALING = 5;

/** Who is using a power on whom, and how well it went. */
interface PowerUse {
  userId: string;
  targetId: string;
  critical: boolean;
  /** Extra dice, added to the power's first damage effect. */
  sneakAttack?: Dice;
  /** A fixed amount, added the same way. */
  extraDamage?: number;
  /** Damage dice already rolled, for a blast that shares one roll between its targets. */
  rolledDamage?: number;
  /** Deal half damage, rounded down. */
  half?: true;
  /** Where the user chose to step with a "lure" power. */
  to?: Pos;
}

export function applyEffects(statBlocks: StatBlocks, step: Step, effects: Effect[], use: PowerUse): Step {
  const firstDamage = effects.find((effect) => effect.type === "damage");
  return effects.reduce((current, effect) => {
    const extras = effect === firstDamage ? {} : { sneakAttack: undefined, extraDamage: 0 };
    return applyEffect(statBlocks, current, effect, { ...use, ...extras });
  }, step);
}

function applyEffect(statBlocks: StatBlocks, step: Step, effect: Effect, use: PowerUse): Step {
  const { userId, targetId, critical, sneakAttack } = use;
  const { state } = step;
  const user = getCreature(state, userId);
  const target = getCreature(state, targetId);
  const weaken = (amount: number) => (hasCondition(user, "weakened") ? Math.floor(amount / 2) : amount);

  switch (effect.type) {
    case "damage": {
      // Critical hits deal maximum damage instead of rolling.
      const roll = (rng: number, dice: Dice) => (critical ? { result: maxDice(dice), rng } : rollDice(rng, dice));
      const base = use.rolledDamage !== undefined && !critical
        ? { result: use.rolledDamage, rng: state.rng }
        : effect.dice ? roll(state.rng, effect.dice) : { result: 0, rng: state.rng };
      const extra = sneakAttack ? roll(base.rng, sneakAttack) : { result: 0, rng: base.rng };
      const full = base.result + effect.bonus + extra.result + (use.extraDamage ?? 0);
      const amount = use.half ? Math.floor(full / 2) : full;
      return damage({ ...step, state: { ...state, rng: extra.rng } }, targetId, weaken(amount), extra.result);
    }

    case "damageAnother": {
      const other = cleaveTarget(state, user, user.pos, targetId);
      return other ? damage(step, other.id, weaken(effect.amount)) : step;
    }

    case "pushAndFollow": {
      const to = canBeMoved(statBlocks, target, 1) ? pushSquare(state, user.pos, target.pos) : undefined;
      if (!to) return step;
      const pushed = updateCreature(state, targetId, { pos: to });
      const moved: Step = {
        state: updateCreature(pushed, userId, { pos: target.pos }),
        events: [
          ...step.events,
          { type: "pushed", creatureId: targetId, to, squares: 1 },
          { type: "followed", creatureId: userId, to: target.pos },
        ],
      };
      return enterZones(enterZones(moved, targetId, [target.pos, to]), userId, [user.pos, target.pos]);
    }

    case "push": {
      let pushed = state;
      let to = target.pos;
      let squares = 0;
      const path = [target.pos];
      while (canBeMoved(statBlocks, target, effect.squares - squares)) {
        const next = pushSquare(pushed, user.pos, to);
        if (!next) break;
        to = next;
        path.push(next);
        squares++;
        pushed = updateCreature(pushed, targetId, { pos: to });
      }
      if (squares === 0) return step;
      const moved: Step = { state: pushed, events: [...step.events, { type: "pushed", creatureId: targetId, to, squares }] };
      return enterZones(moved, targetId, path);
    }

    case "slide":
      return canBeMoved(statBlocks, target, 1) ? { ...step, state: { ...state, slides: [...state.slides, targetId] } } : step;

    case "lure": {
      const to = canBeMoved(statBlocks, target, 1) ? (use.to ?? stepBackSquare(state, user, target.pos)) : undefined;
      if (!to) return step;
      const stepped = updateCreature(state, userId, { pos: to });
      const moved: Step = {
        state: updateCreature(stepped, targetId, { pos: user.pos }),
        events: [
          ...step.events,
          { type: "steppedAway", creatureId: userId, to },
          { type: "lured", creatureId: targetId, to: user.pos },
        ],
      };
      return enterZones(enterZones(moved, userId, [user.pos, to]), targetId, [target.pos, user.pos]);
    }

    case "condition": {
      if (!isAlive(target)) return step;
      const untilId = effect.condition === "weakened" ? targetId : userId;
      return addCondition(step, targetId, effect.condition, userId, "end", { untilId });
    }

    case "heal": {
      const { result, rng } = rollDice(state.rng, effect.dice);
      const healed = healWithSurge(statBlocks, { ...step, state: { ...state, rng } }, user, targetId, result);
      const { maxHp, features } = getStatBlock(statBlocks, user.statBlockId);
      const hurt = getCreature(healed.state, userId).hp < maxHp;
      return features?.battleHealer && hurt ? heal(statBlocks, healed, userId, features.battleHealer) : healed;
    }

    case "healAlly": {
      const share = (c: Creature) => c.hp / getStatBlock(statBlocks, c.statBlockId).maxHp;
      const worst = friendsNear(state, user, effect.range).sort((a, b) => share(a) - share(b))[0];
      return share(worst) < 1 ? healWithSurge(statBlocks, step, user, worst.id, 0) : step;
    }

    case "beacon": {
      for (const friend of friendsNear(state, user, effect.radius)) {
        step = heal(statBlocks, step, friend.id, BEACON_HEALING + extraHealing(statBlocks, user));
      }
      return addCondition(step, userId, "beacon", userId, "end", { untilId: null });
    }

    case "brand": {
      if (!isAlive(target)) return step;
      const gap = (c: Creature) => distance(c.pos, target.pos);
      const ally = friendsNear(state, user, effect.range)
        .filter((c) => c.id !== userId && basicAttack(statBlocks, c) !== undefined)
        .sort((a, b) => gap(a) - gap(b))[0];
      return ally ? addCondition(step, targetId, "branded", userId, "end", { allyId: ally.id }) : step;
    }

    case "expose": {
      if (!isAlive(target)) return step;
      const gap = (c: Creature) => distance(c.pos, target.pos);
      const ally = friendsNear(state, user, Infinity).filter((c) => c.id !== userId).sort((a, b) => gap(a) - gap(b))[0];
      return ally ? addCondition(step, targetId, "exposed", userId, "end", { untilId: null, allyId: ally.id }) : step;
    }

    case "tempHp": {
      const share = (c: Creature) => c.hp / getStatBlock(statBlocks, c.statBlockId).maxHp;
      const ally = friendsNear(state, user, Infinity)
        .filter((c) => c.id !== userId && c.tempHp < effect.amount)
        .sort((a, b) => share(a) - share(b))[0];
      if (!ally) return step;
      return {
        state: updateCreature(state, ally.id, { tempHp: effect.amount }),
        events: [...step.events, { type: "tempHpGained", creatureId: ally.id, amount: effect.amount }],
      };
    }

    case "riposte":
      return isAlive(target) ? addCondition(step, targetId, "riposte", userId, "start") : step;

    case "shieldAlly": {
      const ally = friendsNear(state, user, 1).filter((c) => c.id !== userId).sort((a, b) => a.hp - b.hp)[0];
      const shielded = addCondition(step, userId, "shielded", userId, "end");
      return ally ? addCondition(shielded, ally.id, "shielded", userId, "end") : shielded;
    }

    case "secondWind": {
      const { maxHp } = getStatBlock(statBlocks, target.statBlockId);
      return addCondition(heal(statBlocks, step, targetId, surgeValue(maxHp)), targetId, "guarded", userId, "start");
    }
  }
}

/** The user and every standing ally within range. */
const friendsNear = (state: GameState, user: Creature, range: number): Creature[] =>
  state.creatures.filter((c) => isAlive(c) && c.team === user.team).filter(
    (c) => c.id === user.id || (distance(user.pos, c.pos) <= range && hasLineOfEffect(state.map, user.pos, c.pos)),
  );

/** What the healer's features and Beacon of Hope add to its healing powers. */
const extraHealing = (statBlocks: StatBlocks, healer: Creature): number =>
  (getStatBlock(statBlocks, healer.statBlockId).features?.healersLore ?? 0) +
  (hasCondition(healer, "beacon") ? BEACON_HEALING : 0);

function healWithSurge(statBlocks: StatBlocks, step: Step, healer: Creature, targetId: string, extra: number): Step {
  const { maxHp } = getStatBlock(statBlocks, getCreature(step.state, targetId).statBlockId);
  return heal(statBlocks, step, targetId, surgeValue(maxHp) + extra + extraHealing(statBlocks, healer));
}

function heal(statBlocks: StatBlocks, step: Step, targetId: string, amount: number): Step {
  const target = getCreature(step.state, targetId);
  const { maxHp } = getStatBlock(statBlocks, target.statBlockId);
  const hp = Math.min(maxHp, target.hp + amount);
  return {
    state: updateCreature(step.state, targetId, { hp }),
    events: [...step.events, { type: "healed", creatureId: targetId, amount: hp - target.hp, hp }],
  };
}

/** Can a push or slide of this many squares still move it at all? */
const canBeMoved = (statBlocks: StatBlocks, target: Creature, squares: number): boolean =>
  isAlive(target) && squares > (getStatBlock(statBlocks, target.statBlockId).features?.standYourGround ?? 0);

function damage(step: Step, targetId: string, amount: number, sneakAttack = 0): Step {
  const target = getCreature(step.state, targetId);
  if (!isAlive(target)) return step;
  const absorbed = Math.min(target.tempHp, amount);
  const hp = Math.max(0, target.hp - (amount - absorbed));
  const events: GameEvent[] = [...step.events, { type: "damaged", creatureId: targetId, amount, hp, sneakAttack, absorbed }];
  if (hp === 0) events.push({ type: "defeated", creatureId: targetId });
  return { state: updateCreature(step.state, targetId, { hp, tempHp: target.tempHp - absorbed }), events };
}

/** Hurt a creature for every harmful zone it entered along these squares. The first is where it started. */
export function enterZones(step: Step, creatureId: string, path: Pos[]): Step {
  const creature = getCreature(step.state, creatureId);
  const entered = path.slice(1).flatMap((pos, i) => zonesEntered(step.state, creature, path[i], pos));
  return [...new Set(entered)].reduce((current, zone) => hurtInZone(current, zone, creatureId), step);
}

/** For whoever is ending its turn inside a zone like Fountain of Flame. */
export function endTurnInZones(step: Step, creatureId: string): Step {
  const creature = getCreature(step.state, creatureId);
  return step.state.zones
    .filter((zone) => zone.endTurn && zoneAffects(zone, creature) && inZone(zone, creature.pos))
    .reduce((current, zone) => hurtInZone(current, zone, creatureId), step);
}

function hurtInZone(step: Step, { id, name, damage: amount, slows }: Zone, creatureId: string): Step {
  const { zones } = step.state;
  if (!isAlive(getCreature(step.state, creatureId)) || zones.find((zone) => zone.id === id)?.hurt.includes(creatureId)) return step;
  const marked = zones.map((zone) => (zone.id === id ? { ...zone, hurt: [...zone.hurt, creatureId] } : zone));
  const hurt = damage(
    { state: { ...step.state, zones: marked }, events: [...step.events, { type: "zoneHurt", creatureId, name }] }, creatureId, amount,
  );
  return slows && isAlive(getCreature(hurt.state, creatureId)) ? addCondition(hurt, creatureId, "slowed", creatureId, "end") : hurt;
}

/** Leave a power's zone behind. */
export function createZone(step: Step, user: Creature, power: Power, squares: Pos[]): Step {
  if (!power.zone) return step;
  const { lasts, ...rules } = power.zone;
  const zone: Zone = {
    ...rules, id: `${power.id}-${user.id}-${step.state.round}`, name: power.name, team: user.team, squares, hurt: [],
    until: lasts === "battle" ? null : { creatureId: user.id, when: "end", skip: 1 },
  };
  return {
    state: { ...step.state, zones: [...step.state.zones, zone] },
    events: [...step.events, { type: "zoneCreated", creatureId: user.id, name: power.name }],
  };
}

/** The other enemy next to `pos` that "damageAnother" hits: whoever has the least HP left. */
export const cleaveTarget = (state: GameState, user: Creature, pos: Pos, targetId: string): Creature | undefined =>
  state.creatures
    .filter((c) => isAlive(c) && c.team !== user.team && c.id !== targetId)
    .filter((c) => distance(c.pos, pos) <= 1 && hasLineOfEffect(state.map, pos, c.pos))
    .sort((a, b) => a.hp - b.hp)[0];

/** Where to step with a "lure" power if nobody chose: as directly away from the target as possible. */
function stepBackSquare(state: GameState, user: Creature, target: Pos): Pos | undefined {
  const gap = ({ x, y }: Pos) => Math.hypot(x - target.x, y - target.y);
  return shiftSquares(state, user)
    .map((square) => square.pos)
    .sort((a, b) => gap(b) - gap(a))[0];
}

/** The free square a push would send the target to: as directly away as possible. */
function pushSquare(state: GameState, from: Pos, target: Pos): Pos | undefined {
  const away = { x: target.x - from.x, y: target.y - from.y };
  const options: { pos: Pos; straightness: number }[] = [];
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      const pos = { x: target.x + dx, y: target.y + dy };
      if (distance(from, pos) <= distance(from, target)) continue;
      if (terrainAt(state.map, pos) === "wall" || !hasLineOfEffect(state.map, target, pos)) continue;
      if (dx !== 0 && dy !== 0) {
        const corner = [{ x: pos.x, y: target.y }, { x: target.x, y: pos.y }];
        if (corner.some((c) => terrainAt(state.map, c) === "wall")) continue;
      }
      if (state.creatures.some((c) => isAlive(c) && samePos(c.pos, pos))) continue;
      const alignment = (dx * away.x + dy * away.y) / (Math.hypot(dx, dy) * Math.hypot(away.x, away.y));
      options.push({ pos, straightness: alignment });
    }
  }
  return options.sort((a, b) => b.straightness - a.straightness)[0]?.pos;
}

/**
 * Lasts until the start or end of the source's next turn, unless `untilId` names
 * someone else's turn, or null for the whole battle. Replaces an older condition
 * of the same type.
 */
export function addCondition(
  step: Step, targetId: string, type: ConditionType, sourceId: string, when: "start" | "end",
  { untilId = sourceId, allyId }: { untilId?: string | null; allyId?: string } = {},
): Step {
  const { state } = step;
  const { conditions } = getCreature(state, targetId);
  // "End of your next turn" has to survive the end of the current turn, if it is yours.
  const skip = when === "end" && activeCreature(state).id === untilId ? 1 : 0;
  const until = untilId === null ? null : { creatureId: untilId, when, skip };
  const condition: ActiveCondition = { type, sourceId, until, ...(allyId && { allyId }) };
  const isNew = !conditions.some((c) => c.type === type && c.sourceId === sourceId && c.allyId === allyId);
  return {
    state: updateCreature(state, targetId, { conditions: [...conditions.filter((c) => c.type !== type), condition] }),
    events: isNew
      ? [...step.events, { type: "conditionApplied", creatureId: targetId, condition: type, sourceId, ...(allyId && { allyId }) }]
      : step.events,
  };
}

export function removeCondition(step: Step, creatureId: string, type: ConditionType): Step {
  const conditions = getCreature(step.state, creatureId).conditions.filter((c) => c.type !== type);
  return { ...step, state: updateCreature(step.state, creatureId, { conditions }) };
}

/** Called at the start and end of every turn. Covers zones too. */
export function expireConditions(state: GameState, creatureId: string, when: "start" | "end"): GameState {
  const creatures = state.creatures.map((creature) => ({
    ...creature,
    conditions: creature.conditions.flatMap((condition): ActiveCondition[] => {
      const { until } = condition;
      if (!until || until.creatureId !== creatureId || until.when !== when) return [condition];
      return until.skip > 0 ? [{ ...condition, until: { ...until, skip: until.skip - 1 } }] : [];
    }),
  }));
  const zones = state.zones.flatMap((zone): Zone[] => {
    const { until } = zone;
    if (!until || until.creatureId !== creatureId || until.when !== when) return [zone];
    return until.skip > 0 ? [{ ...zone, until: { ...until, skip: until.skip - 1 } }] : [];
  });
  return { ...state, creatures, zones };
}
