import { useEffect, useState } from 'react';
import { CHESS_CORE_VERSION } from '@chess-trainer/chess-core';
import { ChessBoard } from './components/ChessBoard';
import { CoachPlayView } from './components/CoachPlayView';
import { EnginePanel } from './components/EnginePanel';
import { EvalBar } from './components/EvalBar';
import { FenPgnControls } from './components/FenPgnControls';
import { GameReviewView } from './components/GameReviewView';
import { MoveTreePanel } from './components/MoveTreePanel';
import { OpeningsEndgameView } from './components/OpeningsEndgameView';
import { StudiesVisionHubView } from './components/StudiesVisionHubView';
import { TacticsWoodpeckerView } from './components/TacticsWoodpeckerView';
import { useTrainerStore } from './stores/useTrainerStore';

type AppTab = 'analysis' | 'coach' | 'review' | 'tactics' | 'openings' | 'studies';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('analysis');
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
              Phase 4 · chess-core v{CHESS_CORE_VERSION}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('analysis')}
              data-testid="tab-analysis"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'analysis'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Analysis Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('coach')}
              data-testid="tab-coach"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'coach'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Coach Play
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('review')}
              data-testid="tab-review"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'review'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Game Review
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tactics')}
              data-testid="tab-tactics"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'tactics'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Tactics &amp; Woodpecker
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('openings')}
              data-testid="tab-openings"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'openings'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Openings &amp; Endgames
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('studies')}
              data-testid="tab-studies"
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'studies'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Studies &amp; Vision
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'coach' ? (
        <CoachPlayView />
      ) : activeTab === 'review' ? (
        <GameReviewView />
      ) : activeTab === 'tactics' ? (
        <TacticsWoodpeckerView />
      ) : activeTab === 'openings' ? (
        <OpeningsEndgameView />
      ) : activeTab === 'studies' ? (
        <StudiesVisionHubView />
      ) : (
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
      )}
    </div>
  );
}

export default App;
