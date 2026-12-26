import { LEVELS, roomStyle, type Town } from '../../model';
import { STYLE_BUILDERS } from './styles';

/** Whether somebody can live or work in a room of any town, drawn or not. False for the streets, and for tanks and machinery that stand in the place of a room. */
export function habitable(town: Town, cell: number, level: number): boolean {
  const room = town.get(cell, level);
  return level > 0 && room > 0 && !STYLE_BUILDERS[roomStyle(room)]!.machines?.(town).has(cell * LEVELS + level);
}
