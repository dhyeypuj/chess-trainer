import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMove, INITIAL_FEN } from '@chess-trainer/chess-core';
import {
  DEFAULT_STOCKFISH_WORKER_URL,
  WasmUciAdapter,
} from '../src/engine';
import type {
  EngineCompleteEvent,
  EngineEvalEvent,
  EngineStatus,
  WorkerLike,
} from '../src/engine';

let sharedEnginePromise: Promise<{
  processCommand: (command: string) => void;
  setListener: (listener: ((line: string) => void) | null) => void;
}> | null = null;

async function getSharedStockfishEngine() {
  if (!sharedEnginePromise) {
    sharedEnginePromise = (async () => {
      const mod = await import('stockfish');
      const initStockfish =
        typeof mod.default === 'function'
          ? mod.default
          : (mod as unknown as typeof mod.default);

      let activeListener: ((line: string) => void) | null = null;
      const engine = initStockfish('lite-single', (line: string) => {
        const target = activeListener;
        if (!target) {
          return;
        }
        // Mirror Web Worker postMessage async delivery so UCI replies never
        // synchronously re-enter Emscripten's stdout flusher.
        queueMicrotask(() => {
          target(line);
        });
      });

      return {
        processCommand(command: string): void {
          engine.processCommand(command);
        },
        setListener(listener: ((line: string) => void) | null): void {
          activeListener = listener;
        },
      };
    })();
  }
  return sharedEnginePromise;
}

async function createRealStockfishWorker(): Promise<WorkerLike> {
  const engine = await getSharedStockfishEngine();
  let terminated = false;

  const worker: WorkerLike = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage(message: string): void {
      if (terminated) {
        return;
      }
      if (message.trim() === 'quit') {
        // Avoid Stockfish Node build's process.exit() inside Vitest runner.
        engine.processCommand('stop');
        engine.setListener(null);
        terminated = true;
        return;
      }
      engine.processCommand(message);
    },
    terminate(): void {
      if (terminated) {
        return;
      }
      terminated = true;
      engine.setListener(null);
    },
  };

  engine.setListener((line) => {
    if (terminated) {
      return;
    }
    worker.onmessage?.({ data: line });
  });

  return worker;
}

function buildPositions(count: number): string[] {
  const moves: Array<{ from: string; to: string }> = [
    { from: 'e2', to: 'e4' },
    { from: 'c7', to: 'c5' },
    { from: 'g1', to: 'f3' },
    { from: 'd7', to: 'd6' },
    { from: 'd2', to: 'd4' },
    { from: 'c5', to: 'd4' },
    { from: 'f3', to: 'd4' },
    { from: 'g8', to: 'f6' },
    { from: 'b1', to: 'c3' },
    { from: 'a7', to: 'a6' },
    { from: 'c1', to: 'e3' },
    { from: 'e7', to: 'e5' },
    { from: 'd4', to: 'b3' },
    { from: 'c8', to: 'e6' },
    { from: 'f2', to: 'f3' },
    { from: 'f8', to: 'e7' },
    { from: 'd1', to: 'd2' },
    { from: 'e8', to: 'g8' },
    { from: 'e1', to: 'c1' },
    { from: 'b8', to: 'd7' },
    { from: 'g2', to: 'g4' },
    { from: 'b7', to: 'b5' },
  ];

  const fens: string[] = [INITIAL_FEN];
  let currentFen = INITIAL_FEN;
  for (const mv of moves) {
    if (fens.length >= count) {
      break;
    }
    const applied = applyMove(currentFen, {
      from: mv.from as Parameters<typeof applyMove>[1]['from'],
      to: mv.to as Parameters<typeof applyMove>[1]['to'],
    });
    if (!applied) {
      throw new Error(`Illegal test move ${mv.from}${mv.to}`);
    }
    currentFen = applied.fen;
    fens.push(currentFen);
  }
  return fens;
}

function waitForComplete(
  adapter: WasmUciAdapter,
  targetSearchId: number,
  timeoutMs = 15_000
): Promise<EngineCompleteEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsub();
      reject(
        new Error(`Timed out waiting for completion of searchId=${targetSearchId}`)
      );
    }, timeoutMs);

    const unsub = adapter.onComplete((ev) => {
      if (ev.searchId === targetSearchId) {
        clearTimeout(timer);
        unsub();
        resolve(ev);
      }
    });
  });
}

describe('WasmUciAdapter', () => {
  const activeAdapters: WasmUciAdapter[] = [];

  afterEach(() => {
    while (activeAdapters.length > 0) {
      activeAdapters.pop()?.dispose();
    }
    vi.unstubAllGlobals();
  });

  it('instantiates a classic Web Worker without { type: "module" } by default', async () => {
    const constructorCalls: unknown[][] = [];
    const posted: string[] = [];
    let terminated = false;

    const fakeWorker: WorkerLike = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(msg: string): void {
        posted.push(msg);
        if (msg === 'uci') {
          queueMicrotask(() => fakeWorker.onmessage?.({ data: 'uciok' }));
        } else if (msg === 'isready') {
          queueMicrotask(() => fakeWorker.onmessage?.({ data: 'readyok' }));
        }
      },
      terminate(): void {
        terminated = true;
      },
    };

    class MockClassicWorker {
      constructor(...args: unknown[]) {
        constructorCalls.push(args);
        return fakeWorker as unknown as MockClassicWorker;
      }
    }

    vi.stubGlobal('Worker', MockClassicWorker);

    const adapter = new WasmUciAdapter();
    activeAdapters.push(adapter);
    await adapter.init();

    expect(constructorCalls).toEqual([[DEFAULT_STOCKFISH_WORKER_URL]]);
    expect(posted).toEqual([
      'uci',
      'setoption name UCI_ShowWDL value true',
      'isready',
    ]);

    adapter.dispose();
    expect(posted.at(-1)).toBe('quit');
    expect(terminated).toBe(true);
    expect(fakeWorker.onmessage).toBeNull();
    expect(fakeWorker.onerror).toBeNull();
  });

  it('surfaces worker onerror and synchronous worker creation errors cleanly', async () => {
    const statuses: Array<{ status: EngineStatus; error?: string }> = [];

    const failingAdapter = new WasmUciAdapter({
      createWorker: () => {
        throw new Error('CSP blocked worker script');
      },
    });
    activeAdapters.push(failingAdapter);
    failingAdapter.onStatus((status, error) => statuses.push({ status, error }));

    await expect(failingAdapter.init()).rejects.toThrow(
      /CSP blocked worker script/
    );
    expect(statuses.at(-1)).toEqual({
      status: 'error',
      error: 'CSP blocked worker script',
    });

    let capturedWorker: WorkerLike | null = null;
    const errorStatuses: Array<{ status: EngineStatus; error?: string }> = [];
    const runtimeErrorAdapter = new WasmUciAdapter({
      createWorker: () => {
        capturedWorker = {
          onmessage: null,
          onerror: null,
          onmessageerror: null,
          postMessage() {},
          terminate() {},
        };
        return capturedWorker;
      },
    });
    activeAdapters.push(runtimeErrorAdapter);
    runtimeErrorAdapter.onStatus((status, error) =>
      errorStatuses.push({ status, error })
    );

    const initP = runtimeErrorAdapter.init();
    capturedWorker!.onerror?.({ message: 'WASM instantiate failed' });

    await expect(initP).rejects.toThrow(/WASM instantiate failed/);
    expect(errorStatuses.at(-1)).toEqual({
      status: 'error',
      error: 'WASM instantiate failed',
    });
  });

  it(
    'runs real Stockfish 19 Lite WASM lifecycle (uciok, UCI_ShowWDL, readyok, MultiPV 3, stop, terminal positions)',
    async () => {
      const worker = await createRealStockfishWorker();
      const adapter = new WasmUciAdapter({
        createWorker: () => worker,
        initTimeoutMs: 15_000,
        stopTimeoutMs: 5_000,
      });
      activeAdapters.push(adapter);

      const statuses: EngineStatus[] = [];
      const updates: EngineEvalEvent[] = [];
      adapter.onStatus((s) => statuses.push(s));
      adapter.onUpdate((e) => updates.push(e));

      await adapter.init();
      expect(statuses).toEqual(['initializing', 'ready']);

      // 1. MultiPV 3 search on INITIAL_FEN
      const p1 = waitForComplete(adapter, 1);
      adapter.analyze({
        searchId: 1,
        fen: INITIAL_FEN,
        depth: 6,
        multiPv: 3,
      });
      const c1 = await p1;
      expect(c1.searchId).toBe(1);
      expect(c1.bestMove).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

      const s1Updates = updates.filter((u) => u.searchId === 1);
      expect(s1Updates.length).toBeGreaterThan(0);
      const lastS1 = s1Updates.at(-1)!;
      expect(lastS1.lines.length).toBe(3);
      expect(lastS1.lines.map((l) => l.multipv)).toEqual([1, 2, 3]);
      expect(lastS1.lines[0]?.wdl).toBeDefined();
      const wdl = lastS1.lines[0]!.wdl!;
      expect(wdl.win + wdl.draw + wdl.loss).toBe(1000);
      expect(lastS1.lines[0]?.bestArrow).toBeDefined();

      // 2. Deeper search interrupted cleanly with stop()
      adapter.analyze({
        searchId: 2,
        fen: INITIAL_FEN,
        depth: 18,
        multiPv: 1,
      });
      await new Promise((resolve) => setTimeout(resolve, 40));
      adapter.stop();
      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(adapter.getStatus()).toBe('ready');

      // 3. Terminal checkmate -> bestmove (none), whiteMate: 0
      const checkmateFen =
        'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
      const p3 = waitForComplete(adapter, 3);
      adapter.analyze({ searchId: 3, fen: checkmateFen, depth: 4 });
      const c3 = await p3;
      expect(c3).toEqual({ searchId: 3, bestMove: null });
      const s3Last = updates.filter((u) => u.searchId === 3).at(-1)!;
      expect(s3Last.lines[0]?.whiteMate).toBe(0);
      expect(s3Last.lines[0]?.displayScore).toBe('-M0');

      // 4. Terminal stalemate -> bestmove (none), whiteCp: 0
      const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
      const p4 = waitForComplete(adapter, 4);
      adapter.analyze({ searchId: 4, fen: stalemateFen, depth: 4 });
      const c4 = await p4;
      expect(c4).toEqual({ searchId: 4, bestMove: null });
      const s4Last = updates.filter((u) => u.searchId === 4).at(-1)!;
      expect(s4Last.lines[0]?.whiteCp).toBe(0);

      adapter.dispose();
    },
    30_000
  );

  it(
    'has zero stale searchId leakage across 22 rapid sequential position changes with real Stockfish WASM',
    async () => {
      const worker = await createRealStockfishWorker();
      const adapter = new WasmUciAdapter({
        createWorker: () => worker,
        initTimeoutMs: 15_000,
        stopTimeoutMs: 5_000,
      });
      activeAdapters.push(adapter);

      await adapter.init();

      const fens = buildPositions(22);
      expect(fens).toHaveLength(22);

      let latestSearchId = 0;
      const staleLeaks: string[] = [];
      const seenUpdates: EngineEvalEvent[] = [];
      const seenCompletes: EngineCompleteEvent[] = [];

      adapter.onUpdate((ev) => {
        seenUpdates.push(ev);
        if (ev.searchId !== latestSearchId) {
          staleLeaks.push(
            `onUpdate leaked searchId=${ev.searchId} while latest=${latestSearchId}`
          );
        }
      });

      adapter.onComplete((ev) => {
        seenCompletes.push(ev);
        if (ev.searchId !== latestSearchId) {
          staleLeaks.push(
            `onComplete leaked searchId=${ev.searchId} while latest=${latestSearchId}`
          );
        }
      });

      const finalSearchId = 100 + fens.length - 1;
      const finalCompletePromise = waitForComplete(adapter, finalSearchId, 20_000);

      for (let i = 0; i < fens.length; i += 1) {
        const searchId = 100 + i;
        const isLast = i === fens.length - 1;
        latestSearchId = searchId;
        adapter.analyze({
          searchId,
          fen: fens[i]!,
          depth: isLast ? 6 : 12,
          multiPv: 2,
        });
        await new Promise((resolve) => setTimeout(resolve, 5));
      }

      const finalComplete = await finalCompletePromise;
      expect(staleLeaks).toEqual([]);
      expect(finalComplete.searchId).toBe(finalSearchId);
      expect(finalComplete.bestMove).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
      expect(seenCompletes.at(-1)).toEqual(finalComplete);
      expect(seenUpdates.some((u) => u.searchId === finalSearchId)).toBe(true);
      for (let idx = 1; idx < seenUpdates.length; idx += 1) {
        expect(seenUpdates[idx]!.searchId).toBeGreaterThanOrEqual(
          seenUpdates[idx - 1]!.searchId
        );
      }

      adapter.dispose();
    },
    30_000
  );
});
