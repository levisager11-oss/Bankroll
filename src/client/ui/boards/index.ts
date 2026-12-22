// Pictures of the five tables, taken in the game itself (scripts/e2e/pictures.mjs makes them).
import type { BoardId } from '../../../engine/types';
import big from './big.webp';
import compact from './compact.webp';
import seaside from './seaside.webp';
import ski from './ski.webp';
import tech from './tech.webp';

export const BOARD_PIC: Record<BoardId, string> = { compact, seaside, ski, tech, big };
