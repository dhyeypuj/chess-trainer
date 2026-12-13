import type { IEngineAdapter } from './IEngineAdapter';
import { SearchQueueManager } from './SearchQueueManager';
import type {
  EngineAnalysisRequest,
  EngineCompleteCallback,
  EngineStatus,
  EngineStatusCallback,
  EngineUnsubscribe,
  EngineUpdateCallback,
  IUciTransport,
  WasmUciAdapterOptions,
  WorkerLike,
} from './types';

export const DEFAULT_STOCKFISH_WORKER_URL =
  '/stockfish/stockfish-19-lite-single.js';

function extractWorkerErrorMessage(event: {
  message?: string;
  error?: unknown;
}): string {
  if (typeof event?.message === 'string' && event.message.length > 0) {
    return event.message;
  }
  if (event?.error instanceof Error && event.error.message) {
    return event.error.message;
  }
  if (typeof event?.error === 'string' && event.error.length > 0) {
    return event.error;
  }
  return 'Stockfish WASM worker error';
}

export class WasmUciAdapter implements IEngineAdapter {
  private readonly createWorker: () => WorkerLike;
  private readonly lineListeners = new Set<(line: string) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();
  private readonly queue: SearchQueueManager;

  private worker: WorkerLike | null = null;
  private disposed = false;

  constructor(options?: WasmUciAdapterOptions) {
    const workerUrl = options?.workerUrl ?? DEFAULT_STOCKFISH_WORKER_URL;
    this.createWorker =
      options?.createWorker ??
      (() => new Worker(workerUrl) as unknown as WorkerLike);

    const transport: IUciTransport = {
      send: (command: string) => {
        if (!this.worker) {
          throw new Error('Stockfish WASM worker is not initialized');
        }
        this.worker.postMessage(command);
      },
      onLine: (cb) => {
        this.lineListeners.add(cb);
        return () => {
          this.lineListeners.delete(cb);
        };
      },
      onError: (cb) => {
        this.errorListeners.add(cb);
        return () => {
          this.errorListeners.delete(cb);
        };
      },
      dispose: () => {
        this.lineListeners.clear();
        this.errorListeners.clear();
        this.detachAndTerminateWorker();
      },
    };

    this.queue = new SearchQueueManager(transport, {
      ...(options?.defaultDepth !== undefined
        ? { defaultDepth: options.defaultDepth }
        : {}),
      ...(options?.initTimeoutMs !== undefined
        ? { initTimeoutMs: options.initTimeoutMs }
        : {}),
      ...(options?.stopTimeoutMs !== undefined
        ? { stopTimeoutMs: options.stopTimeoutMs }
        : {}),
    });
  }

  getStatus(): EngineStatus {
    return this.queue.getStatus();
  }

  init(): Promise<void> {
    if (this.disposed) {
      return Promise.reject(new Error('Engine adapter has been disposed'));
    }

    if (this.queue.getStatus() === 'error') {
      this.detachAndTerminateWorker();
    }

    if (!this.worker) {
      try {
        this.attachWorker(this.createWorker());
      } catch (error) {
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Failed to create Stockfish WASM worker';
        this.emitTransportError(message);
        return Promise.reject(new Error(message));
      }
    }

    return this.queue.init();
  }

  analyze(request: EngineAnalysisRequest): void {
    this.queue.analyze(request);
  }

  stop(): void {
    this.queue.stop();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.queue.dispose();
    this.detachAndTerminateWorker();
  }

  onUpdate(cb: EngineUpdateCallback): EngineUnsubscribe {
    return this.queue.onUpdate(cb);
  }

  onComplete(cb: EngineCompleteCallback): EngineUnsubscribe {
    return this.queue.onComplete(cb);
  }

  onStatus(cb: EngineStatusCallback): EngineUnsubscribe {
    return this.queue.onStatus(cb);
  }

  private attachWorker(worker: WorkerLike): void {
    this.worker = worker;

    worker.onmessage = (event) => {
      if (this.disposed || this.worker !== worker) {
        return;
      }
      if (typeof event.data !== 'string') {
        return;
      }
      const lines = event.data.split(/\r?\n/);
      for (const line of lines) {
        if (this.disposed || this.worker !== worker) {
          return;
        }
        const trimmed = line.trim();
        if (!trimmed) {
          continue;
        }
        for (const listener of Array.from(this.lineListeners)) {
          if (this.disposed || this.worker !== worker) {
            return;
          }
          listener(trimmed);
        }
      }
    };

    worker.onerror = (event) => {
      if (this.disposed || this.worker !== worker) {
        return;
      }
      this.emitTransportError(extractWorkerErrorMessage(event));
    };

    if ('onmessageerror' in worker) {
      worker.onmessageerror = () => {
        if (this.disposed || this.worker !== worker) {
          return;
        }
        this.emitTransportError('Stockfish WASM worker message deserialization error');
      };
    }
  }

  private emitTransportError(message: string): void {
    for (const listener of Array.from(this.errorListeners)) {
      if (this.disposed) {
        return;
      }
      listener(message);
    }
  }

  private detachAndTerminateWorker(): void {
    const current = this.worker;
    if (!current) {
      return;
    }
    this.worker = null;

    try {
      current.postMessage('quit');
    } catch {
      // Ignore postMessage failures when worker is already terminated or errored.
    }

    current.onmessage = null;
    current.onerror = null;
    if ('onmessageerror' in current) {
      current.onmessageerror = null;
    }

    try {
      current.terminate();
    } catch {
      // Ignore terminate failures.
    }
  }
}
