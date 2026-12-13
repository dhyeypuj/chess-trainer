import type { Square, UciScoreBound, UciWdl } from '@chess-trainer/chess-core';

export type EngineStatus =
  | 'idle'
  | 'initializing'
  | 'ready'
  | 'searching'
  | 'error';

export interface EngineAnalysisRequest {
  searchId: number;
  fen: string;
  depth?: number;
  movetime?: number;
  multiPv?: number;
}

export interface NormalizedPvLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  whiteCp?: number;
  whiteMate?: number;
  bound?: UciScoreBound;
  whiteWinPct: number;
  displayScore: string;
  wdl?: UciWdl;
  nodes?: number;
  nps?: number;
  time?: number;
  pv: string[];
  bestArrow?: { orig: Square; dest: Square };
}

export interface EngineEvalEvent {
  searchId: number;
  fen: string;
  lines: NormalizedPvLine[];
  bestMove?: string | null;
  ponder?: string;
}

export interface EngineCompleteEvent {
  searchId: number;
  bestMove: string | null;
  ponder?: string;
}

export type EngineUnsubscribe = () => void;
export type EngineUpdateCallback = (event: EngineEvalEvent) => void;
export type EngineCompleteCallback = (event: EngineCompleteEvent) => void;
export type EngineStatusCallback = (
  status: EngineStatus,
  error?: string
) => void;

export interface IUciTransport {
  send(command: string): void;
  onLine(cb: (line: string) => void): EngineUnsubscribe;
  onError?(cb: (message: string) => void): EngineUnsubscribe;
  dispose(): void;
}

export type UciTransport = IUciTransport;

export interface SearchQueueManagerOptions {
  defaultDepth?: number;
  initTimeoutMs?: number;
  stopTimeoutMs?: number;
}

export interface WorkerLike {
  postMessage(message: string): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: { message?: string; error?: unknown }) => void) | null;
  onmessageerror?: ((event: unknown) => void) | null;
}

export interface WasmUciAdapterOptions extends SearchQueueManagerOptions {
  workerUrl?: string;
  createWorker?: () => WorkerLike;
}
