export interface EndgameDrillItem {
  id: string;
  category: 'checkmate' | 'pawn' | 'rook' | 'minor';
  title: string;
  fen: string;
  goal: 'win' | 'draw';
  lessonNote: string;
  keySquares: string[];
}

export type TablebaseWdl = 'win' | 'draw' | 'loss';

export const ENDGAME_CURRICULUM: readonly EndgameDrillItem[] = [
  {
    id: 'kp-opposition',
    category: 'pawn',
    title: 'King & Pawn: Direct Opposition',
    fen: '4k3/8/8/4P3/4K3/8/8/8 w - - 0 1',
    goal: 'win',
    lessonNote: 'Seize the key squares (d6/e6/f6) ahead of your pawn by taking opposition.',
    keySquares: ['d6', 'e6', 'f6'],
  },
  {
    id: 'lucena-bridge',
    category: 'rook',
    title: 'Lucena Position (Build the Bridge)',
    fen: '1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1',
    goal: 'win',
    lessonNote: 'Shield your king from vertical rook checks by placing your rook on the 4th rank.',
    keySquares: ['e4', 'c7'],
  },
  {
    id: 'philidor-defense',
    category: 'rook',
    title: 'Philidor Defense (Hold the Draw)',
    fen: '4k3/8/4P3/4K3/8/8/4r3/5R2 b - - 0 1',
    goal: 'draw',
    lessonNote: 'Keep your rook on the 3rd/6th rank until the pawn advances, then switch to back-rank checks.',
    keySquares: ['e6', 'a6'],
  },
  {
    id: 'bn-checkmate',
    category: 'checkmate',
    title: 'Bishop + Knight Checkmate (W-Maneuver)',
    fen: '6k1/8/5K2/8/8/8/5B2/6N1 w - - 0 1',
    goal: 'win',
    lessonNote: 'Drive the defending king to the corner matching your bishop’s color (h1 or a8).',
    keySquares: ['h1', 'a8'],
  },
];

export function evaluateTablebaseGuard(
  wdlBefore: TablebaseWdl,
  wdlAfterOpponentPerspective: TablebaseWdl,
): { flipped: boolean; message: string | null } {
  const moverAfter: TablebaseWdl =
    wdlAfterOpponentPerspective === 'win'
      ? 'loss'
      : wdlAfterOpponentPerspective === 'loss'
        ? 'win'
        : 'draw';

  if (wdlBefore === 'win' && moverAfter !== 'win') {
    return {
      flipped: true,
      message: 'Theory Guard: That move throws away a theoretical win into a draw/loss!',
    };
  }
  if (wdlBefore === 'draw' && moverAfter === 'loss') {
    return {
      flipped: true,
      message: 'Theory Guard: That move turns a theoretical draw into a loss!',
    };
  }
  return { flipped: false, message: null };
}
