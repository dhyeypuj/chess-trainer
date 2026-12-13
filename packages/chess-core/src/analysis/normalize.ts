import type { UciScore, UciScoreBound, UciWdl } from '../uci/types.js';
import type { NormalizedEval, SideToMove } from './types.js';

function normalizeSignedZero(value: number): number {
  return value === 0 ? 0 : value;
}

function flipBound(bound: UciScoreBound | undefined): UciScoreBound | undefined {
  if (bound === 'lowerbound') {
    return 'upperbound';
  }
  if (bound === 'upperbound') {
    return 'lowerbound';
  }
  return undefined;
}

export function normalizeEvalToWhite(
  score: UciScore,
  sideToMove: SideToMove,
  wdl?: UciWdl
): NormalizedEval {
  const flipped = sideToMove === 'b';
  const rawValue = flipped ? -score.value : score.value;
  const normalizedValue = normalizeSignedZero(rawValue);
  const normalizedBound = flipped ? flipBound(score.bound) : score.bound;

  const normalizedWdl: UciWdl | undefined = wdl
    ? flipped
      ? { win: wdl.loss, draw: wdl.draw, loss: wdl.win }
      : { win: wdl.win, draw: wdl.draw, loss: wdl.loss }
    : undefined;

  return {
    ...(score.type === 'cp'
      ? { whiteCp: normalizedValue }
      : { whiteMate: normalizedValue }),
    ...(normalizedBound ? { bound: normalizedBound } : {}),
    ...(normalizedWdl ? { wdl: normalizedWdl } : {}),
  };
}

export function formatWhiteScore(
  score: UciScore,
  sideToMove: SideToMove
): string {
  if (score.type === 'mate') {
    if (score.value === 0) {
      return sideToMove === 'b' ? 'M0' : '-M0';
    }
    const whiteMate = normalizeSignedZero(
      sideToMove === 'w' ? score.value : -score.value
    );
    return whiteMate > 0 ? `M${whiteMate}` : `-M${Math.abs(whiteMate)}`;
  }

  const whiteCp = normalizeSignedZero(
    sideToMove === 'w' ? score.value : -score.value
  );
  if (!Number.isFinite(whiteCp)) {
    return whiteCp > 0 ? '+M0' : '-M0';
  }
  const pawnsFormatted = (Math.abs(whiteCp) / 100).toFixed(2);
  if (pawnsFormatted === '0.00') {
    return '0.00';
  }
  return whiteCp > 0 ? `+${pawnsFormatted}` : `-${pawnsFormatted}`;
}
