export type Color = 'w' | 'b';

export type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export type FenValidationResult =
  | { valid: true }
  | { valid: false; error: string };

export interface PositionStatus {
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isInsufficientMaterial: boolean;
  isFiftyMoveDraw: boolean;
  isDraw: boolean;
  isGameOver: boolean;
  turn: Color;
}

export interface AppliedMove {
  fen: string;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  turn: Color;
}
