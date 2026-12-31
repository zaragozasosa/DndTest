import {
  actionFor, activeCreature, canSpendActionPoint, getCreature, getStatBlock, getWinner, hasCondition, isAlive, isArea, isAttack, isReady, otherWeapons, provokesWhenUsed, speedOf,
} from "../creatures";
import { samePos } from "../grid";
import { learnFrom } from "../knowledge";
import type { Action, ActionBudget, ActionResult, Creature, Decide, GameState, Power, StatBlocks } from "../types";
import { performAttack, performBlast, provoke } from "./attacks";
import { applyEffects, createZone, enterZones } from "./effects";
import {
  actionForMove, legalBlasts, legalMoves, legalNewMoves, legalShifts, legalTargets, movementInProgress, slideSquares, stepSquares,
  targetsFrom, teleportSquares,
} from "./legal";
import { followPath } from "./movement";
import { changePool, spendActionPoint, updateCreature, wield, type Step } from "./step";
import { nextTurn } from "./turns";

/**
 * The only way to change a battle. Checks the action is legal and returns a new
 * state plus what happened. Never modifies the state it is given. `decide` answers for
 * whoever could use Second Chance or Heroic Effort. Without it, nobody does.
 */
export function applyAction(statBlocks: StatBlocks, before: GameState, action: Action, decide?: Decide): ActionResult {
  const state = action.type === "slide" || before.slides.length === 0 ? before : { ...before, slides: [] };
  if (getWinner(state)) return { ok: false, reason: "The battle is over" };
  const creature = activeCreature(state);
  if (action.creatureId !== creature.id) {
    return { ok: false, reason: `It is ${creature.name}'s turn` };
  }

  switch (action.type) {
    case "move": {
      const left = action.newMove ? 0 : movementInProgress(statBlocks, state);
      const spent = actionForMove(creature);
      if (!left && !spent) return { ok: false, reason: `${creature.name} has no actions left to move` };
      const options = action.newMove ? legalNewMoves(statBlocks, state) : legalMoves(statBlocks, state);
      const route = options.find((s) => samePos(s.pos, action.to));
      if (!route) return { ok: false, reason: `${creature.name} can't move there` };

      const paid = left > 0 ? state : spend(state, creature, spent!);
      const movementLeft = (left || speedOf(statBlocks, creature)) - route.cost;
      const used = left > 0 ? speedOf(statBlocks, creature) - left : 0;
      const step = followPath(statBlocks, paid, creature.id, route.path, spent ?? "move", "walk", left > 0, used, decide);
      const stopped = step.events.some((event) => event.type === "stopped" && event.creatureId === creature.id);
      // Being slowed on the way leaves less, or nothing.
      const slowed = speedOf(statBlocks, getCreature(step.state, creature.id)) - used - route.cost;
      const rest = stopped ? 0 : Math.max(0, Math.min(movementLeft, slowed));
      return finish(statBlocks, { ...step, state: updateCreature(step.state, creature.id, { movementLeft: rest }) });
    }

    case "shift": {
      const spent = actionForMove(creature);
      if (!spent) return { ok: false, reason: `${creature.name} has no actions left to move` };

      const route = legalShifts(state).find((s) => samePos(s.pos, action.to));
      if (!route) return { ok: false, reason: `${creature.name} can't shift there` };

      const paid = spend(state, creature, spent);
      return finish(statBlocks, followPath(statBlocks, paid, creature.id, route.path, spent, "shift", false, 0, decide));
    }

    case "slide": {
      const [targetId, ...slides] = state.slides;
      if (!targetId || action.targetId !== targetId) return { ok: false, reason: "There is nobody to slide" };
      const { to } = action;
      if (!to) return finish(statBlocks, { state: { ...state, slides }, events: [] });
      const target = getCreature(state, targetId);
      if (!slideSquares(state, target).some((s) => samePos(s.pos, to))) {
        return { ok: false, reason: `${target.name} can't slide there` };
      }
      const slid = updateCreature({ ...state, slides }, targetId, { pos: to });
      return finish(statBlocks, enterZones({ state: slid, events: [{ type: "slid", creatureId: targetId, to }] }, targetId, [target.pos, to]));
    }

    case "usePower": {
      const power = getStatBlock(statBlocks, creature.statBlockId).powers.find((p) => p.id === action.powerId);
      if (!power) return { ok: false, reason: `${creature.name} has no power "${action.powerId}"` };
      if (!isReady(state, creature, power)) return { ok: false, reason: `${creature.name} can't use ${power.name} now` };
      if (!legalTargets(statBlocks, state, power).some((c) => c.id === action.targetId)) {
        return { ok: false, reason: `${power.name} can't target that` };
      }
      const { to, targetId, alsoTargetId } = action;
      if (power.target.type === "teleport") {
        if (!to || !teleportSquares(state, power).some((s) => samePos(s.pos, to))) {
          return { ok: false, reason: `${creature.name} can't teleport there` };
        }
        const there = updateCreature(payFor(state, creature, power), creature.id, { pos: to });
        return finish(statBlocks, enterZones({ state: there, events: [{ type: "teleported", creatureId: creature.id, to }] }, creature.id, [creature.pos, to]));
      }
      if (alsoTargetId !== undefined) {
        const legal = power.maxTargets === 2 && alsoTargetId !== targetId &&
          legalTargets(statBlocks, state, power).some((c) => c.id === alsoTargetId);
        if (!legal) return { ok: false, reason: `${power.name} can't target both` };
      }
      if (isAttack(power) && isArea(power)) {
        const blast = legalBlasts(statBlocks, state, power)
          .filter(({ center, targets }) => targets.some((c) => c.id === targetId) && (!to || samePos(center, to)))
          .sort((a, b) => b.targets.length - a.targets.length)[0];
        if (!blast) return { ok: false, reason: `${creature.name} can't aim ${power.name} there` };
        let step: Step = { state: payFor(state, creature, power), events: [] };
        if (provokesWhenUsed(power)) step = provoke(statBlocks, step, creature.id, decide);
        if (!isAlive(getCreature(step.state, creature.id))) return finish(statBlocks, step);
        step = performBlast(statBlocks, step, creature.id, power, blast.targets.map((c) => c.id), decide);
        if (!getWinner(step.state)) step = createZone(step, creature, power, blast.squares);
        return finish(statBlocks, applyAfterEffects(statBlocks, step, creature.id, power));
      }
      const squares = stepSquares(statBlocks, state, power, targetId);
      if (to && !squares.some((s) => samePos(s.pos, to))) {
        return { ok: false, reason: `${creature.name} can't step there` };
      }

      const paid = payFor(state, creature, power);
      let step: Step = { state: paid, events: [] };
      if (!isAttack(power)) {
        return finish(statBlocks, applyEffects(statBlocks, step, power.hit, { userId: creature.id, targetId: action.targetId, critical: false }));
      }
      if (power.moveFirst) {
        const safest = [...squares].sort((a, b) => a.provokes.length - b.provokes.length || a.cost - b.cost)[0];
        const { path } = squares.find((s) => to && samePos(s.pos, to)) ?? safest;
        step = followPath(statBlocks, paid, creature.id, path, "power", "walk", false, 0, decide);
        // The attack is lost if the move was cut short, by falling or by being stopped too far away.
        const mover = getCreature(step.state, creature.id);
        const inReach = targetsFrom(statBlocks, step.state, mover, mover.pos, power).some((c) => c.id === targetId);
        if (!isAlive(mover) || !inReach) return finish(statBlocks, step);
      }
      // Aiming a ranged attack next to an enemy provokes, before the shot is made.
      if (provokesWhenUsed(power)) step = provoke(statBlocks, step, creature.id, decide);
      step = alsoTargetId
        ? performBlast(statBlocks, step, creature.id, power, [targetId, alsoTargetId], decide)
        : performAttack(statBlocks, step, creature.id, power, targetId, "normal", { to, decide });
      return finish(statBlocks, applyAfterEffects(statBlocks, step, creature.id, power));
    }

    case "spendActionPoint":
      if (!canSpendActionPoint(state, creature)) return { ok: false, reason: `${creature.name} can't spend an action point now` };
      return {
        ok: true, state: spendActionPoint(state, creature), events: [{ type: "actionPointSpent", creatureId: creature.id }],
      };

    case "switchWeapon": {
      const { weapon } = action;
      if (!creature.actions.minor) return { ok: false, reason: `${creature.name} has no minor action left` };
      if (!otherWeapons(statBlocks, creature).includes(weapon)) return { ok: false, reason: `${creature.name} can't take out that weapon` };
      const switched = wield(spend(state, creature, "minor"), creature.id, weapon);
      return finish(statBlocks, { state: switched, events: [{ type: "weaponSwitched", creatureId: creature.id, weapon }] });
    }

    case "endTurn":
      return { ok: true, ...announceWinner(nextTurn({ state, events: [] })) };
  }
}

/** The part of a power that happens hit or miss. */
function applyAfterEffects(statBlocks: StatBlocks, step: Step, userId: string, power: Power): Step {
  if (!power.effect || !isAlive(getCreature(step.state, userId)) || getWinner(step.state)) return step;
  return applyEffects(statBlocks, step, power.effect, { userId, targetId: userId, critical: false });
}

/** Use up the power's action, and the power itself unless it is at-will. */
function payFor(state: GameState, creature: Creature, power: Power): GameState {
  const shared = power.usage === "daily" ? changePool(state, creature.team, "dailies", -1) : state;
  const paid = spend(shared, creature, actionFor(creature, power) ?? power.action);
  return power.usage ? updateCreature(paid, creature.id, { usedPowers: [...creature.usedPowers, power.id] }) : paid;
}

/** Use up an action, which ends any move in progress. A dazed creature only gets one, so the others go with it. */
function spend(state: GameState, creature: Creature, kind: keyof ActionBudget): GameState {
  const actions = hasCondition(creature, "dazed")
    ? { standard: false, move: false, minor: false }
    : { ...creature.actions, [kind]: false };
  return updateCreature(state, creature.id, { actions, movementLeft: 0 });
}

/** If the active creature was killed during its own action, its turn is over. */
function finish(statBlocks: StatBlocks, before: Step): ActionResult {
  const { id, surging, extraStandard, actions } = activeCreature(before.state);
  let step: Step = { ...before, state: learnFrom(statBlocks, before.state, before.events) };
  if (!actions.standard && extraStandard) {
    // The first standard action is done, so the one from the action point is next.
    const next = { actions: { ...actions, standard: true }, extraStandard: false, surging: true };
    step = { ...step, state: updateCreature(step.state, id, next) };
  } else if (!actions.standard && surging) {
    // Action Surge only covers the action that the point paid for.
    step = { ...step, state: updateCreature(step.state, id, { surging: false }) };
  }
  const turnLost = !isAlive(activeCreature(step.state)) && !getWinner(step.state);
  return { ok: true, ...announceWinner(turnLost ? nextTurn(step) : withoutStuckSlides(step)) };
}

/** Zones can end a battle too, without anyone attacking. */
function announceWinner(step: Step): Step {
  const winner = getWinner(step.state);
  if (!winner || step.events.some((event) => event.type === "battleEnded")) return step;
  return { ...step, events: [...step.events, { type: "battleEnded", winner }] };
}

/** Forget slides for creatures that are down or have nowhere to go. */
function withoutStuckSlides(step: Step): Step {
  const { state } = step;
  if (state.slides.length === 0) return step;
  const slides = state.slides.filter((id) => isAlive(getCreature(state, id)) && slideSquares(state, getCreature(state, id)).length > 0);
  return { ...step, state: { ...state, slides: getWinner(state) ? [] : slides } };
}
