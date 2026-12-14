import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';

/**
 * Safely inverts the active side-to-move in a FEN to query what the opponent
 * would threaten on a "free move" (null-move check).
 * Returns `null` if the FEN is invalid or if the side-to-move is currently in check
 * (since flipping turn while in check produces an illegal exposed-king FEN).
 */
export function flipFenTurnForThreat(fen: string): string | null {
  const parsed = parseFen(fen);
  if (parsed.isErr) {
    return null;
  }

  const setup = parsed.value;
  const posResult = Chess.fromSetup(setup);
  if (posResult.isErr) {
    return null;
  }

  const pos = posResult.value;
  if (pos.isCheck() || pos.isEnd()) {
    return null;
  }

  const flippedSetup = {
    ...setup,
    turn: setup.turn === 'white' ? ('black' as const) : ('white' as const),
    epSquare: undefined,
  };

  return makeFen(flippedSetup);
}
