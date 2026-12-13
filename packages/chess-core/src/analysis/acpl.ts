import type { AcplPlyInput, AcplResult, SideToMove, WhiteEvalInput } from './types.js';
import { MATE_CP_CAP } from './winPct.js';

function clampCp(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  if (!Number.isFinite(value)) {
    return value > 0 ? MATE_CP_CAP : -MATE_CP_CAP;
  }
  return Math.min(MATE_CP_CAP, Math.max(-MATE_CP_CAP, value));
}

function evalToFiniteWhiteCp(
  evalInput: WhiteEvalInput,
  plySideToMove: SideToMove,
  isBeforeMove: boolean
): number {
  if (typeof evalInput === 'number') {
    return clampCp(evalInput);
  }
  if (evalInput.type === 'cp') {
    return clampCp(evalInput.value);
  }
  if (Number.isNaN(evalInput.value)) {
    return 0;
  }
  if (evalInput.value > 0) {
    return MATE_CP_CAP;
  }
  if (evalInput.value < 0) {
    return -MATE_CP_CAP;
  }
  if (evalInput.matedSide !== undefined) {
    return evalInput.matedSide === 'w' ? -MATE_CP_CAP : MATE_CP_CAP;
  }
  if (isBeforeMove) {
    return plySideToMove === 'w' ? -MATE_CP_CAP : MATE_CP_CAP;
  }
  return plySideToMove === 'w' ? MATE_CP_CAP : -MATE_CP_CAP;
}

export function calculateAcpl(plies: readonly AcplPlyInput[]): AcplResult {
  if (plies.length === 0) {
    return { perPlyLoss: [], whiteAcpl: 0, blackAcpl: 0 };
  }

  const perPlyLoss: number[] = [];
  let whiteSum = 0;
  let whiteCount = 0;
  let blackSum = 0;
  let blackCount = 0;

  for (const ply of plies) {
    const before = evalToFiniteWhiteCp(
      ply.evalBeforeWhiteCpOrMate,
      ply.sideToMove,
      true
    );
    const after = evalToFiniteWhiteCp(
      ply.evalAfterWhiteCpOrMate,
      ply.sideToMove,
      false
    );
    const rawLoss = ply.sideToMove === 'w' ? before - after : after - before;
    const loss = Number.isFinite(rawLoss) ? Math.max(0, rawLoss) : 0;

    perPlyLoss.push(loss);
    if (ply.sideToMove === 'w') {
      whiteSum += loss;
      whiteCount += 1;
    } else {
      blackSum += loss;
      blackCount += 1;
    }
  }

  return {
    perPlyLoss,
    whiteAcpl: whiteCount > 0 ? whiteSum / whiteCount : 0,
    blackAcpl: blackCount > 0 ? blackSum / blackCount : 0,
  };
}
