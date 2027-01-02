// Helpers for tests that use the game's real creatures.
import { statBlocks } from "./testParty";
import { activeCreature, getCreature } from "../src/rules/creatures";
import { applyAction } from "../src/rules/combat/engine";
import { startBattle } from "../src/rules/combat/turns";
import { parseMap } from "../src/rules/grid";
import type { Action, ActionResult, Creature, GameEvent, GameState, Pos } from "../src/rules/types";

const BLOCKS: Record<string, string> = {
  fighter: "fighter", rogue: "rogue", cleric: "cleric", wizard: "wizard", g1: "goblin-raider", g2: "goblin-raider", s: "goblin-slinger", runt: "goblin-runt",
  bones: "crumbling-skeleton", guard: "skeleton-guard", guard2: "skeleton-guard", necromancer: "cult-necromancer", brute: "cult-brute", cultist: "cult-slinger", prophet: "cult-prophet", crystal: "cult-crystal",
};
const OPEN = Array.from({ length: 7 }, () => ".........");

/** A battle where turns go in the order the creatures are listed. */
export function battle(placement: Record<string, [number, number]>, rows = OPEN): GameState {
  const ids = Object.keys(placement);
  const { state } = startBattle(
    statBlocks,
    parseMap(rows),
    ids.map((id) => ({
      id, name: id, statBlockId: BLOCKS[id], team: ["fighter", "rogue", "cleric", "wizard"].includes(id) ? "heroes" : "monsters",
      pos: { x: placement[id][0], y: placement[id][1] },
    })),
    1,
  );
  const creatures = state.creatures.map((c) => ({ ...c, hasActed: c.id === ids[0] }));
  return { ...state, creatures, turnOrder: ids };
}

export type Applied = Extract<ActionResult, { ok: true }>;

export function act(state: GameState, action: Action): Applied {
  const result = applyAction(statBlocks, state, action);
  if (!result.ok) throw new Error(result.reason);
  return result;
}
export const use = (powerId: string, targetId: string, creatureId = "fighter", to?: Pos): Action =>
  ({ type: "usePower", creatureId, powerId, targetId, to });
export const go = (creatureId: string, x: number, y: number, type: "move" | "shift" = "move"): Action =>
  ({ type, creatureId, to: { x, y } });
export const end = (state: GameState): GameState =>
  act(state, { type: "endTurn", creatureId: activeCreature(state).id }).state;

export const attacks = (events: GameEvent[]) => events.filter((e) => e.type === "attackRolled");
export const firstHits = ({ events }: Applied): boolean => attacks(events)[0]?.outcome === "hit";
export const firstMisses = ({ events }: Applied): boolean => attacks(events)[0]?.outcome === "miss";

/** Try seeds until the result is what the test needs. */
export function until(state: GameState, action: Action, accept: (result: Applied) => boolean): Applied {
  for (let rng = 0; rng < 2000; rng++) {
    const result = act({ ...state, rng }, action);
    if (accept(result)) return result;
  }
  throw new Error("No seed gave the wanted result");
}

export const patch = (state: GameState, id: string, changes: Partial<Creature>): GameState => ({
  ...state, creatures: state.creatures.map((c) => (c.id === id ? { ...c, ...changes } : c)),
});
/** The rogue starts with the short sword in hand. */
export const withBow = (state: GameState): GameState => patch(state, "rogue", { wielding: "Hand crossbow" });
export const posOf = (state: GameState, id: string): Pos => getCreature(state, id).pos;
