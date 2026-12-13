import type { UciScoreBound, UciWdl } from '../uci/types.js';

export type SideToMove = 'w' | 'b';

export interface NormalizedEval {
  whiteCp?: number;
  whiteMate?: number;
  bound?: UciScoreBound;
  wdl?: UciWdl;
}

export type WhiteEvalInput =
  | { type: 'cp'; value: number }
  | { type: 'mate'; value: number; matedSide?: SideToMove }
  | number;

export interface AcplPlyInput {
  sideToMove: SideToMove;
  evalBeforeWhiteCpOrMate: WhiteEvalInput;
  evalAfterWhiteCpOrMate: WhiteEvalInput;
}

export interface AcplResult {
  perPlyLoss: number[];
  whiteAcpl: number;
  blackAcpl: number;
}
