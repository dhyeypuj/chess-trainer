export type UciScoreBound = 'lowerbound' | 'upperbound';

export interface UciScore {
  type: 'cp' | 'mate';
  value: number;
  bound?: UciScoreBound;
}

export interface UciWdl {
  win: number;
  draw: number;
  loss: number;
}

export interface GoOptions {
  depth?: number;
  movetime?: number;
  nodes?: number;
  infinite?: boolean;
  searchmoves?: readonly string[];
}

export interface UciInfoMessage {
  type: 'info';
  depth?: number;
  seldepth?: number;
  multipv: number;
  score?: UciScore;
  wdl?: UciWdl;
  nodes?: number;
  nps?: number;
  time?: number;
  hashfull?: number;
  tbhits?: number;
  pv: string[];
  raw: string;
}

export type UciParsedMessage =
  | { type: 'uciok' }
  | { type: 'readyok' }
  | { type: 'id'; key: 'name' | 'author'; value: string }
  | { type: 'option'; name: string; optionType?: string; raw: string }
  | { type: 'bestmove'; move: string | null; ponder?: string }
  | UciInfoMessage;
