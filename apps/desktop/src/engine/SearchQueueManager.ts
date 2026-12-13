import {
  buildUciCommand,
  formatWhiteScore,
  getPositionStatus,
  normalizeEvalToWhite,
  parseUciLine,
  scoreToWhiteWinPct,
  validateFen,
} from '@chess-trainer/chess-core';
import type { SideToMove, Square } from '@chess-trainer/chess-core';
import type { IEngineAdapter } from './IEngineAdapter';
import type {
  EngineAnalysisRequest,
  EngineCompleteCallback,
  EngineCompleteEvent,
  EngineEvalEvent,
  EngineStatus,
  EngineStatusCallback,
  EngineUnsubscribe,
  EngineUpdateCallback,
  IUciTransport,
  NormalizedPvLine,
  SearchQueueManagerOptions,
} from './types';

type InternalState =
  | 'idle'
  | 'initializing'
  | 'ready'
  | 'searching'
  | 'stopping'
  | 'recovering'
  | 'error'
  | 'disposed';

type HandshakePhase = 'none' | 'await_uciok' | 'await_readyok' | 'done';

interface ValidatedSearchRequest {
  searchId: number;
  fen: string;
  sideToMove: SideToMove;
  depth?: number;
  movetime?: number;
  multiPv: number;
}

interface ActiveSearchState {
  request: ValidatedSearchRequest;
  linesByMultiPv: Map<number, NormalizedPvLine>;
  fenced: boolean;
}

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

const DEFAULT_DEPTH = 16;
const DEFAULT_INIT_TIMEOUT_MS = 15_000;
const DEFAULT_STOP_TIMEOUT_MS = 3_000;
const UCI_MOVE_RE = /^([a-h][1-8])([a-h][1-8])[qrbn]?$/;

function createDeferred(): Deferred {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function extractBestArrow(
  pv: readonly string[]
): { orig: Square; dest: Square } | undefined {
  const firstMove = pv[0];
  if (!firstMove) {
    return undefined;
  }
  const match = UCI_MOVE_RE.exec(firstMove);
  if (!match) {
    return undefined;
  }
  return {
    orig: match[1] as Square,
    dest: match[2] as Square,
  };
}

function normalizeErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'string' && error.length > 0) {
    return error;
  }
  return fallback;
}

/**
 * Single-flight UCI search queue & `searchId` fencing state machine.
 *
 * Watchdog (`stopTimeoutMs`) recovery semantics:
 * 1. When `analyze(newReq)` supersedes an active search, the old search is
 *    fenced immediately, `pendingRequest` is set to `newReq` (coalescing any
 *    older queued request), `state` enters `'stopping'`, `stop` is sent, and
 *    `stopTimeoutMs` is armed.
 * 2. If the superseded `bestmove` does NOT arrive before `stopTimeoutMs` expires,
 *    the manager does NOT immediately dispatch `pendingRequest` (which would
 *    allow a delayed `bestmove` from the timed-out search to prematurely
 *    complete the newly started search).
 * 3. Instead, `state` transitions to `'recovering'`, `activeSearch` is cleared,
 *    an `isready` synchronization barrier is sent, and a recovery timer
 *    (`stopTimeoutMs`) is armed. Any late `info` or `bestmove` arriving during
 *    `'recovering'` is absorbed and discarded without emitting callbacks.
 * 4. When `readyok` arrives during `'recovering'`, the engine is resynchronized:
 *    if `pendingRequest` is still queued it is dispatched; otherwise `state`
 *    returns to `'ready'`.
 * 5. If `readyok` does not arrive before the recovery timer expires, `state`
 *    transitions to `'error'`, `pendingRequest` and `latestSearchId` are
 *    cleared, `onStatus('error', ...)` is emitted, and any subsequent late
 *    `info`/`bestmove` lines are ignored until `init()` re-establishes a clean
 *    handshake.
 *
 * Pre-flight validation semantics:
 * - Invalid `analyze()` requests (invalid FEN, `searchId`, `multiPv`, `depth`,
 *   or `movetime`) are rejected pre-flight before touching the UCI transport.
 * - Healthy engine state (`activeSearch`, `pendingRequest`, `latestSearchId`)
 *   is preserved uninterrupted, and `onStatus('error', ...)` is NOT emitted
 *   while the adapter remains healthy so `onStatus` and `getStatus()` stay
 *   strictly synchronized.
 */
export class SearchQueueManager implements IEngineAdapter {
  private readonly transport: IUciTransport;
  private readonly defaultDepth: number;
  private readonly initTimeoutMs: number;
  private readonly stopTimeoutMs: number;

  private state: InternalState = 'idle';
  private handshakePhase: HandshakePhase = 'none';
  private lastEmittedStatus: EngineStatus | null = null;
  private searchEpoch = 0;
  private statusEpoch = 0;
  private latestSearchId: number | null = null;
  private activeSearch: ActiveSearchState | null = null;
  private pendingRequest: ValidatedSearchRequest | null = null;
  private lastSentMultiPv: number | null = null;

  private initTimer: ReturnType<typeof setTimeout> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private initDeferred: Deferred | null = null;

  private readonly updateListeners = new Set<EngineUpdateCallback>();
  private readonly completeListeners = new Set<EngineCompleteCallback>();
  private readonly statusListeners = new Set<EngineStatusCallback>();
  private readonly unsubscribes: EngineUnsubscribe[] = [];

  constructor(transport: IUciTransport, options?: SearchQueueManagerOptions) {
    this.transport = transport;
    this.defaultDepth = this.validatePositiveOption(
      options?.defaultDepth ?? DEFAULT_DEPTH,
      'defaultDepth'
    );
    this.initTimeoutMs = this.validatePositiveOption(
      options?.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS,
      'initTimeoutMs'
    );
    this.stopTimeoutMs = this.validatePositiveOption(
      options?.stopTimeoutMs ?? DEFAULT_STOP_TIMEOUT_MS,
      'stopTimeoutMs'
    );

    this.unsubscribes.push(
      this.transport.onLine((line) => this.handleLine(line))
    );
    if (this.transport.onError) {
      this.unsubscribes.push(
        this.transport.onError((message) => this.handleTransportError(message))
      );
    }
  }

  getStatus(): EngineStatus {
    switch (this.state) {
      case 'idle':
        return 'idle';
      case 'initializing':
        return 'initializing';
      case 'ready':
        return 'ready';
      case 'searching':
      case 'stopping':
      case 'recovering':
        return 'searching';
      case 'error':
      case 'disposed':
        return 'error';
    }
  }

  init(): Promise<void> {
    if (this.state === 'disposed') {
      return Promise.reject(new Error('Engine adapter has been disposed'));
    }

    if (
      this.state === 'ready' ||
      this.state === 'searching' ||
      this.state === 'stopping' ||
      this.state === 'recovering'
    ) {
      return Promise.resolve();
    }

    if (this.state === 'initializing' && this.initDeferred !== null) {
      return this.initDeferred.promise;
    }

    this.clearInitTimer();
    this.clearStopTimer();
    this.pendingRequest = null;
    this.activeSearch = null;
    this.latestSearchId = null;
    this.lastSentMultiPv = null;
    this.searchEpoch += 1;

    const deferred = createDeferred();
    this.initDeferred = deferred;
    this.state = 'initializing';
    this.handshakePhase = 'await_uciok';
    this.emitStatus('initializing');

    if (this.state !== 'initializing') {
      return deferred.promise;
    }

    this.initTimer = setTimeout(() => {
      this.handleInitTimeout();
    }, this.initTimeoutMs);

    try {
      this.transport.send(buildUciCommand.uci());
    } catch (error) {
      this.failInit(
        normalizeErrorMessage(error, 'Failed to send UCI initialization command')
      );
    }

    return deferred.promise;
  }

  analyze(request: EngineAnalysisRequest): void {
    if (this.state === 'disposed') {
      return;
    }

    const validated = this.validateRequest(request);
    if (!validated.ok) {
      this.handleInvalidRequest(validated.error);
      return;
    }

    const req = validated.request;

    if (this.state === 'idle') {
      this.resetToError(
        'Engine adapter is not initialized; call init() before analyze()'
      );
      return;
    }

    if (this.state === 'error') {
      this.pendingRequest = null;
      this.latestSearchId = null;
      this.emitStatus(
        'error',
        'Engine adapter is in error state; call init() to recover'
      );
      return;
    }

    this.latestSearchId = req.searchId;

    switch (this.state) {
      case 'initializing':
        this.pendingRequest = req;
        break;
      case 'ready':
        this.pendingRequest = null;
        this.startSearch(req);
        break;
      case 'searching':
        if (this.activeSearch) {
          this.activeSearch.fenced = true;
        }
        this.pendingRequest = req;
        this.enterStoppingState();
        break;
      case 'stopping':
        if (this.activeSearch) {
          this.activeSearch.fenced = true;
        }
        this.pendingRequest = req;
        break;
      case 'recovering':
        this.pendingRequest = req;
        break;
    }
  }

  stop(): void {
    if (this.state === 'disposed') {
      return;
    }

    this.pendingRequest = null;
    this.latestSearchId = null;
    this.searchEpoch += 1;

    if (this.activeSearch) {
      this.activeSearch.fenced = true;
    }

    if (this.state === 'searching') {
      this.enterStoppingState();
    }
  }

  dispose(): void {
    if (this.state === 'disposed') {
      return;
    }

    this.state = 'disposed';
    this.handshakePhase = 'none';
    this.searchEpoch += 1;
    this.clearInitTimer();
    this.clearStopTimer();
    this.pendingRequest = null;
    this.activeSearch = null;
    this.latestSearchId = null;
    this.lastSentMultiPv = null;

    const deferred = this.initDeferred;
    this.initDeferred = null;

    this.updateListeners.clear();
    this.completeListeners.clear();
    this.statusListeners.clear();

    for (const unsub of this.unsubscribes) {
      unsub();
    }
    this.unsubscribes.length = 0;

    if (deferred) {
      deferred.reject(new Error('Engine adapter disposed during initialization'));
    }

    try {
      this.transport.dispose();
    } catch {
      // Ignore transport disposal errors after cleanup.
    }
  }

  onUpdate(cb: EngineUpdateCallback): EngineUnsubscribe {
    if (this.state === 'disposed') {
      return () => {};
    }
    this.updateListeners.add(cb);
    return () => {
      this.updateListeners.delete(cb);
    };
  }

  onComplete(cb: EngineCompleteCallback): EngineUnsubscribe {
    if (this.state === 'disposed') {
      return () => {};
    }
    this.completeListeners.add(cb);
    return () => {
      this.completeListeners.delete(cb);
    };
  }

  onStatus(cb: EngineStatusCallback): EngineUnsubscribe {
    if (this.state === 'disposed') {
      return () => {};
    }
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  private validatePositiveOption(value: number, label: string): number {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new RangeError(`${label} must be a positive integer (received ${value})`);
    }
    return value;
  }

  private validateRequest(
    request: EngineAnalysisRequest
  ):
    | { ok: true; request: ValidatedSearchRequest }
    | { ok: false; error: string } {
    if (!request || typeof request !== 'object') {
      return { ok: false, error: 'Analysis request must be an object' };
    }
    if (typeof request.searchId !== 'number' || !Number.isFinite(request.searchId)) {
      return { ok: false, error: 'Analysis request searchId must be a finite number' };
    }
    if (typeof request.fen !== 'string') {
      return { ok: false, error: 'FEN must be a string' };
    }

    const fenCheck = validateFen(request.fen);
    if (!fenCheck.valid) {
      return { ok: false, error: fenCheck.error };
    }

    const status = getPositionStatus(request.fen);
    if (!status) {
      return { ok: false, error: 'Unable to parse FEN position status' };
    }

    const multiPv = request.multiPv ?? 1;
    if (!Number.isSafeInteger(multiPv) || multiPv < 1) {
      return {
        ok: false,
        error: `multiPv must be a positive integer (received ${multiPv})`,
      };
    }

    if (
      request.depth !== undefined &&
      (!Number.isSafeInteger(request.depth) || request.depth < 1)
    ) {
      return {
        ok: false,
        error: `depth must be a positive integer (received ${request.depth})`,
      };
    }

    if (
      request.movetime !== undefined &&
      (!Number.isSafeInteger(request.movetime) || request.movetime < 1)
    ) {
      return {
        ok: false,
        error: `movetime must be a positive integer (received ${request.movetime})`,
      };
    }

    const depth =
      request.depth === undefined && request.movetime === undefined
        ? this.defaultDepth
        : request.depth;

    return {
      ok: true,
      request: {
        searchId: request.searchId,
        fen: request.fen.trim().replace(/\s+/g, ' '),
        sideToMove: status.turn,
        ...(depth !== undefined ? { depth } : {}),
        ...(request.movetime !== undefined ? { movetime: request.movetime } : {}),
        multiPv,
      },
    };
  }

  private handleInvalidRequest(error: string): void {
    // Reject invalid requests pre-flight without mutating activeSearch,
    // pendingRequest, latestSearchId, or sending stop() to the transport.
    // Only emit 'error' if already in 'error' state so onStatus and
    // getStatus() remain strictly synchronized.
    if (this.state === 'error') {
      this.emitStatus('error', error);
    }
  }

  private enterStoppingState(): void {
    this.state = 'stopping';
    this.searchEpoch += 1;
    this.clearStopTimer();
    this.stopTimer = setTimeout(() => {
      this.handleStopTimeout();
    }, this.stopTimeoutMs);

    try {
      this.transport.send(buildUciCommand.stop());
    } catch (error) {
      this.handleTransportError(
        normalizeErrorMessage(error, 'Failed to send UCI stop command')
      );
    }
  }

  private startSearch(req: ValidatedSearchRequest): void {
    if (this.state === 'disposed') {
      return;
    }

    this.searchEpoch += 1;
    this.activeSearch = {
      request: req,
      linesByMultiPv: new Map(),
      fenced: false,
    };
    this.state = 'searching';

    try {
      if (req.multiPv !== this.lastSentMultiPv) {
        this.transport.send(buildUciCommand.setoption('MultiPV', req.multiPv));
        this.lastSentMultiPv = req.multiPv;
      }
      this.transport.send(buildUciCommand.positionFen(req.fen));
      this.transport.send(
        buildUciCommand.go({
          ...(req.depth !== undefined ? { depth: req.depth } : {}),
          ...(req.movetime !== undefined ? { movetime: req.movetime } : {}),
        })
      );
    } catch (error) {
      this.resetToError(
        normalizeErrorMessage(error, 'Failed to dispatch UCI search commands')
      );
      return;
    }

    if (this.state === 'searching') {
      this.emitStatus('searching');
    }
  }

  private handleLine(line: string): void {
    if (this.state === 'disposed') {
      return;
    }

    const parsed = parseUciLine(line);
    if (!parsed) {
      return;
    }

    if (this.state === 'initializing') {
      if (parsed.type === 'uciok' && this.handshakePhase === 'await_uciok') {
        this.handshakePhase = 'await_readyok';
        try {
          this.transport.send(buildUciCommand.setoption('UCI_ShowWDL', true));
          this.transport.send(buildUciCommand.isready());
        } catch (error) {
          this.failInit(
            normalizeErrorMessage(error, 'Failed to complete UCI handshake')
          );
        }
        return;
      }

      if (parsed.type === 'readyok' && this.handshakePhase === 'await_readyok') {
        this.clearInitTimer();
        this.handshakePhase = 'done';
        this.state = 'ready';
        this.searchEpoch += 1;
        const deferred = this.initDeferred;
        this.initDeferred = null;
        const queued = this.pendingRequest;
        this.pendingRequest = null;

        this.emitStatus('ready');
        deferred?.resolve();

        if (
          queued !== null &&
          this.state === 'ready' &&
          this.latestSearchId === queued.searchId
        ) {
          this.startSearch(queued);
        }
        return;
      }

      return;
    }

    if (this.state === 'recovering') {
      if (parsed.type === 'readyok') {
        this.clearStopTimer();
        this.state = 'ready';
        this.searchEpoch += 1;
        if (this.pendingRequest !== null) {
          const next = this.pendingRequest;
          this.pendingRequest = null;
          this.startSearch(next);
        } else {
          this.emitStatus('ready');
        }
      }
      // Late info/bestmove lines from the timed-out search are absorbed here.
      return;
    }

    if (this.state !== 'searching' && this.state !== 'stopping') {
      return;
    }

    if (parsed.type === 'info') {
      this.handleInfoMessage(parsed);
      return;
    }

    if (parsed.type === 'bestmove') {
      this.handleBestMoveMessage(parsed.move, parsed.ponder);
    }
  }

  private handleInfoMessage(
    parsed: Extract<ReturnType<typeof parseUciLine>, { type: 'info' }>
  ): void {
    const active = this.activeSearch;
    if (
      !active ||
      active.fenced ||
      active.request.searchId !== this.latestSearchId ||
      this.state !== 'searching'
    ) {
      return;
    }

    if (!parsed.score || parsed.multipv > active.request.multiPv) {
      return;
    }

    if (
      parsed.score.bound !== undefined &&
      active.linesByMultiPv.has(parsed.multipv)
    ) {
      return;
    }

    const sideToMove = active.request.sideToMove;
    const normalized = normalizeEvalToWhite(
      parsed.score,
      sideToMove,
      parsed.wdl
    );
    const whiteWinPct = scoreToWhiteWinPct(parsed.score, sideToMove);
    const displayScore = formatWhiteScore(parsed.score, sideToMove);
    const bestArrow = extractBestArrow(parsed.pv);

    const pvLine: NormalizedPvLine = {
      multipv: parsed.multipv,
      depth: parsed.depth ?? 0,
      ...(parsed.seldepth !== undefined ? { seldepth: parsed.seldepth } : {}),
      ...(normalized.whiteCp !== undefined
        ? { whiteCp: normalized.whiteCp }
        : {}),
      ...(normalized.whiteMate !== undefined
        ? { whiteMate: normalized.whiteMate }
        : {}),
      ...(normalized.bound !== undefined ? { bound: normalized.bound } : {}),
      whiteWinPct,
      displayScore,
      ...(normalized.wdl !== undefined ? { wdl: normalized.wdl } : {}),
      ...(parsed.nodes !== undefined ? { nodes: parsed.nodes } : {}),
      ...(parsed.nps !== undefined ? { nps: parsed.nps } : {}),
      ...(parsed.time !== undefined ? { time: parsed.time } : {}),
      pv: [...parsed.pv],
      ...(bestArrow ? { bestArrow } : {}),
    };

    active.linesByMultiPv.set(parsed.multipv, pvLine);

    const lines = Array.from(active.linesByMultiPv.values()).sort(
      (a, b) => a.multipv - b.multipv
    );

    this.emitUpdate({
      searchId: active.request.searchId,
      fen: active.request.fen,
      lines,
    });
  }

  private handleBestMoveMessage(move: string | null, ponder?: string): void {
    this.clearStopTimer();

    const finished = this.activeSearch;
    this.activeSearch = null;
    if (!finished) {
      return;
    }

    this.state = 'ready';
    this.searchEpoch += 1;

    if (!finished.fenced && finished.request.searchId === this.latestSearchId) {
      this.emitComplete({
        searchId: finished.request.searchId,
        bestMove: move,
        ...(ponder !== undefined ? { ponder } : {}),
      });
    }

    if (this.state !== 'ready') {
      return;
    }

    if (this.pendingRequest !== null) {
      const next = this.pendingRequest;
      this.pendingRequest = null;
      this.startSearch(next);
    } else {
      this.emitStatus('ready');
    }
  }

  private handleInitTimeout(): void {
    this.initTimer = null;
    if (this.state !== 'initializing') {
      return;
    }
    this.failInit(`Engine initialization timed out after ${this.initTimeoutMs}ms`);
  }

  private failInit(message: string): void {
    const deferred = this.initDeferred;
    this.initDeferred = null;

    this.resetToError(message);
    deferred?.reject(new Error(message));
  }

  private handleStopTimeout(): void {
    this.stopTimer = null;
    if (this.state !== 'stopping') {
      return;
    }

    this.activeSearch = null;
    this.state = 'recovering';
    this.stopTimer = setTimeout(() => {
      this.handleRecoveryTimeout();
    }, this.stopTimeoutMs);

    try {
      this.transport.send(buildUciCommand.isready());
    } catch (error) {
      this.handleTransportError(
        normalizeErrorMessage(error, 'Failed to send UCI recovery barrier')
      );
    }
  }

  private handleRecoveryTimeout(): void {
    this.stopTimer = null;
    if (this.state !== 'recovering') {
      return;
    }

    this.resetToError(
      `Engine stop recovery timed out after ${this.stopTimeoutMs}ms`
    );
  }

  private handleTransportError(message: string): void {
    if (this.state === 'disposed') {
      return;
    }

    if (this.state === 'initializing') {
      this.failInit(message);
      return;
    }

    this.resetToError(message);
  }

  private resetToError(message: string): void {
    this.clearInitTimer();
    this.clearStopTimer();
    this.handshakePhase = 'none';
    this.pendingRequest = null;
    this.activeSearch = null;
    this.latestSearchId = null;
    this.searchEpoch += 1;
    this.state = 'error';
    this.emitStatus('error', message);
  }

  private clearInitTimer(): void {
    if (this.initTimer !== null) {
      clearTimeout(this.initTimer);
      this.initTimer = null;
    }
  }

  private clearStopTimer(): void {
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }

  private isDisposed(): boolean {
    return this.state === 'disposed';
  }

  private emitUpdate(event: EngineEvalEvent): void {
    const capturedEpoch = this.searchEpoch;
    if (
      this.isDisposed() ||
      this.state !== 'searching' ||
      this.activeSearch?.fenced ||
      this.latestSearchId !== event.searchId
    ) {
      return;
    }
    for (const listener of Array.from(this.updateListeners)) {
      if (
        this.isDisposed() ||
        this.state !== 'searching' ||
        this.searchEpoch !== capturedEpoch ||
        this.activeSearch?.fenced ||
        this.latestSearchId !== event.searchId
      ) {
        return;
      }
      listener(event);
    }
  }

  private emitComplete(event: EngineCompleteEvent): void {
    const capturedEpoch = this.searchEpoch;
    if (
      this.isDisposed() ||
      this.state !== 'ready' ||
      this.latestSearchId !== event.searchId
    ) {
      return;
    }
    for (const listener of Array.from(this.completeListeners)) {
      if (
        this.isDisposed() ||
        this.state !== 'ready' ||
        this.searchEpoch !== capturedEpoch ||
        this.latestSearchId !== event.searchId
      ) {
        return;
      }
      listener(event);
    }
  }

  private emitStatus(status: EngineStatus, error?: string): void {
    if (this.isDisposed()) {
      return;
    }
    if (status !== 'error' && this.lastEmittedStatus === status) {
      return;
    }
    this.lastEmittedStatus = status;
    this.statusEpoch += 1;
    const capturedStatusEpoch = this.statusEpoch;
    const capturedSearchEpoch = this.searchEpoch;

    for (const listener of Array.from(this.statusListeners)) {
      if (
        this.isDisposed() ||
        this.statusEpoch !== capturedStatusEpoch ||
        this.searchEpoch !== capturedSearchEpoch ||
        this.getStatus() !== status
      ) {
        return;
      }
      listener(status, error);
    }
  }
}
