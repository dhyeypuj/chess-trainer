import { useEffect, useMemo, useRef } from 'react';
import {
  CONVERSION_DRILLS,
  getLegalDests,
  type OpponentPersona,
  type Square,
} from '@chess-trainer/chess-core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import {
  TIME_CONTROLS,
  useCoachStore,
  type CoachingMode,
} from '../stores/useCoachStore';
import { PromotionDialog } from './PromotionDialog';

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function CoachPlayView() {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);

  const playerColor = useCoachStore((s) => s.playerColor);
  const selectedSide = useCoachStore((s) => s.selectedSide);
  const opponentElo = useCoachStore((s) => s.opponentElo);
  const persona = useCoachStore((s) => s.persona);
  const coachingMode = useCoachStore((s) => s.coachingMode);
  const timeControlId = useCoachStore((s) => s.timeControlId);
  const soundEnabled = useCoachStore((s) => s.soundEnabled);
  const blindfoldMode = useCoachStore((s) => s.blindfoldMode);
  const blunderGuardEnabled = useCoachStore((s) => s.blunderGuardEnabled);

  const gameActive = useCoachStore((s) => s.gameActive);
  const fen = useCoachStore((s) => s.fen);
  const history = useCoachStore((s) => s.history);
  const lastMove = useCoachStore((s) => s.lastMove);
  const pendingPromotion = useCoachStore((s) => s.pendingPromotion);
  const pendingBlunder = useCoachStore((s) => s.pendingBlunder);
  const gameResultText = useCoachStore((s) => s.gameResultText);
  const whiteTimeMs = useCoachStore((s) => s.whiteTimeMs);
  const blackTimeMs = useCoachStore((s) => s.blackTimeMs);
  const botThinking = useCoachStore((s) => s.botThinking);
  const evalEvent = useCoachStore((s) => s.evalEvent);
  const hintTier = useCoachStore((s) => s.hintTier);
  const hintExplanation = useCoachStore((s) => s.hintExplanation);
  const threatArrow = useCoachStore((s) => s.threatArrow);
  const threatLoading = useCoachStore((s) => s.threatLoading);

  const setSetupOption = useCoachStore((s) => s.setSetupOption);
  const startNewGame = useCoachStore((s) => s.startNewGame);
  const startConversionDrill = useCoachStore((s) => s.startConversionDrill);
  const attemptMove = useCoachStore((s) => s.attemptMove);
  const completePromotion = useCoachStore((s) => s.completePromotion);
  const cancelPromotion = useCoachStore((s) => s.cancelPromotion);
  const retryBlunder = useCoachStore((s) => s.retryBlunder);
  const confirmBlunderAnyway = useCoachStore((s) => s.confirmBlunderAnyway);
  const requestHint = useCoachStore((s) => s.requestHint);
  const toggleThreat = useCoachStore((s) => s.toggleThreat);
  const takeback = useCoachStore((s) => s.takeback);
  const tickClock = useCoachStore((s) => s.tickClock);
  const disposeCoachEngine = useCoachStore((s) => s.disposeCoachEngine);

  useEffect(() => {
    return () => {
      disposeCoachEngine();
    };
  }, [disposeCoachEngine]);

  useEffect(() => {
    if (!gameActive || timeControlId === 'untimed') return;
    const timer = window.setInterval(() => {
      tickClock(1000);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gameActive, timeControlId, tickClock]);

  const shapes = useMemo<DrawShape[]>(() => {
    const out: DrawShape[] = [];
    if (threatArrow) {
      out.push({
        orig: threatArrow[0] as Key,
        dest: threatArrow[1] as Key,
        brush: 'red',
      });
    }
    if (hintTier === 2 && hintExplanation) {
      out.push({
        orig: hintExplanation.tier2FromSquare as Key,
        brush: 'yellow',
      });
    }
    if (hintTier === 3 && evalEvent?.lines[0]?.pv[0]) {
      const best = evalEvent.lines[0].pv[0];
      if (best.length >= 4) {
        out.push({
          orig: best.slice(0, 2) as Key,
          dest: best.slice(2, 4) as Key,
          brush: 'green',
        });
      }
    }
    return out;
  }, [threatArrow, hintTier, hintExplanation, evalEvent]);

  useEffect(() => {
    if (!boardRef.current) return;
    const cgOrientation = playerColor === 'w' ? 'white' : 'black';
    const cg = Chessground(boardRef.current, {
      fen,
      orientation: cgOrientation,
      movable: {
        free: false,
        color: gameActive && !botThinking ? cgOrientation : undefined,
        dests: getLegalDests(fen) as Map<Key, Key[]>,
        events: {
          after: (orig: Key, dest: Key) => {
            attemptMove(orig as Square, dest as Square);
          },
        },
      },
      drawable: {
        enabled: true,
        visible: true,
        autoShapes: shapes,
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
    const turnColor = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const cgOrientation = playerColor === 'w' ? 'white' : 'black';
    cg.set({
      fen,
      orientation: cgOrientation,
      turnColor,
      lastMove: lastMove ? ([lastMove[0], lastMove[1]] as [Key, Key]) : undefined,
      movable: {
        free: false,
        color:
          gameActive && !botThinking && !pendingBlunder && turnColor === cgOrientation
            ? cgOrientation
            : undefined,
        dests:
          gameActive && !botThinking && !pendingBlunder
            ? (getLegalDests(fen) as Map<Key, Key[]>)
            : new Map(),
        events: {
          after: (orig: Key, dest: Key) => {
            attemptMove(orig as Square, dest as Square);
          },
        },
      },
      drawable: {
        autoShapes: shapes,
      },
    });
  }, [fen, playerColor, gameActive, botThinking, pendingBlunder, lastMove, shapes, attemptMove]);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 lg:flex-row lg:items-start">
      <div className="flex flex-col items-center gap-3">
        <div className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-4 py-2 text-sm">
          <span className="font-medium text-slate-300">
            Stockfish ({opponentElo} · {persona})
            {botThinking ? ' · thinking…' : ''}
          </span>
          {timeControlId !== 'untimed' && (
            <span className="font-mono text-base font-semibold text-amber-300">
              {formatClock(playerColor === 'w' ? blackTimeMs : whiteTimeMs)}
            </span>
          )}
        </div>

        <div
          className={`relative aspect-square w-[min(92vw,520px)] overflow-hidden rounded-lg border border-slate-800 shadow-2xl ${
            blindfoldMode ? '[&_piece]:opacity-0' : ''
          }`}
          data-testid="coach-board-container"
        >
          <div ref={boardRef} className="h-full w-full" />
          {pendingPromotion && (
            <PromotionDialog
              color={pendingPromotion.color}
              onSelect={completePromotion}
              onCancel={cancelPromotion}
            />
          )}
        </div>

        <div className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-4 py-2 text-sm">
          <span className="font-medium text-emerald-300">
            You ({playerColor === 'w' ? 'White' : 'Black'})
          </span>
          {timeControlId !== 'untimed' && (
            <span className="font-mono text-base font-semibold text-emerald-300">
              {formatClock(playerColor === 'w' ? whiteTimeMs : blackTimeMs)}
            </span>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {pendingBlunder && (
          <div
            className="rounded-xl border border-rose-500/50 bg-rose-950/60 p-4 text-sm text-rose-100"
            data-testid="blunder-guard-banner"
          >
            <div className="font-semibold text-rose-300">
              Blunder Guard: {pendingBlunder.san} drops ~{pendingBlunder.winPctLoss}% win probability!
            </div>
            <p className="mt-1 text-xs text-rose-200/90">
              Take a moment to look for tactics or undefended pieces before committing.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={retryBlunder}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                Retry Move
              </button>
              <button
                type="button"
                onClick={confirmBlunderAnyway}
                className="rounded-md border border-rose-400/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/50"
              >
                Play Anyway
              </button>
            </div>
          </div>
        )}

        {gameResultText && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-200">
            Game Finished: {gameResultText}
          </div>
        )}

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Coach Play Setup</h2>
            <button
              type="button"
              onClick={() => startNewGame()}
              data-testid="coach-start-btn"
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              {gameActive ? 'Restart Game' : 'Start Game'}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Side
              <select
                value={selectedSide}
                onChange={(e) =>
                  setSetupOption(
                    'selectedSide',
                    e.target.value as 'white' | 'black' | 'random',
                  )
                }
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="white">White</option>
                <option value="black">Black</option>
                <option value="random">Random</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Coaching Mode
              <select
                value={coachingMode}
                onChange={(e) =>
                  setSetupOption('coachingMode', e.target.value as CoachingMode)
                }
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="guided">Guided (Hints + Blunder Guard)</option>
                <option value="exam">Exam (No Assists)</option>
                <option value="sandbox">Sandbox (Free Takebacks)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Opponent Elo: {opponentElo}
              <input
                type="range"
                min={600}
                max={2800}
                step={50}
                value={opponentElo}
                onChange={(e) => setSetupOption('opponentElo', Number(e.target.value))}
                className="accent-emerald-500"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Opponent Persona
              <select
                value={persona}
                onChange={(e) =>
                  setSetupOption('persona', e.target.value as OpponentPersona)
                }
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="balanced">Balanced</option>
                <option value="gambit">Gambit / Attacker</option>
                <option value="solid">Solid Grinder</option>
                <option value="repertoire_tester">Repertoire Tester</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-300">
              Time Control
              <select
                value={timeControlId}
                onChange={(e) => setSetupOption('timeControlId', e.target.value)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                {TIME_CONTROLS.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-wrap items-center gap-3 pt-4 text-xs text-slate-300">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={blunderGuardEnabled}
                  onChange={(e) =>
                    setSetupOption('blunderGuardEnabled', e.target.checked)
                  }
                />
                Blunder Guard
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={blindfoldMode}
                  onChange={(e) => setSetupOption('blindfoldMode', e.target.checked)}
                />
                Blindfold
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => setSetupOption('soundEnabled', e.target.checked)}
                />
                Sound
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!gameActive || coachingMode === 'exam'}
              onClick={requestHint}
              data-testid="coach-hint-btn"
              className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
            >
              Hint ({hintTier}/3)
            </button>
            <button
              type="button"
              disabled={!gameActive || coachingMode === 'exam' || threatLoading}
              onClick={toggleThreat}
              data-testid="coach-threat-btn"
              className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
            >
              {threatArrow ? 'Hide Threat' : threatLoading ? 'Checking…' : 'Show Threat'}
            </button>
            <button
              type="button"
              disabled={coachingMode === 'exam' || history.length === 0}
              onClick={takeback}
              className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              Takeback
            </button>
          </div>

          {hintTier > 0 && hintExplanation && (
            <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-200">
              {hintTier === 1 && <span>Tier 1 Nudge: {hintExplanation.tier1Nudge}</span>}
              {hintTier === 2 && (
                <span>
                  Tier 2 Piece: Consider moving the piece on{' '}
                  <strong className="text-amber-300">
                    {hintExplanation.tier2FromSquare}
                  </strong>
                  .
                </span>
              )}
              {hintTier === 3 && <span>{hintExplanation.tier3Summary}</span>}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Winning Position Conversion Drills
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {CONVERSION_DRILLS.map((drill) => (
              <button
                key={drill.id}
                type="button"
                onClick={() => startConversionDrill(drill.id)}
                className="rounded-md border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-left text-xs text-slate-200 hover:border-emerald-500/50"
              >
                <div className="font-medium text-emerald-300">{drill.title}</div>
                <div className="text-[11px] text-slate-400">{drill.targetAdvantage}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
