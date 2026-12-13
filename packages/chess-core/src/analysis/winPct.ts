import type { UciScore } from '../uci/types.js';
import type { SideToMove } from './types.js';

export const WIN_PCT_K = 0.00368208;
export const MATE_CP_CAP = 1000;

export function cpToWinPct(cp: number): number {
  if (Number.isNaN(cp)) {
    return 50;
  }
  const raw = 50 + 50 * (2 / (1 + Math.exp(-WIN_PCT_K * cp)) - 1);
  if (!Number.isFinite(raw)) {
    return cp >= 0 ? 100 : 0;
  }
  return Math.min(100, Math.max(0, raw));
}

export function mateToWhiteWinPct(
  whiteMate: number,
  sideToMove: SideToMove
): number {
  if (whiteMate === 0 || Number.isNaN(whiteMate)) {
    return sideToMove === 'b' ? 100 : 0;
  }
  const n = Math.abs(whiteMate);
  const mag = 99 + 1 / (1 + (n - 1) * 0.05);
  return whiteMate > 0 ? mag : 100 - mag;
}

export function scoreToWhiteWinPct(
  score: UciScore,
  sideToMove: SideToMove
): number {
  if (score.type === 'cp') {
    const whiteCp = sideToMove === 'w' ? score.value : -score.value;
    return cpToWinPct(whiteCp === 0 ? 0 : whiteCp);
  }
  const whiteMate = sideToMove === 'w' ? score.value : -score.value;
  return mateToWhiteWinPct(whiteMate === 0 ? 0 : whiteMate, sideToMove);
}
