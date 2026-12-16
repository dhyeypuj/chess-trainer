import { useEffect, useState } from 'react';
import { CHESS_CORE_VERSION, isValidStandardFen } from '@chess-trainer/chess-core';
import { ChessBoard } from './components/ChessBoard';
import { CoachPlayView } from './components/CoachPlayView';
import { CommandPalette, type CommandItem } from './components/CommandPalette';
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [clipboardFen, setClipboardFen] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  const initEngine = useTrainerStore((s) => s.initEngine);
  const disposeEngine = useTrainerStore((s) => s.disposeEngine);
  const stepBackward = useTrainerStore((s) => s.stepBackward);
  const stepForward = useTrainerStore((s) => s.stepForward);
  const goToStart = useTrainerStore((s) => s.goToStart);
  const goToEnd = useTrainerStore((s) => s.goToEnd);
  const flipBoard = useTrainerStore((s) => s.flipBoard);
  const loadFen = useTrainerStore((s) => s.loadFen);

  useEffect(() => {
    initEngine();
    return () => {
      disposeEngine();
    };
  }, [initEngine, disposeEngine]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (activeTab === 'analysis') {
        if (e.key === 'ArrowLeft') stepBackward();
        else if (e.key === 'ArrowRight') stepForward();
        else if (e.key === 'Home') goToStart();
        else if (e.key === 'End') goToEnd();
        else if (e.key.toLowerCase() === 'f') flipBoard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, paletteOpen, stepBackward, stepForward, goToStart, goToEnd, flipBoard]);

  useEffect(() => {
    const checkClipboard = async () => {
      try {
        if (!navigator.clipboard?.readText) return;
        const text = (await navigator.clipboard.readText()).trim();
        if (text && isValidStandardFen(text)) {
          setClipboardFen(text);
        }
      } catch {
        // Ignore clipboard permission denials
      }
    };
    window.addEventListener('focus', checkClipboard);
    return () => window.removeEventListener('focus', checkClipboard);
  }, []);

  const commands: CommandItem[] = [
    { id: 'tab-analysis', label: 'Go to Analysis Studio', hint: 'Board', action: () => setActiveTab('analysis') },
    { id: 'tab-coach', label: 'Go to Coach Play', hint: 'Sparring', action: () => setActiveTab('coach') },
    { id: 'tab-review', label: 'Go to Game Review & Importer', hint: 'Chess.com/Lichess', action: () => setActiveTab('review') },
    { id: 'tab-tactics', label: 'Go to Tactics & Woodpecker', hint: 'SRS/Cycles', action: () => setActiveTab('tactics') },
    { id: 'tab-openings', label: 'Go to Openings & Endgames', hint: 'ECO/Syzygy', action: () => setActiveTab('openings') },
    { id: 'tab-studies', label: 'Go to Studies & Vision', hint: 'Books/Drills', action: () => setActiveTab('studies') },
  ];

  const handleBackupDb = async () => {
    try {
      const tauriInvoke = (
        window as unknown as {
          __TAURI_INTERNALS__?: {
            invoke?: <T>(cmd: string, args?: unknown) => Promise<T>;
          };
        }
      ).__TAURI_INTERNALS__?.invoke;
      if (!tauriInvoke) {
        setBackupStatus('SQLite backup/restore is available in the Tauri desktop app.');
        return;
      }
      const destPath = window.prompt('Enter backup file path:', 'chess_trainer_backup.db');
      if (!destPath) return;
      await tauriInvoke('export_db_backup', { destPath });
      setBackupStatus(`Backup saved to ${destPath}`);
    } catch (err) {
      setBackupStatus(`Backup failed: ${String(err)}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
      />

      {clipboardFen && (
        <div className="border-b border-emerald-500/30 bg-emerald-950/60 px-6 py-2 text-xs text-emerald-200">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
            <span>FEN detected in clipboard: <code className="font-mono">{clipboardFen}</code></span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('analysis');
                  loadFen(clipboardFen);
                  setClipboardFen(null);
                }}
                className="rounded bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-500"
              >
                Load in Board
              </button>
              <button
                type="button"
                onClick={() => setClipboardFen(null)}
                className="rounded border border-slate-700 px-2 py-1 text-slate-300"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="border-b border-slate-800/80 bg-slate-900/60 px-6 py-3">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Chess Trainer
            </h1>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              Phase 5 · chess-core v{CHESS_CORE_VERSION}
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
            <button
              type="button"
              onClick={handleBackupDb}
              data-testid="backup-db-btn"
              className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Backup DB
            </button>
          </div>
        </div>
      </header>

      {backupStatus && (
        <div
          className="border-b border-slate-800 bg-slate-900/80 px-6 py-1.5 text-xs text-slate-300"
          data-testid="backup-status"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between">
            <span>{backupStatus}</span>
            <button
              type="button"
              onClick={() => setBackupStatus(null)}
              className="text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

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
