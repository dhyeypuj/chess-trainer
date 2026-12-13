import { useEffect } from 'react';
import { CHESS_CORE_VERSION } from '@chess-trainer/chess-core';
import { ChessBoard } from './components/ChessBoard';
import { EnginePanel } from './components/EnginePanel';
import { EvalBar } from './components/EvalBar';
import { FenPgnControls } from './components/FenPgnControls';
import { MoveTreePanel } from './components/MoveTreePanel';
import { useTrainerStore } from './stores/useTrainerStore';

export function App() {
  const initEngine = useTrainerStore((s) => s.initEngine);
  const disposeEngine = useTrainerStore((s) => s.disposeEngine);

  useEffect(() => {
    initEngine();
    return () => {
      disposeEngine();
    };
  }, [initEngine, disposeEngine]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-900/60 px-6 py-3">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Chess Trainer
            </h1>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              Phase 1 · chess-core v{CHESS_CORE_VERSION}
            </span>
          </div>
          <span className="text-xs text-slate-400">
            Interactive Board &amp; Stockfish WASM Analysis
          </span>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 lg:flex-row lg:items-start">
        <div className="flex shrink-0 items-stretch justify-center gap-3">
          <EvalBar />
          <ChessBoard />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <EnginePanel />
          <MoveTreePanel />
          <FenPgnControls />
        </div>
      </main>
    </div>
  );
}

export default App;
