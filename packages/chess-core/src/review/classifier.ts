import { parseFen } from 'chessops/fen';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'miss';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface ClassifyMoveInput {
  winBefore: number;
  winAfter: number;
  playedUci: string;
  pv1Uci?: string;
  pv1WinPct?: number;
  pv2WinPct?: number;
  isBook?: boolean;
  isSacrifice?: boolean;
  prevOpponentBlunder?: boolean;
}

export function classifyMove(input: ClassifyMoveInput): MoveClassification {
  if (input.isBook) return 'book';

  const delta = Math.max(0, input.winBefore - input.winAfter);
  const isTopMove =
    input.pv1Uci !== undefined && input.playedUci === input.pv1Uci;

  // Brilliant: non-trivial piece sacrifice that is top/near-top and not already crushing
  if (input.isSacrifice && delta <= 2 && input.winBefore < 85 && input.winAfter >= 40) {
    return 'brilliant';
  }

  // Great / Only Move: played PV1 when PV2 drops >= 15%
  if (
    isTopMove &&
    input.pv1WinPct !== undefined &&
    input.pv2WinPct !== undefined &&
    input.pv1WinPct - input.pv2WinPct >= 15
  ) {
    return 'great';
  }

  // Miss: opponent blundered and player missed a >= 20% gain
  if (input.prevOpponentBlunder && !isTopMove && delta >= 20) {
    return 'miss';
  }

  if (isTopMove || delta <= 0.5) return 'best';
  if (delta <= 2) return 'excellent';
  if (delta <= 5) return 'good';
  if (delta <= 10) return 'inaccuracy';
  if (delta <= 20) return 'mistake';
  return 'blunder';
}

export function moveWinLossToAccuracy(winPctLoss: number): number {
  const loss = Math.max(0, winPctLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1668;
  return Math.max(0, Math.min(100, raw));
}

export function calculateGameAccuracy(winPctLosses: readonly number[]): number {
  if (winPctLosses.length === 0) return 100;
  const sum = winPctLosses.reduce(
    (acc, loss) => acc + moveWinLossToAccuracy(loss),
    0,
  );
  return Math.round((sum / winPctLosses.length) * 10) / 10;
}

export function detectGamePhase(fen: string, ply = 0): GamePhase {
  const parsed = parseFen(fen);
  if (parsed.isErr) {
    return ply <= 16 ? 'opening' : 'middlegame';
  }
  let nonKingPieces = 0;
  for (const sq of parsed.value.board.occupied) {
    const piece = parsed.value.board.get(sq);
    if (piece && piece.role !== 'king' && piece.role !== 'pawn') {
      nonKingPieces += 1;
    }
  }
  if (nonKingPieces <= 6) return 'endgame';
  if (ply <= 16 && nonKingPieces >= 12) return 'opening';
  return 'middlegame';
}

export function estimatePerformanceRating(
  accuracyPct: number,
  opponentElo = 1500,
): number {
  const clampedAcc = Math.max(0, Math.min(100, accuracyPct));
  const offset = (clampedAcc - 75) * 18;
  return Math.round(Math.max(400, Math.min(3000, opponentElo + offset)));
}

/**
 * Parses `[%clk H:MM:SS]` or `[%clk M:SS]` from a PGN comment into milliseconds.
 */
export function parseClockMs(comment: string): number | null {
  const match = comment.match(/\[%clk\s+(\d+):(\d{2})(?::(\d{2})(?:\.\d+)?)?\]/);
  if (!match) return null;
  if (match[3] !== undefined) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = Number(match[3]);
    return (h * 3600 + m * 60 + s) * 1000;
  }
  const m = Number(match[1]);
  const s = Number(match[2]);
  return (m * 60 + s) * 1000;
}

export function detectImpulseBlunder(
  classification: MoveClassification,
  timeSpentMs: number | null,
  clockMs: number | null,
): boolean {
  if (classification !== 'mistake' && classification !== 'blunder') return false;
  if (timeSpentMs === null || clockMs === null) return false;
  return timeSpentMs < 4000 && clockMs > 120_000;
}
