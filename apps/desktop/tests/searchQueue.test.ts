import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyMove,
  INITIAL_FEN,
} from '@chess-trainer/chess-core';
import { SearchQueueManager } from '../src/engine';
import type {
  EngineCompleteEvent,
  EngineEvalEvent,
  EngineStatus,
  IUciTransport,
} from '../src/engine';

class MockUciTransport implements IUciTransport {
  readonly sentCommands: string[] = [];
  disposed = false;

  private readonly lineListeners = new Set<(line: string) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();

  send(command: string): void {
    this.sentCommands.push(command);
  }

  onLine(cb: (line: string) => void): () => void {
    this.lineListeners.add(cb);
    return () => {
      this.lineListeners.delete(cb);
    };
  }

  onError(cb: (message: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  dispose(): void {
    this.disposed = true;
    this.lineListeners.clear();
    this.errorListeners.clear();
  }

  emitLine(line: string): void {
    for (const cb of Array.from(this.lineListeners)) {
      cb(line);
    }
  }

  emitError(message: string): void {
    for (const cb of Array.from(this.errorListeners)) {
      cb(message);
    }
  }
}

function buildRapidPositions(count: number): string[] {
  const sequence: Array<{ from: string; to: string }> = [
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'g1', to: 'f3' },
    { from: 'b8', to: 'c6' },
    { from: 'f1', to: 'b5' },
    { from: 'a7', to: 'a6' },
    { from: 'b5', to: 'a4' },
    { from: 'g8', to: 'f6' },
    { from: 'e1', to: 'g1' },
    { from: 'f8', to: 'e7' },
    { from: 'f1', to: 'e1' },
    { from: 'b7', to: 'b5' },
    { from: 'a4', to: 'b3' },
    { from: 'd7', to: 'd6' },
    { from: 'c2', to: 'c3' },
    { from: 'e8', to: 'g8' },
    { from: 'h2', to: 'h3' },
    { from: 'c6', to: 'a5' },
    { from: 'b3', to: 'c2' },
    { from: 'c7', to: 'c5' },
    { from: 'd2', to: 'd4' },
    { from: 'd8', to: 'c7' },
    { from: 'b1', to: 'd2' },
    { from: 'c5', to: 'd4' },
    { from: 'c3', to: 'd4' },
    { from: 'c8', to: 'b7' },
    { from: 'd2', to: 'f1' },
    { from: 'a8', to: 'c8' },
    { from: 'f1', to: 'g3' },
    { from: 'c7', to: 'c2' },
  ];

  const fens: string[] = [INITIAL_FEN];
  let currentFen = INITIAL_FEN;
  for (const mv of sequence) {
    if (fens.length >= count) {
      break;
    }
    const applied = applyMove(currentFen, {
      from: mv.from as Parameters<typeof applyMove>[1]['from'],
      to: mv.to as Parameters<typeof applyMove>[1]['to'],
    });
    if (!applied) {
      throw new Error(`Unexpected illegal test move ${mv.from}${mv.to}`);
    }
    currentFen = applied.fen;
    fens.push(currentFen);
  }
  return fens;
}

async function completeHandshake(transport: MockUciTransport): Promise<void> {
  transport.emitLine('id name Stockfish 19 Lite WASM');
  transport.emitLine('option name MultiPV type spin default 1 min 1 max 256');
  transport.emitLine('option name UCI_ShowWDL type check default false');
  transport.emitLine('uciok');
  await Promise.resolve();
  transport.emitLine('readyok');
  await Promise.resolve();
}

describe('SearchQueueManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('performs UCI handshake (uci -> uciok -> UCI_ShowWDL -> isready -> readyok) and coalesces concurrent init()', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const statuses: Array<{ status: EngineStatus; error?: string }> = [];
    manager.onStatus((status, error) => statuses.push({ status, error }));

    const p1 = manager.init();
    const p2 = manager.init();

    expect(transport.sentCommands).toEqual(['uci']);
    expect(statuses).toEqual([{ status: 'initializing', error: undefined }]);

    transport.emitLine('uciok');
    expect(transport.sentCommands).toEqual([
      'uci',
      'setoption name UCI_ShowWDL value true',
      'isready',
    ]);

    transport.emitLine('readyok');
    await expect(Promise.all([p1, p2])).resolves.toEqual([undefined, undefined]);

    expect(statuses.map((s) => s.status)).toEqual(['initializing', 'ready']);
    // Subsequent init() when already ready is idempotent and sends no extra uci.
    await expect(manager.init()).resolves.toBeUndefined();
    expect(transport.sentCommands).toHaveLength(3);
  });

  it('dispatches analyze() queued during initializing immediately after readyok', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport, { defaultDepth: 14 });
    const initPromise = manager.init();

    manager.analyze({
      searchId: 1,
      fen: INITIAL_FEN,
      multiPv: 2,
    });

    // Nothing sent beyond uci yet.
    expect(transport.sentCommands).toEqual(['uci']);

    await completeHandshake(transport);
    await initPromise;

    expect(transport.sentCommands).toEqual([
      'uci',
      'setoption name UCI_ShowWDL value true',
      'isready',
      'setoption name MultiPV value 2',
      `position fen ${INITIAL_FEN}`,
      'go depth 14',
    ]);
  });

  it('rejects init() on timeout and recovers on subsequent init()', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport, { initTimeoutMs: 250 });
    const statuses: Array<{ status: EngineStatus; error?: string }> = [];
    manager.onStatus((status, error) => statuses.push({ status, error }));

    const p = manager.init();
    vi.advanceTimersByTime(250);

    await expect(p).rejects.toThrow(/timed out/i);
    expect(statuses.at(-1)?.status).toBe('error');

    const retry = manager.init();
    await completeHandshake(transport);
    await expect(retry).resolves.toBeUndefined();
    expect(manager.getStatus()).toBe('ready');
  });

  it('cancels pending init() cleanly on dispose() mid-init with zero callbacks', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const statuses: EngineStatus[] = [];
    const updates: EngineEvalEvent[] = [];
    const completes: EngineCompleteEvent[] = [];

    manager.onStatus((s) => statuses.push(s));
    manager.onUpdate((e) => updates.push(e));
    manager.onComplete((e) => completes.push(e));

    const initPromise = manager.init();
    expect(statuses).toEqual(['initializing']);

    manager.dispose();
    await expect(initPromise).rejects.toThrow(/disposed/i);
    expect(transport.disposed).toBe(true);

    // Further late lines or analyze calls emit zero callbacks.
    transport.emitLine('uciok');
    transport.emitLine('readyok');
    manager.analyze({ searchId: 99, fen: INITIAL_FEN, depth: 5 });

    expect(statuses).toEqual(['initializing']);
    expect(updates).toEqual([]);
    expect(completes).toEqual([]);
  });

  it('enforces single-flight ordering and coalesces queued requests while stopping', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const updates: EngineEvalEvent[] = [];
    const completes: EngineCompleteEvent[] = [];
    manager.onUpdate((e) => updates.push(e));
    manager.onComplete((e) => completes.push(e));

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;
    transport.sentCommands.length = 0;

    const fenAfterE4 = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;
    const fenAfterE5 = applyMove(fenAfterE4, { from: 'e7', to: 'e5' })!.fen;
    const fenAfterNf3 = applyMove(fenAfterE5, { from: 'g1', to: 'f3' })!.fen;

    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 12 });
    expect(transport.sentCommands).toEqual([
      'setoption name MultiPV value 1',
      `position fen ${INITIAL_FEN}`,
      'go depth 12',
    ]);

    // Supersede search 1 with search 2 and immediately with search 3 while stopping.
    manager.analyze({ searchId: 2, fen: fenAfterE4, depth: 12 });
    manager.analyze({ searchId: 3, fen: fenAfterNf3, depth: 15, multiPv: 2 });

    // Exactly ONE stop was sent; search 2 was coalesced away; search 3 has NOT been sent yet.
    expect(transport.sentCommands).toEqual([
      'setoption name MultiPV value 1',
      `position fen ${INITIAL_FEN}`,
      'go depth 12',
      'stop',
    ]);

    // Late info and bestmove from superseded search 1 MUST be discarded.
    transport.emitLine(
      'info depth 8 multipv 1 score cp 24 wdl 50 900 50 pv e2e4 e7e5'
    );
    transport.emitLine('bestmove e2e4 ponder e7e5');

    expect(updates).toEqual([]);
    expect(completes).toEqual([]);

    // Now search 3 should have been dispatched after superseded bestmove!
    expect(transport.sentCommands.slice(4)).toEqual([
      'setoption name MultiPV value 2',
      `position fen ${fenAfterNf3}`,
      'go depth 15',
    ]);

    transport.emitLine(
      'info depth 10 multipv 1 score cp 35 wdl 120 820 60 pv f1b5 a7a6'
    );
    transport.emitLine('bestmove f1b5 ponder a7a6');

    expect(updates).toHaveLength(1);
    expect(updates[0]?.searchId).toBe(3);
    expect(completes).toEqual([
      { searchId: 3, bestMove: 'f1b5', ponder: 'a7a6' },
    ]);
  });

  it('normalizes Black-to-move scores, WDL, MultiPV sorting, bounds, and bestArrow', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const updates: EngineEvalEvent[] = [];
    manager.onUpdate((e) => updates.push(e));

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    const blackToMoveFen = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;

    manager.analyze({
      searchId: 10,
      fen: blackToMoveFen,
      depth: 10,
      multiPv: 2,
    });

    // Out-of-range multipv 3 must be ignored.
    transport.emitLine(
      'info depth 6 multipv 3 score cp 999 pv a7a6'
    );
    expect(updates).toHaveLength(0);

    // Bound line accepted when no line exists yet for multipv 1.
    transport.emitLine(
      'info depth 6 multipv 1 score cp -30 lowerbound wdl 40 900 60 pv e7e5 g1f3'
    );
    expect(updates).toHaveLength(1);
    expect(updates[0]?.lines[0]?.bound).toBe('upperbound');
    expect(updates[0]?.lines[0]?.whiteCp).toBe(30);

    // Exact line overwrites bounded line; later bounded line must NOT overwrite exact line.
    transport.emitLine(
      'info depth 7 multipv 2 score cp -10 wdl 70 840 90 pv c7c5'
    );
    transport.emitLine(
      'info depth 7 multipv 1 score cp -45 wdl 35 895 70 pv e7e5 g1f3'
    );
    transport.emitLine(
      'info depth 8 multipv 1 score cp -200 upperbound wdl 10 100 890 pv e7e5'
    );

    const latest = updates.at(-1)!;
    expect(latest.lines).toHaveLength(2);
    expect(latest.lines.map((l) => l.multipv)).toEqual([1, 2]);
    // Black reports -45 cp -> White is +45 cp (+0.45), WDL win/loss swapped.
    expect(latest.lines[0]?.whiteCp).toBe(45);
    expect(latest.lines[0]?.displayScore).toBe('+0.45');
    expect(latest.lines[0]?.bound).toBeUndefined();
    expect(latest.lines[0]?.wdl).toEqual({ win: 70, draw: 895, loss: 35 });
    expect(latest.lines[0]?.bestArrow).toEqual({ orig: 'e7', dest: 'e5' });
    expect(latest.lines[0]?.whiteWinPct).toBeGreaterThan(50);
  });

  it('handles terminal checkmate (mate 0 / bestmove (none)) and stalemate (cp 0 / 0000) cleanly', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const updates: EngineEvalEvent[] = [];
    const completes: EngineCompleteEvent[] = [];
    manager.onUpdate((e) => updates.push(e));
    manager.onComplete((e) => completes.push(e));

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    // Fool's mate: White is checkmated.
    const whiteMatedFen =
      'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    manager.analyze({ searchId: 1, fen: whiteMatedFen, depth: 8 });
    transport.emitLine('info depth 0 score mate 0');
    transport.emitLine('bestmove (none)');

    expect(updates[0]?.lines[0]?.whiteMate).toBe(0);
    expect(updates[0]?.lines[0]?.displayScore).toBe('-M0');
    expect(updates[0]?.lines[0]?.whiteWinPct).toBe(0);
    expect(updates[0]?.lines[0]?.bestArrow).toBeUndefined();
    expect(completes[0]).toEqual({ searchId: 1, bestMove: null });

    // Stalemate: Black has no legal moves.
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    manager.analyze({ searchId: 2, fen: stalemateFen, depth: 8 });
    transport.emitLine('info depth 0 score cp 0');
    transport.emitLine('bestmove 0000');

    expect(updates[1]?.lines[0]?.whiteCp).toBe(0);
    expect(updates[1]?.lines[0]?.displayScore).toBe('0.00');
    expect(updates[1]?.lines[0]?.whiteWinPct).toBe(50);
    expect(completes[1]).toEqual({ searchId: 2, bestMove: null });
  });

  it('rejects invalid FEN and invalid options pre-flight without corrupting healthy state or desyncing getStatus()', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const statusObservations: Array<{ emitted: EngineStatus; polled: EngineStatus; error?: string }> = [];
    manager.onStatus((status, error) =>
      statusObservations.push({ emitted: status, polled: manager.getStatus(), error })
    );

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;
    transport.sentCommands.length = 0;

    manager.analyze({ searchId: 1, fen: 'invalid fen string' });
    manager.analyze({ searchId: 2, fen: INITIAL_FEN, depth: 0 });
    manager.analyze({ searchId: 3, fen: INITIAL_FEN, multiPv: -1 });
    manager.analyze({ searchId: 4, fen: INITIAL_FEN, movetime: 1.5 });
    manager.analyze({ searchId: Number.NaN, fen: INITIAL_FEN, depth: 5 });

    // (a) Zero position fen / go / stop commands sent to transport.
    expect(transport.sentCommands).toEqual([]);
    // (c) No transient 'error' emitted while healthy; getStatus() always matches emitted onStatus.
    expect(manager.getStatus()).toBe('ready');
    expect(statusObservations.map((s) => s.emitted)).toEqual(['initializing', 'ready']);
    for (const obs of statusObservations) {
      expect(obs.emitted).toBe(obs.polled);
    }

    // (b) Healthy active and queued valid searches execute and complete cleanly even when invalid requests arrive mid-flight.
    const updates: EngineEvalEvent[] = [];
    const completes: EngineCompleteEvent[] = [];
    manager.onUpdate((e) => updates.push(e));
    manager.onComplete((e) => completes.push(e));

    const fenE4 = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;
    manager.analyze({ searchId: 10, fen: INITIAL_FEN, depth: 8 });
    // Invalid request during 'searching' must NOT fence or stop active search 10.
    manager.analyze({ searchId: 11, fen: 'bad fen', depth: 8 });
    expect(transport.sentCommands).toEqual([
      'setoption name MultiPV value 1',
      `position fen ${INITIAL_FEN}`,
      'go depth 8',
    ]);
    expect(manager.getStatus()).toBe('searching');

    transport.emitLine('info depth 4 multipv 1 score cp 18 pv e2e4');
    expect(updates.map((u) => u.searchId)).toEqual([10]);

    // Queue valid search 12 ('stopping'), then send invalid search 13 ('stopping').
    manager.analyze({ searchId: 12, fen: fenE4, depth: 8 });
    manager.analyze({ searchId: 13, fen: 'still invalid', depth: 8 });
    expect(transport.sentCommands.filter((c) => c === 'stop')).toHaveLength(1);
    expect(manager.getStatus()).toBe('searching');

    // When superseded search 10 finishes, queued valid search 12 MUST dispatch and complete!
    transport.emitLine('bestmove e2e4');
    expect(transport.sentCommands.slice(-2)).toEqual([
      `position fen ${fenE4}`,
      'go depth 8',
    ]);

    transport.emitLine('info depth 8 multipv 1 score cp -15 pv e7e5');
    transport.emitLine('bestmove e7e5');

    expect(updates.at(-1)?.searchId).toBe(12);
    expect(completes).toEqual([{ searchId: 12, bestMove: 'e7e5' }]);
    expect(manager.getStatus()).toBe('ready');
    for (const obs of statusObservations) {
      expect(obs.emitted).toBe(obs.polled);
    }
  });

  it('explicit stop() clears pending requests and suppresses further events for active search', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const updates: EngineEvalEvent[] = [];
    const completes: EngineCompleteEvent[] = [];
    manager.onUpdate((e) => updates.push(e));
    manager.onComplete((e) => completes.push(e));

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 12 });
    manager.stop();

    transport.emitLine('info depth 10 multipv 1 score cp 20 pv e2e4');
    transport.emitLine('bestmove e2e4');

    expect(updates).toEqual([]);
    expect(completes).toEqual([]);
    expect(manager.getStatus()).toBe('ready');
  });

  it('guarantees zero stale searchId leakage across 30 rapid sequential position changes', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport, { stopTimeoutMs: 500 });

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    const fens = buildRapidPositions(30);
    expect(fens).toHaveLength(30);

    let latestIssuedSearchId = 0;
    const leakedUpdates: EngineEvalEvent[] = [];
    const receivedUpdates: EngineEvalEvent[] = [];
    const receivedCompletes: EngineCompleteEvent[] = [];

    manager.onUpdate((ev) => {
      receivedUpdates.push(ev);
      if (ev.searchId !== latestIssuedSearchId) {
        leakedUpdates.push(ev);
      }
    });
    manager.onComplete((ev) => {
      receivedCompletes.push(ev);
    });

    for (let i = 0; i < fens.length; i += 1) {
      const searchId = i + 1;
      latestIssuedSearchId = searchId;
      manager.analyze({
        searchId,
        fen: fens[i]!,
        depth: 10,
        multiPv: 2,
      });

      // Inject delayed/interleaved info & occasional bestmove while rapid moves arrive.
      transport.emitLine(
        `info depth 4 multipv 1 score cp ${i * 5} pv e2e4 e7e5`
      );
      if (i > 0 && i % 4 === 0) {
        // Simulates an earlier search finishing stop asynchronously mid-burst.
        transport.emitLine('bestmove e2e4');
      }
    }

    // Drain any in-flight stop -> bestmove for the superseded search before final search runs.
    if (transport.sentCommands.at(-1) === 'stop') {
      transport.emitLine('bestmove e2e4');
    }

    // Final search (searchId = 30) is now active in transport.
    expect(transport.sentCommands.at(-1)).toBe('go depth 10');
    expect(
      transport.sentCommands.at(-2)
    ).toBe(`position fen ${fens[fens.length - 1]}`);

    transport.emitLine(
      'info depth 10 multipv 1 score cp 42 wdl 100 820 80 pv d1d4'
    );
    transport.emitLine('bestmove d1d4 ponder c6d4');

    expect(leakedUpdates).toEqual([]);
    expect(receivedUpdates.some((u) => u.searchId === 30)).toBe(true);
    for (let idx = 1; idx < receivedUpdates.length; idx += 1) {
      expect(receivedUpdates[idx]!.searchId).toBeGreaterThanOrEqual(
        receivedUpdates[idx - 1]!.searchId
      );
    }
    expect(receivedCompletes).toEqual([
      { searchId: 30, bestMove: 'd1d4', ponder: 'c6d4' },
    ]);
  });

  it('recovers safely from stopTimeoutMs via isready barrier so late bestmove cannot prematurely complete next search', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport, { stopTimeoutMs: 100 });
    const completes: EngineCompleteEvent[] = [];
    const updates: EngineEvalEvent[] = [];
    manager.onComplete((e) => completes.push(e));
    manager.onUpdate((e) => updates.push(e));

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    const fen2 = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;

    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 12 });
    manager.analyze({ searchId: 2, fen: fen2, depth: 12 });

    // stopTimeoutMs expires without bestmove -> enters 'recovering' and sends isready barrier (NOT position/go for #2 yet).
    vi.advanceTimersByTime(100);
    expect(transport.sentCommands.at(-1)).toBe('isready');
    expect(
      transport.sentCommands.filter((c) => c.startsWith('position fen'))
    ).toHaveLength(1);

    // Delayed bestmove from timed-out search 1 arrives during recovering -> MUST be absorbed.
    transport.emitLine('info depth 9 multipv 1 score cp 15 pv e2e4');
    transport.emitLine('bestmove e2e4');
    expect(completes).toEqual([]);
    expect(updates).toEqual([]);

    // Barrier readyok arrives -> now search 2 dispatches cleanly!
    transport.emitLine('readyok');
    expect(transport.sentCommands.slice(-2)).toEqual([
      `position fen ${fen2}`,
      'go depth 12',
    ]);

    transport.emitLine('info depth 12 multipv 1 score cp -20 pv e7e5');
    transport.emitLine('bestmove e7e5');

    expect(updates).toHaveLength(1);
    expect(updates[0]?.searchId).toBe(2);
    expect(completes).toEqual([{ searchId: 2, bestMove: 'e7e5' }]);
  });

  it('transitions to error when recovery barrier times out and ignores subsequent late bestmove', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport, { stopTimeoutMs: 100 });
    const completes: EngineCompleteEvent[] = [];
    const statuses: Array<{ status: EngineStatus; error?: string }> = [];
    manager.onComplete((e) => completes.push(e));
    manager.onStatus((status, error) => statuses.push({ status, error }));

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    const fen2 = applyMove(INITIAL_FEN, { from: 'd2', to: 'd4' })!.fen;

    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 12 });
    manager.analyze({ searchId: 2, fen: fen2, depth: 12 });

    // First 100ms -> enters recovering + sends isready.
    vi.advanceTimersByTime(100);
    // Second 100ms without readyok -> enters error state.
    vi.advanceTimersByTime(100);

    expect(manager.getStatus()).toBe('error');
    expect(statuses.at(-1)?.status).toBe('error');

    // Late bestmove from timed-out search arrives -> ignored, search 2 never starts.
    transport.emitLine('bestmove e2e4');
    expect(completes).toEqual([]);
    expect(
      transport.sentCommands.filter((c) => c.startsWith('position fen'))
    ).toHaveLength(1);
  });

  it('handles synchronous re-entrant analyze() inside onComplete without desync', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const completes: EngineCompleteEvent[] = [];

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    const fen2 = applyMove(INITIAL_FEN, { from: 'c2', to: 'c4' })!.fen;
    manager.onComplete((ev) => {
      completes.push(ev);
      if (ev.searchId === 1) {
        manager.analyze({ searchId: 2, fen: fen2, depth: 6 });
      }
    });

    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
    transport.emitLine('bestmove e2e4');
    expect(transport.sentCommands.slice(-2)).toEqual([
      `position fen ${fen2}`,
      'go depth 6',
    ]);

    transport.emitLine('bestmove c7c5');
    expect(completes).toEqual([
      { searchId: 1, bestMove: 'e2e4' },
      { searchId: 2, bestMove: 'c7c5' },
    ]);
    expect(manager.getStatus()).toBe('ready');
  });

  it('does not dispatch stale init-queued request when onStatus("ready") synchronously calls analyze() (BUG CHECK 1A)', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const fenE4 = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;
    const completes: EngineCompleteEvent[] = [];
    let reentrantTriggered = false;

    manager.onComplete((ev) => completes.push(ev));
    manager.onStatus((status) => {
      if (status === 'ready' && !reentrantTriggered) {
        reentrantTriggered = true;
        manager.analyze({ searchId: 2, fen: fenE4, depth: 8 });
      }
    });

    const initP = manager.init();
    // Queue req1 while still initializing.
    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 8 });

    await completeHandshake(transport);
    await initP;

    // Only req2 should be sent; req1 must NEVER be sent.
    expect(
      transport.sentCommands.filter((c) => c.startsWith('position fen'))
    ).toEqual([`position fen ${fenE4}`]);

    // Finish req2 and confirm req1 never resurfaces afterward.
    transport.emitLine('bestmove e7e5');
    expect(
      transport.sentCommands.filter((c) => c.startsWith('position fen'))
    ).toEqual([`position fen ${fenE4}`]);
    expect(completes).toEqual([{ searchId: 2, bestMove: 'e7e5' }]);
    expect(manager.getStatus()).toBe('ready');
  });

  it('preserves init-queued valid search across invalid requests and emits error only when already in error state (BUG CHECK 1B/1C)', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport, { initTimeoutMs: 100 });
    const statuses: Array<{ emitted: EngineStatus; polled: EngineStatus; error?: string }> = [];
    manager.onStatus((status, error) =>
      statuses.push({ emitted: status, polled: manager.getStatus(), error })
    );

    const initP = manager.init();
    manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
    manager.analyze({ searchId: 2, fen: 'not a valid fen', depth: 6 });

    await completeHandshake(transport);
    await initP;

    expect(
      transport.sentCommands.filter((c) => c.startsWith('position fen'))
    ).toEqual([`position fen ${INITIAL_FEN}`]);
    transport.emitLine('bestmove e2e4');
    expect(manager.getStatus()).toBe('ready');

    // Now force adapter into 'error' state via idle/timeout and verify invalid request emits 'error' matching getStatus().
    const errTransport = new MockUciTransport();
    const errManager = new SearchQueueManager(errTransport, { initTimeoutMs: 50 });
    const errStatuses: Array<{ emitted: EngineStatus; polled: EngineStatus; error?: string }> = [];
    errManager.onStatus((status, error) =>
      errStatuses.push({ emitted: status, polled: errManager.getStatus(), error })
    );

    const failedInit = errManager.init();
    vi.advanceTimersByTime(50);
    await expect(failedInit).rejects.toThrow(/timed out/i);

    expect(errManager.getStatus()).toBe('error');
    errManager.analyze({ searchId: 99, fen: 'bad fen' });
    expect(errStatuses.at(-1)).toEqual({
      emitted: 'error',
      polled: 'error',
      error: expect.any(String),
    });
    for (const obs of [...statuses, ...errStatuses]) {
      expect(obs.emitted).toBe(obs.polled);
    }
  });

  it('stops notifying remaining onUpdate listeners if an earlier listener synchronously calls analyze() or stop() (BUG CHECK 1D)', async () => {
    const fenE4 = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;

    // Case 1: Listener 1 calls analyze(req2) synchronously inside onUpdate.
    {
      const transport = new MockUciTransport();
      const manager = new SearchQueueManager(transport);
      const listener1Ids: number[] = [];
      const listener2Ids: number[] = [];

      const initP = manager.init();
      await completeHandshake(transport);
      await initP;

      manager.onUpdate((ev) => {
        listener1Ids.push(ev.searchId);
        if (ev.searchId === 1) {
          manager.analyze({ searchId: 2, fen: fenE4, depth: 6 });
        }
      });
      manager.onUpdate((ev) => {
        listener2Ids.push(ev.searchId);
      });

      manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
      transport.emitLine('info depth 4 multipv 1 score cp 20 pv e2e4');

      expect(listener1Ids).toEqual([1]);
      expect(listener2Ids).toEqual([]);

      // Complete superseded search 1 -> search 2 starts and notifies both listeners.
      transport.emitLine('bestmove e2e4');
      transport.emitLine('info depth 5 multipv 1 score cp -10 pv e7e5');
      expect(listener1Ids).toEqual([1, 2]);
      expect(listener2Ids).toEqual([2]);
    }

    // Case 2: Listener 1 calls stop() synchronously inside onUpdate.
    {
      const transport = new MockUciTransport();
      const manager = new SearchQueueManager(transport);
      const listener1Ids: number[] = [];
      const listener2Ids: number[] = [];

      const initP = manager.init();
      await completeHandshake(transport);
      await initP;

      manager.onUpdate((ev) => {
        listener1Ids.push(ev.searchId);
        if (ev.searchId === 1) {
          manager.stop();
        }
      });
      manager.onUpdate((ev) => {
        listener2Ids.push(ev.searchId);
      });

      manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
      transport.emitLine('info depth 4 multipv 1 score cp 20 pv e2e4');

      expect(listener1Ids).toEqual([1]);
      expect(listener2Ids).toEqual([]);
      expect(transport.sentCommands.at(-1)).toBe('stop');
    }
  });

  it('stops notifying remaining onComplete listeners if an earlier listener synchronously calls analyze() or stop() (BUG CHECK 1D)', async () => {
    const fenE4 = applyMove(INITIAL_FEN, { from: 'e2', to: 'e4' })!.fen;

    // Case 1: Listener 1 calls analyze(req2) synchronously inside onComplete.
    {
      const transport = new MockUciTransport();
      const manager = new SearchQueueManager(transport);
      const listener1Ids: number[] = [];
      const listener2Ids: number[] = [];

      const initP = manager.init();
      await completeHandshake(transport);
      await initP;

      manager.onComplete((ev) => {
        listener1Ids.push(ev.searchId);
        if (ev.searchId === 1) {
          manager.analyze({ searchId: 2, fen: fenE4, depth: 6 });
        }
      });
      manager.onComplete((ev) => {
        listener2Ids.push(ev.searchId);
      });

      manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
      transport.emitLine('bestmove e2e4');

      expect(listener1Ids).toEqual([1]);
      expect(listener2Ids).toEqual([]);

      transport.emitLine('bestmove e7e5');
      expect(listener1Ids).toEqual([1, 2]);
      expect(listener2Ids).toEqual([2]);
    }

    // Case 2: Listener 1 calls stop() synchronously inside onComplete.
    {
      const transport = new MockUciTransport();
      const manager = new SearchQueueManager(transport);
      const listener1Ids: number[] = [];
      const listener2Ids: number[] = [];

      const initP = manager.init();
      await completeHandshake(transport);
      await initP;

      manager.onComplete((ev) => {
        listener1Ids.push(ev.searchId);
        if (ev.searchId === 1) {
          manager.stop();
        }
      });
      manager.onComplete((ev) => {
        listener2Ids.push(ev.searchId);
      });

      manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
      transport.emitLine('bestmove e2e4');

      expect(listener1Ids).toEqual([1]);
      expect(listener2Ids).toEqual([]);
      expect(manager.getStatus()).toBe('ready');
    }
  });

  it('prevents stale onStatus emission to remaining listeners when an earlier listener calls analyze() synchronously', async () => {
    const transport = new MockUciTransport();
    const manager = new SearchQueueManager(transport);
    const l1Statuses: EngineStatus[] = [];
    const l2Statuses: EngineStatus[] = [];

    manager.onStatus((status) => {
      l1Statuses.push(status);
      if (status === 'ready') {
        manager.analyze({ searchId: 1, fen: INITIAL_FEN, depth: 6 });
      }
    });
    manager.onStatus((status) => {
      l2Statuses.push(status);
    });

    const initP = manager.init();
    await completeHandshake(transport);
    await initP;

    expect(l1Statuses).toEqual(['initializing', 'ready', 'searching']);
    // Listener 2 must NOT receive stale 'ready' after 'searching'.
    expect(l2Statuses).toEqual(['initializing', 'searching']);
  });
});
