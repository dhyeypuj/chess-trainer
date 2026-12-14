import { Chess, castlingSide } from 'chessops/chess';
import { attacks } from 'chessops/attacks';
import { parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Role, Square as ChessopsSquare } from 'chessops/types';
import { makeSquare, parseSquare, squareRank } from 'chessops/util';

export interface MoveExplanation {
  summary: string;
  motifs: string[];
  tier1Nudge: string;
  tier2FromSquare: string;
  tier3Summary: string;
}

const PIECE_VALUES: Record<Role, number> = {
  pawn: 100,
  knight: 320,
  bishop: 330,
  rook: 500,
  queen: 900,
  king: 0,
};

const ROLE_NAMES: Record<Role, string> = {
  pawn: 'pawn',
  knight: 'knight',
  bishop: 'bishop',
  rook: 'rook',
  queen: 'queen',
  king: 'king',
};

function parseUciSquares(uci: string): {
  from: ChessopsSquare;
  to: ChessopsSquare;
  promotion?: Role;
} | null {
  if (uci.length < 4) return null;
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  if (from === undefined || to === undefined) return null;

  const promoChar = uci[4]?.toLowerCase();
  const promoMap: Record<string, Role> = {
    q: 'queen',
    r: 'rook',
    b: 'bishop',
    n: 'knight',
  };
  const promotion = promoChar ? promoMap[promoChar] : undefined;
  return { from, to, promotion };
}

/**
 * Generates a deterministic tactical & positional explanation and 3-tier progressive
 * hint payloads from a FEN and a candidate UCI move.
 */
export function explainMove(
  fenBefore: string,
  uciMove: string,
  pvUci: readonly string[] = [],
  cpDelta?: number,
): MoveExplanation {
  const fallbackFrom = uciMove.slice(0, 2);
  const fallbackTo = uciMove.slice(2, 4);
  const fallback: MoveExplanation = {
    summary: `Play ${uciMove} to improve your position.`,
    motifs: [],
    tier1Nudge: 'Look for a forcing move or a way to improve your least active piece.',
    tier2FromSquare: fallbackFrom,
    tier3Summary: `Best move: ${uciMove}${pvUci.length > 1 ? ` (line: ${pvUci.slice(0, 4).join(' ')})` : ''}`,
  };

  const parsed = parseFen(fenBefore);
  if (parsed.isErr) return fallback;
  const posResult = Chess.fromSetup(parsed.value);
  if (posResult.isErr) return fallback;
  const pos = posResult.value;

  const move = parseUciSquares(uciMove);
  if (!move || !pos.isLegal(move)) return fallback;

  const san = makeSan(pos, move);
  const movingPiece = pos.board.get(move.from);
  const capturedPiece = pos.board.get(move.to);
  const isCastle = castlingSide(pos, move) !== undefined;
  const turn = pos.turn;
  const opponent = turn === 'white' ? 'black' : 'white';

  const after = pos.clone();
  after.play(move);

  const motifs: string[] = [];
  const reasons: string[] = [];

  if (after.isCheckmate()) {
    motifs.push('checkmate');
    reasons.push(`${san} delivers immediate checkmate`);
  } else if (after.isCheck()) {
    motifs.push('check');
    reasons.push(`${san} gives check to the ${opponent} king`);
  }

  if (isCastle) {
    motifs.push('king_safety');
    reasons.push(`${san} tucks the king to safety and connects rooks`);
  }

  if (move.promotion) {
    motifs.push('promotion');
    reasons.push(`${san} promotes a pawn to a ${ROLE_NAMES[move.promotion]}`);
  } else if (
    movingPiece?.role === 'pawn' &&
    ((turn === 'white' && squareRank(move.to) >= 5) ||
      (turn === 'black' && squareRank(move.to) <= 2))
  ) {
    motifs.push('passed_pawn_push');
    reasons.push(`${san} advances a dangerous pawn toward promotion`);
  }

  if (capturedPiece) {
    motifs.push('capture');
    reasons.push(
      `captures the ${ROLE_NAMES[capturedPiece.role]} on ${makeSquare(move.to)}`,
    );
  }

  // Fork / multi-target attack detection from the destination square
  const landedPiece = after.board.get(move.to);
  if (landedPiece && landedPiece.role !== 'king') {
    const attackedSquares = attacks(landedPiece, move.to, after.board.occupied);
    const highValueTargets: string[] = [];
    for (const sq of attackedSquares) {
      const target = after.board.get(sq);
      if (target && target.color === opponent) {
        if (
          target.role === 'king' ||
          PIECE_VALUES[target.role] >= PIECE_VALUES[landedPiece.role]
        ) {
          highValueTargets.push(`${ROLE_NAMES[target.role]} on ${makeSquare(sq)}`);
        }
      }
    }
    if (highValueTargets.length >= 2) {
      motifs.push('fork');
      reasons.push(
        `creates a double attack (fork) targeting ${highValueTargets.slice(0, 2).join(' and ')}`,
      );
    }
  }

  if (cpDelta !== undefined && cpDelta <= -150) {
    motifs.push('blunder_refutation');
  }

  const pieceLabel = movingPiece ? ROLE_NAMES[movingPiece.role] : 'piece';
  let tier1Nudge = `Consider activating your ${pieceLabel} on ${fallbackFrom}.`;
  if (motifs.includes('checkmate') || motifs.includes('check')) {
    tier1Nudge = `Look for a forcing check against the ${opponent} king.`;
  } else if (motifs.includes('fork')) {
    tier1Nudge = `Look for a double attack / fork with your ${pieceLabel}.`;
  } else if (motifs.includes('promotion')) {
    tier1Nudge = 'Push your pawn to promote!';
  } else if (motifs.includes('capture')) {
    tier1Nudge = `Look for a winning capture on ${fallbackTo}.`;
  } else if (motifs.includes('king_safety')) {
    tier1Nudge = 'Prioritize king safety and rook activation.';
  }

  const summary =
    reasons.length > 0
      ? `${san}: ${reasons.join('; ')}.`
      : `${san} improves piece activity and central control.`;

  const pvDisplay = pvUci.length > 1 ? ` · Line: ${pvUci.slice(0, 4).join(' ')}` : '';
  return {
    summary,
    motifs,
    tier1Nudge,
    tier2FromSquare: fallbackFrom,
    tier3Summary: `${summary}${pvDisplay}`,
  };
}
