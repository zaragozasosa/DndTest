import type { ActionBudget, Creature, GameEvent, GameState, Pool, Team } from "../types";

/** A new state, plus everything that happened on the way to it. */
export interface Step {
  state: GameState;
  events: GameEvent[];
}

export const freshActions = (): ActionBudget => ({ standard: true, move: true, minor: true });

/** Trade one of the party's action points for another standard action, which waits if the first is still unused. */
export const spendActionPoint = (state: GameState, { id, team, actions }: Creature): GameState =>
  updateCreature(
    changePool(state, team, "actionPoints", -1), id,
    actions.standard ? { extraStandard: true } : { actions: { ...actions, standard: true }, surging: true },
  );

/** Swap weapons, without paying for it. */
export const wield = (state: GameState, id: string, weapon: string): GameState => updateCreature(state, id, { wielding: weapon });

export const changePool = (state: GameState, team: Team, resource: keyof Pool, by: number): GameState => {
  const pool = state.pools[team];
  return { ...state, pools: { ...state.pools, [team]: { ...pool, [resource]: pool[resource] + by } } };
};

export function updateCreature(state: GameState, id: string, changes: Partial<Creature>): GameState {
  return { ...state, creatures: state.creatures.map((c) => (c.id === id ? { ...c, ...changes } : c)) };
}
