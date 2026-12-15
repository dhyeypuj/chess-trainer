import { useEffect, useRef, useState } from 'react';
import {
  applyMove,
  computeWoodpeckerCycleStats,
  createInitialSrsCard,
  getLegalDests,
  scheduleSrsReview,
  type Square,
  type WoodpeckerAttempt,
} from '@chess-trainer/chess-core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Key } from '@lichess-org/chessground/types';

interface TacticalPuzzle {
  id: string;
  title: string;
  fen: string;
  solutionUci: string;
  theme: string;
  rating: number;
}

const STARTER_PUZZLES: readonly TacticalPuzzle[] = [
  {
    id: 'wp-1',
    title: 'Knight Fork on c7',
    fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
    solutionUci: 'b5c7',
    theme: 'fork',
    rating: 1100,
  },
  {
    id: 'wp-2',
    title: 'Back Rank Mate',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solutionUci: 'e1e8',
    theme: 'backRankMate',
    rating: 1000,
  },
  {
    id: 'wp-3',
    title: 'Skewer on the Long Diagonal',
    fen: '6k1/8/8/3q4/8/1B6/8/6K1 w - - 0 1',
    solutionUci: 'b3d5',
    theme: 'skewer',
    rating: 1200,
  },
];

export function TacticsWoodpeckerView() {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);

  const [mode, setMode] = useState<'woodpecker' | 'srs'>('woodpecker');
  const [cycleNumber, setCycleNumber] = useState(1);
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [strictMode, setStrictMode] = useState(true);
  const [attempts, setAttempts] = useState<WoodpeckerAttempt[]>([]);
  const [cycleHistory, setCycleHistory] = useState<
    Array<{ cycle: number; accuracyPct: number; avgSec: number }>
  >([]);
  const [puzzleStartMs, setPuzzleStartMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [srsCard, setSrsCard] = useState(() => createInitialSrsCard());

  const currentPuzzle = STARTER_PUZZLES[puzzleIdx]!;
  const stats = computeWoodpeckerCycleStats(attempts, 90, 15);

  useEffect(() => {
    if (!boardRef.current) return;
    const cg = Chessground(boardRef.current, {
      fen: currentPuzzle.fen,
      movable: {
        free: false,
        color: 'white',
        dests: getLegalDests(currentPuzzle.fen) as Map<Key, Key[]>,
      },
    });
    cgRef.current = cg;
    return () => {
      cg.destroy();
      cgRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cg = cgRef.current;
    if (!cg) return;
    const turnColor = currentPuzzle.fen.split(' ')[1] === 'b' ? 'black' : 'white';
    cg.set({
      fen: currentPuzzle.fen,
      turnColor,
      movable: {
        free: false,
        color: turnColor,
        dests: getLegalDests(currentPuzzle.fen) as Map<Key, Key[]>,
        events: {
          after: (orig: Key, dest: Key) => {
            const uci = `${orig}${dest}`;
            const elapsed = Date.now() - puzzleStartMs;
            const solved = currentPuzzle.solutionUci.startsWith(uci);
            const applied = applyMove(currentPuzzle.fen, {
              from: orig as Square,
              to: dest as Square,
            });
            setFeedback(
              solved
                ? `Solved (${applied?.san ?? uci}) in ${(elapsed / 1000).toFixed(1)}s!`
                : `Incorrect (${applied?.san ?? uci}). Best was ${currentPuzzle.solutionUci}.`,
            );

            if (mode === 'woodpecker') {
              const nextAttempts = [
                ...attempts,
                { puzzleId: currentPuzzle.id, solved, timeMs: elapsed },
              ];
              setAttempts(nextAttempts);
            } else {
              setSrsCard((prev) => scheduleSrsReview(prev, solved ? 4 : 1));
            }
          },
        },
      },
    });
  }, [currentPuzzle, puzzleStartMs, mode, attempts]);

  const handleNextPuzzle = () => {
    setFeedback(null);
    setPuzzleStartMs(Date.now());
    if (puzzleIdx + 1 < STARTER_PUZZLES.length) {
      setPuzzleIdx(puzzleIdx + 1);
    } else if (mode === 'woodpecker') {
      setCycleHistory((prev) => [
        ...prev,
        {
          cycle: cycleNumber,
          accuracyPct: stats.accuracyPct,
          avgSec: stats.avgSecPerPuzzle,
        },
      ]);
      setCycleNumber((c) => c + 1);
      setPuzzleIdx(0);
      setAttempts([]);
    } else {
      setPuzzleIdx(0);
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 lg:flex-row lg:items-start">
      <div className="relative aspect-square w-[min(92vw,520px)] overflow-hidden rounded-lg border border-slate-800 shadow-2xl">
        <div ref={boardRef} className="h-full w-full" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Tactical Trainer (Woodpecker &amp; SM-2 SRS)
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('woodpecker')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  mode === 'woodpecker'
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-700 text-slate-300'
                }`}
              >
                Woodpecker Method
              </button>
              <button
                type="button"
                onClick={() => setMode('srs')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  mode === 'srs'
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-700 text-slate-300'
                }`}
              >
                SM-2 SRS
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
            <span>
              Puzzle {puzzleIdx + 1}/{STARTER_PUZZLES.length}:{' '}
              <strong className="text-white">{currentPuzzle.title}</strong> (
              {currentPuzzle.rating} · {currentPuzzle.theme})
            </span>
            {mode === 'woodpecker' ? (
              <span className="font-mono text-emerald-300">
                Cycle #{cycleNumber} · Acc {stats.accuracyPct}% · {stats.avgSecPerPuzzle}s/puzzle
              </span>
            ) : (
              <span className="font-mono text-sky-300">
                Interval: {srsCard.intervalDays}d · Ease: {srsCard.easeFactor.toFixed(2)}
              </span>
            )}
          </div>

          <div className="mt-3 flex items-center gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={strictMode}
                onChange={(e) => setStrictMode(e.target.checked)}
              />
              Strict No-Hint Calculation Mode
            </label>
            <button
              type="button"
              onClick={handleNextPuzzle}
              className="ml-auto rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              {puzzleIdx + 1 < STARTER_PUZZLES.length
                ? 'Next Puzzle'
                : mode === 'woodpecker'
                  ? `Complete Cycle #${cycleNumber}`
                  : 'Next SRS Card'}
            </button>
          </div>

          {feedback && (
            <p className="mt-3 rounded-md border border-slate-800 bg-slate-950/70 p-2.5 text-xs text-emerald-300">
              {feedback}
            </p>
          )}
        </div>

        {cycleHistory.length > 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Woodpecker Cycle-Over-Cycle Progress
            </h3>
            <div className="mt-2 space-y-1 text-xs text-slate-200">
              {cycleHistory.map((c) => (
                <div key={c.cycle} className="flex justify-between font-mono">
                  <span>Cycle {c.cycle}</span>
                  <span>
                    {c.accuracyPct}% accuracy · {c.avgSec}s/puzzle
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
