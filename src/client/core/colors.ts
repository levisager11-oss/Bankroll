// Player paint colors (3D pieces, HUD chips) and the matching readable text color.
import type { ColorId } from '../../engine/types';

export const PLAYER_COLORS: Record<ColorId, string> = {
  red: '#d9443c',
  blue: '#2f6fd8',
  green: '#3c9a48',
  yellow: '#efc12f',
  purple: '#8a4fc8',
  orange: '#f07f2a',
  teal: '#1ba596',
  pink: '#e467a6',
};

export const ON_COLOR: Record<ColorId, string> = {
  red: '#fff',
  blue: '#fff',
  green: '#fff',
  yellow: '#2b1d14',
  purple: '#fff',
  orange: '#2b1d14',
  teal: '#fff',
  pink: '#2b1d14',
};
