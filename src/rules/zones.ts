// Areas that hurt whoever walks into them. effects.ts deals the damage.
import type { Creature, GameState, Pos, Zone } from "./types";

export const inZone = (zone: Zone, pos: Pos): boolean => zone.squares.some(({ x, y }) => x === pos.x && y === pos.y);

export const zoneAffects = (zone: Zone, creature: Creature): boolean => !zone.enemiesOnly || creature.team !== zone.team;

/** Zones that would hurt this creature for taking this step. Moving around inside one isn't entering it, and eruptions come later. */
export const zonesEntered = (state: GameState, creature: Creature, from: Pos, to: Pos): Zone[] =>
  state.zones.filter((zone) => !zone.erupts && zoneAffects(zone, creature) && inZone(zone, to) && !inZone(zone, from));
