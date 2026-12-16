import {
  applyMove,
  computeAdaptiveSearchParams,
  CONVERSION_DRILLS,
  explainMove,
  flipFenTurnForThreat,
  getPositionStatus,
  INITIAL_FEN,
  isPromotionMove,
  selectAdaptiveMove,
  type Color,
  type MoveExplanation,
  type OpponentPersona,
  type PositionStatus,
  type PromotionPiece,
  type Square,
} from '@chess-trainer/chess-core';
import { create } from 'zustand';
import { playChessSound } from '../audio/soundEffects';
import {
  WasmUciAdapter,
  type EngineEvalEvent,
  type EngineStatus,
} from '../engine';

export type CoachingMode = 'exam' | 'guided' | 'sandbox';

export interface TimeControlPreset {
  id: string;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: readonly TimeControlPreset[] = [
  { id: 'untimed', label: 'Untimed', initialMs: 0, incrementMs: 0 },
  { id: 'rapid-10-5', label: '10+5 Rapid', initialMs: 600_000, incrementMs: 5_000 },
  { id: 'blitz-5-0', label: '5+0 Blitz', initialMs: 300_000, incrementMs: 0 },
  { id: 'blitz-3-2', label: '3+2 Blitz', initialMs: 180_000, incrementMs: 2_000 },
];

export interface PendingBlunder {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
  san: string;
  winPctLoss: number;
  bestMoveUci: string | null;
}

export interface CoachMoveRecord {
  ply: number;
  san: string;
  uci: string;
  fenAfter: string;
}

export interface CoachStoreState {
  playerColor: Color;
  selectedSide: 'white' | 'black' | 'random';
  opponentElo: number;
  persona: OpponentPersona;
  coachingMode: CoachingMode;
  timeControlId: string;
  soundEnabled: boolean;
  blindfoldMode: boolean;
  blunderGuardEnabled: boolean;

  gameActive: boolean;
  fen: string;
  history: CoachMoveRecord[];
  lastMove: [Square, Square] | null;
  pendingPromotion: { from: Square; to: Square; color: Color } | null;
  pendingBlunder: PendingBlunder | null;
  gameResultText: string | null;

  whiteTimeMs: number;
  blackTimeMs: number;

  engineStatus: EngineStatus;
  botThinking: boolean;
  evalEvent: EngineEvalEvent | null;
  hintTier: 0 | 1 | 2 | 3;
  hintExplanation: MoveExplanation | null;
  threatArrow: [Square, Square] | null;
  threatLoading: boolean;

  setSetupOption: <
    K extends keyof Pick<
      CoachStoreState,
      | 'selectedSide'
      | 'opponentElo'
      | 'persona'
      | 'coachingMode'
      | 'timeControlId'
      | 'soundEnabled'
      | 'blindfoldMode'
      | 'blunderGuardEnabled'
    >,
  >(
    key: K,
    value: CoachStoreState[K],
  ) => void;
  startNewGame: (customFen?: string, forcedColor?: Color) => void;
  startConversionDrill: (drillId: string) => void;
  attemptMove: (from: Square, to: Square) => void;
  completePromotion: (piece: PromotionPiece) => void;
  cancelPromotion: () => void;
  retryBlunder: () => void;
  confirmBlunderAnyway: () => void;
  requestHint: () => void;
  toggleThreat: () => void;
  takeback: () => void;
  tickClock: (elapsedMs: number) => void;
  disposeCoachEngine: () => void;
}

let coachAdapter: WasmUciAdapter | null = null;
let coachSearchSeq = 0;

function getOrCreateCoachAdapter(
  onStatus: (status: EngineStatus) => void,
): WasmUciAdapter {
  if (!coachAdapter) {
    coachAdapter = new WasmUciAdapter();
    coachAdapter.onStatus(onStatus);
    void coachAdapter.init().catch(() => {});
  }
  return coachAdapter;
}

function getActiveTurn(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

function formatOutcome(status: PositionStatus): string {
  if (status.isCheckmate) {
    return status.turn === 'w' ? 'Black wins by checkmate' : 'White wins by checkmate';
  }
  if (status.isStalemate) return 'Draw by stalemate';
  if (status.isInsufficientMaterial) return 'Draw by insufficient material';
  if (status.isFiftyMoveDraw) return 'Draw by 50-move rule';
  if (status.isDraw) return 'Draw';
  return 'Game Over';
}

function soundForSan(san: string, inCheck: boolean): 'check' | 'castle' | 'capture' | 'move' {
  if (inCheck) return 'check';
  if (san === 'O-O' || san === 'O-O-O' || san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}

export const useCoachStore = create<CoachStoreState>()((set, get) => {
  const runPositionEval = (fen: string): void => {
    const status = getPositionStatus(fen);
    if (!status || status.isGameOver) {
      set({ botThinking: false, evalEvent: null });
      return;
    }

    const adapter = getOrCreateCoachAdapter((s) => set({ engineStatus: s }));
    const mySeq = ++coachSearchSeq;
    const unsubUpdate = adapter.onUpdate((ev) => {
      if (ev.searchId !== mySeq) return;
      set({ evalEvent: ev });
    });
    const unsubComplete = adapter.onComplete((ev) => {
      if (ev.searchId !== mySeq) return;
      unsubUpdate();
      unsubComplete();
    });

    adapter.analyze({ fen, searchId: mySeq, depth: 12, movetime: 350, multiPv: 1 });
  };

  const triggerBotMove = (): void => {
    const state = get();
    const status = getPositionStatus(state.fen);
    if (!status || status.isGameOver) {
      set({
        gameActive: false,
        botThinking: false,
        gameResultText: status ? formatOutcome(status) : 'Game Over',
      });
      return;
    }

    set({ botThinking: true });
    const adapter = getOrCreateCoachAdapter((s) => set({ engineStatus: s }));
    const params = computeAdaptiveSearchParams(state.opponentElo, state.persona);
    const mySeq = ++coachSearchSeq;
    let latestEval: EngineEvalEvent | null = null;

    const unsubUpdate = adapter.onUpdate((ev) => {
      if (ev.searchId !== mySeq) return;
      latestEval = ev;
    });

    const unsubComplete = adapter.onComplete((ev) => {
      if (ev.searchId !== mySeq) return;
      unsubUpdate();
      unsubComplete();

      const current = get();
      if (!current.gameActive) {
        set({ botThinking: false });
        return;
      }

      const candidates = (latestEval?.lines ?? [])
        .map((line) => ({
          uci: line.pv[0] ?? '',
          cp: line.whiteCp ?? null,
          mate: line.whiteMate ?? null,
        }))
        .filter((c) => c.uci.length >= 4);

      const chosen =
        selectAdaptiveMove(candidates, current.opponentElo, current.persona) ??
        (ev.bestMove ? { uci: ev.bestMove, cp: null, mate: null } : null);

      if (!chosen || chosen.uci.length < 4) {
        set({ botThinking: false });
        return;
      }

      const from = chosen.uci.slice(0, 2) as Square;
      const to = chosen.uci.slice(2, 4) as Square;
      const promo = (chosen.uci[4] as PromotionPiece | undefined) ?? undefined;

      const applied = applyMove(current.fen, { from, to, promotion: promo });
      if (!applied) {
        set({ botThinking: false });
        return;
      }

      const tc = TIME_CONTROLS.find((t) => t.id === current.timeControlId);
      const botIsWhite = current.playerColor === 'b';
      const inc = tc?.incrementMs ?? 0;
      const afterStatus = getPositionStatus(applied.fen);

      playChessSound(
        soundForSan(applied.san, applied.inCheck),
        current.soundEnabled,
      );

      set({
        fen: applied.fen,
        lastMove: [applied.from, applied.to],
        history: [
          ...current.history,
          {
            ply: current.history.length + 1,
            san: applied.san,
            uci: applied.uci,
            fenAfter: applied.fen,
          },
        ],
        botThinking: false,
        hintTier: 0,
        hintExplanation: null,
        threatArrow: null,
        whiteTimeMs: botIsWhite ? current.whiteTimeMs + inc : current.whiteTimeMs,
        blackTimeMs: !botIsWhite ? current.blackTimeMs + inc : current.blackTimeMs,
        gameActive: !(afterStatus?.isGameOver ?? false),
        gameResultText: afterStatus?.isGameOver ? formatOutcome(afterStatus) : null,
      });

      if (afterStatus && !afterStatus.isGameOver) {
        runPositionEval(applied.fen);
      }
    });

    adapter.analyze({
      fen: state.fen,
      searchId: mySeq,
      depth: params.depth,
      movetime: params.movetimeMs,
      multiPv: params.multiPv,
    });
  };

  const commitPlayerMove = (
    from: Square,
    to: Square,
    promotion?: PromotionPiece,
  ): void => {
    const state = get();
    const applied = applyMove(state.fen, { from, to, promotion });
    if (!applied) return;

    const tc = TIME_CONTROLS.find((t) => t.id === state.timeControlId);
    const inc = tc?.incrementMs ?? 0;
    const playerIsWhite = state.playerColor === 'w';
    const afterStatus = getPositionStatus(applied.fen);

    playChessSound(
      soundForSan(applied.san, applied.inCheck),
      state.soundEnabled,
    );

    set({
      fen: applied.fen,
      lastMove: [applied.from, applied.to],
      pendingPromotion: null,
      pendingBlunder: null,
      hintTier: 0,
      hintExplanation: null,
      threatArrow: null,
      history: [
        ...state.history,
        {
          ply: state.history.length + 1,
          san: applied.san,
          uci: applied.uci,
          fenAfter: applied.fen,
        },
      ],
      whiteTimeMs: playerIsWhite ? state.whiteTimeMs + inc : state.whiteTimeMs,
      blackTimeMs: !playerIsWhite ? state.blackTimeMs + inc : state.blackTimeMs,
      gameActive: !(afterStatus?.isGameOver ?? false),
      gameResultText: afterStatus?.isGameOver ? formatOutcome(afterStatus) : null,
    });

    if (afterStatus && !afterStatus.isGameOver) {
      triggerBotMove();
    }
  };

  return {
    playerColor: 'w',
    selectedSide: 'white',
    opponentElo: 1400,
    persona: 'balanced',
    coachingMode: 'guided',
    timeControlId: 'rapid-10-5',
    soundEnabled: true,
    blindfoldMode: false,
    blunderGuardEnabled: true,

    gameActive: false,
    fen: INITIAL_FEN,
    history: [],
    lastMove: null,
    pendingPromotion: null,
    pendingBlunder: null,
    gameResultText: null,

    whiteTimeMs: 600_000,
    blackTimeMs: 600_000,

    engineStatus: 'idle',
    botThinking: false,
    evalEvent: null,
    hintTier: 0,
    hintExplanation: null,
    threatArrow: null,
    threatLoading: false,

    setSetupOption: (key, value) => {
      set({ [key]: value } as Partial<CoachStoreState>);
    },

    startNewGame: (customFen, forcedColor) => {
      const state = get();
      const chosenColor: Color =
        forcedColor ??
        (state.selectedSide === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : state.selectedSide === 'white'
            ? 'w'
            : 'b');

      const tc =
        TIME_CONTROLS.find((t) => t.id === state.timeControlId) ?? TIME_CONTROLS[0]!;
      const startFen = customFen ?? INITIAL_FEN;

      set({
        playerColor: chosenColor,
        gameActive: true,
        fen: startFen,
        history: [],
        lastMove: null,
        pendingPromotion: null,
        pendingBlunder: null,
        gameResultText: null,
        whiteTimeMs: tc.initialMs,
        blackTimeMs: tc.initialMs,
        botThinking: false,
        evalEvent: null,
        hintTier: 0,
        hintExplanation: null,
        threatArrow: null,
      });

      const turn = getActiveTurn(startFen);
      if (turn !== chosenColor) {
        triggerBotMove();
      } else {
        runPositionEval(startFen);
      }
    },

    startConversionDrill: (drillId) => {
      const drill = CONVERSION_DRILLS.find((d) => d.id === drillId);
      if (!drill) return;
      get().startNewGame(drill.fen, drill.playerColor === 'white' ? 'w' : 'b');
    },

    attemptMove: (from, to) => {
      const state = get();
      if (!state.gameActive || state.botThinking || state.pendingBlunder) return;
      if (getActiveTurn(state.fen) !== state.playerColor) return;

      if (isPromotionMove(state.fen, from, to)) {
        set({
          pendingPromotion: { from, to, color: state.playerColor },
        });
        return;
      }

      const applied = applyMove(state.fen, { from, to });
      if (!applied) return;

      if (
        state.coachingMode === 'guided' &&
        state.blunderGuardEnabled &&
        state.evalEvent?.lines[0]
      ) {
        const bestLine = state.evalEvent.lines[0];
        const bestMoveUci = bestLine.pv[0] ?? null;
        if (bestMoveUci && bestMoveUci !== applied.uci) {
          const turn = getActiveTurn(state.fen);
          const beforeWhitePct = bestLine.whiteWinPct;
          const beforeMoverPct =
            turn === 'w' ? beforeWhitePct : 100 - beforeWhitePct;

          const adapter = getOrCreateCoachAdapter((s) => set({ engineStatus: s }));
          const mySeq = ++coachSearchSeq;
          let afterEval: EngineEvalEvent | null = null;
          const unsubUpdate = adapter.onUpdate((ev) => {
            if (ev.searchId !== mySeq) return;
            afterEval = ev;
          });
          const unsubComplete = adapter.onComplete((ev) => {
            if (ev.searchId !== mySeq) return;
            unsubUpdate();
            unsubComplete();
            const afterLine = afterEval?.lines[0];
            if (!afterLine) {
              commitPlayerMove(from, to);
              return;
            }
            const afterWhitePct = afterLine.whiteWinPct;
            const afterMoverPct =
              turn === 'w' ? afterWhitePct : 100 - afterWhitePct;
            const loss = beforeMoverPct - afterMoverPct;

            if (loss >= 15) {
              playChessSound('blunder', state.soundEnabled);
              set({
                pendingBlunder: {
                  from,
                  to,
                  san: applied.san,
                  winPctLoss: Math.round(loss),
                  bestMoveUci,
                },
              });
            } else {
              commitPlayerMove(from, to);
            }
          });
          adapter.analyze({
            fen: applied.fen,
            searchId: mySeq,
            depth: 10,
            movetime: 220,
            multiPv: 1,
          });
          return;
        }
      }

      commitPlayerMove(from, to);
    },

    completePromotion: (piece) => {
      const state = get();
      if (!state.pendingPromotion) return;
      const { from, to } = state.pendingPromotion;
      set({ pendingPromotion: null });
      commitPlayerMove(from, to, piece);
    },

    cancelPromotion: () => set({ pendingPromotion: null }),

    retryBlunder: () => set({ pendingBlunder: null }),

    confirmBlunderAnyway: () => {
      const state = get();
      if (!state.pendingBlunder) return;
      const { from, to, promotion } = state.pendingBlunder;
      set({ pendingBlunder: null });
      commitPlayerMove(from, to, promotion);
    },

    requestHint: () => {
      const state = get();
      if (!state.gameActive || state.coachingMode === 'exam') return;
      const nextTier = Math.min(3, state.hintTier + 1) as 1 | 2 | 3;
      const bestLine = state.evalEvent?.lines[0];
      const bestUci = bestLine?.pv[0];

      if (!bestUci) {
        runPositionEval(state.fen);
        return;
      }

      const explanation =
        state.hintExplanation ??
        explainMove(state.fen, bestUci, bestLine?.pv ?? []);

      set({
        hintTier: nextTier,
        hintExplanation: explanation,
      });
    },

    toggleThreat: () => {
      const state = get();
      if (state.threatArrow) {
        set({ threatArrow: null });
        return;
      }
      if (!state.gameActive || state.coachingMode === 'exam') return;
      const flippedFen = flipFenTurnForThreat(state.fen);
      if (!flippedFen) return;

      set({ threatLoading: true });
      const adapter = getOrCreateCoachAdapter((s) => set({ engineStatus: s }));
      const mySeq = ++coachSearchSeq;
      const unsubComplete = adapter.onComplete((ev) => {
        if (ev.searchId !== mySeq) return;
        unsubComplete();
        const threatMove = ev.bestMove;
        if (threatMove && threatMove.length >= 4) {
          set({
            threatArrow: [
              threatMove.slice(0, 2) as Square,
              threatMove.slice(2, 4) as Square,
            ],
            threatLoading: false,
          });
        } else {
          set({ threatLoading: false });
        }
      });
      adapter.analyze({
        fen: flippedFen,
        searchId: mySeq,
        depth: 10,
        movetime: 250,
        multiPv: 1,
      });
    },

    takeback: () => {
      const state = get();
      if (state.coachingMode === 'exam' || state.history.length === 0) return;
      const targetLen =
        state.history.length >= 2 && getActiveTurn(state.fen) === state.playerColor
          ? state.history.length - 2
          : state.history.length - 1;
      const nextHistory = state.history.slice(0, Math.max(0, targetLen));
      const nextFen =
        nextHistory.length > 0
          ? nextHistory[nextHistory.length - 1]!.fenAfter
          : INITIAL_FEN;
      const last =
        nextHistory.length > 0
          ? ([
              nextHistory[nextHistory.length - 1]!.uci.slice(0, 2) as Square,
              nextHistory[nextHistory.length - 1]!.uci.slice(2, 4) as Square,
            ] as [Square, Square])
          : null;

      set({
        fen: nextFen,
        history: nextHistory,
        lastMove: last,
        gameActive: true,
        gameResultText: null,
        pendingBlunder: null,
        hintTier: 0,
        hintExplanation: null,
        threatArrow: null,
      });
      runPositionEval(nextFen);
    },

    tickClock: (elapsedMs) => {
      const state = get();
      if (!state.gameActive || state.timeControlId === 'untimed') return;
      const turn = getActiveTurn(state.fen);
      if (turn === 'w') {
        const next = Math.max(0, state.whiteTimeMs - elapsedMs);
        set({
          whiteTimeMs: next,
          gameActive: next > 0,
          gameResultText: next === 0 ? 'Black wins on time' : null,
        });
      } else {
        const next = Math.max(0, state.blackTimeMs - elapsedMs);
        set({
          blackTimeMs: next,
          gameActive: next > 0,
          gameResultText: next === 0 ? 'White wins on time' : null,
        });
      }
    },

    disposeCoachEngine: () => {
      coachAdapter?.dispose();
      coachAdapter = null;
    },
  };
});
