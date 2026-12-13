import {
  createTree,
  INITIAL_FEN,
  isPromotionMove,
  parsePgn,
  serializePgn,
  validateFen,
  type Color,
  type MoveInput,
  type PromotionPiece,
  type Square,
  type VariationTree,
} from '@chess-trainer/chess-core';
import { create } from 'zustand';
import {
  WasmUciAdapter,
  type EngineEvalEvent,
  type EngineStatus,
  type EngineUnsubscribe,
} from '../engine';
import { computeEffectiveStatus } from './chessTrainerHelpers';

export interface PendingPromotion {
  from: Square;
  to: Square;
  color: Color;
}

export interface TrainerStoreState {
  tree: VariationTree;
  treeVersion: number;
  currentNodeId: string | null;
  currentFen: string;
  orientation: 'white' | 'black';
  pendingPromotion: PendingPromotion | null;
  boardSyncNonce: number;
  pgnHeaders: Record<string, string>;
  pgnResult: string;
  pgnDraft: string;
  inputError: string;
  analysisEnabled: boolean;
  multiPv: 1 | 2 | 3;
  engineStatus: EngineStatus;
  engineError: string | null;
  activeSearchId: number;
  engineEval: EngineEvalEvent | null;

  initEngine: () => void;
  disposeEngine: () => void;
  attemptBoardMove: (from: Square, to: Square) => void;
  completePromotion: (piece: PromotionPiece) => void;
  cancelPromotion: () => void;
  goToNode: (nodeId: string | null) => void;
  stepForward: () => void;
  stepBackward: () => void;
  goToStart: () => void;
  goToEnd: () => void;
  flipBoard: () => void;
  resetBoard: () => void;
  loadFen: (rawFen: string) => void;
  setPgnDraft: (value: string) => void;
  loadPgn: (rawPgn: string) => void;
  exportPgn: () => void;
  setMultiPv: (multiPv: 1 | 2 | 3) => void;
  toggleAnalysis: () => void;
}

let activeAdapter: WasmUciAdapter | null = null;
let adapterUnsubs: EngineUnsubscribe[] = [];

const DEFAULT_ANALYSIS_DEPTH = 18;

function cleanupAdapter(): void {
  const adapter = activeAdapter;
  activeAdapter = null;
  for (const unsub of adapterUnsubs) {
    unsub();
  }
  adapterUnsubs = [];
  adapter?.dispose();
}

export const useTrainerStore = create<TrainerStoreState>()((set, get) => {
  const dispatchSearch = (clearEval: boolean): void => {
    const state = get();
    const nextSearchId = state.activeSearchId + 1;
    const status = computeEffectiveStatus(
      state.tree,
      state.currentNodeId,
      state.currentFen
    );

    if (status.isGameOver || !state.analysisEnabled) {
      set({
        activeSearchId: nextSearchId,
        ...(clearEval ? { engineEval: null } : {}),
      });
      activeAdapter?.stop();
      return;
    }

    set({
      activeSearchId: nextSearchId,
      ...(clearEval ? { engineEval: null } : {}),
    });

    activeAdapter?.analyze({
      searchId: nextSearchId,
      fen: state.currentFen,
      depth: DEFAULT_ANALYSIS_DEPTH,
      multiPv: state.multiPv,
    });
  };

  const commitMove = (move: MoveInput): void => {
    const state = get();
    const nextTree = state.tree.clone();
    try {
      nextTree.addMove(nextTree.currentNodeId, move);
    } catch {
      set((prev) => ({
        pendingPromotion: null,
        boardSyncNonce: prev.boardSyncNonce + 1,
      }));
      return;
    }

    const nextFen = nextTree.getCurrentFen();
    set((prev) => ({
      tree: nextTree,
      treeVersion: prev.treeVersion + 1,
      currentNodeId: nextTree.currentNodeId,
      currentFen: nextFen,
      pendingPromotion: null,
      inputError: '',
      engineEval: null,
    }));
    dispatchSearch(true);
  };

  const applyNavigation = (mutate: (tree: VariationTree) => void): void => {
    const state = get();
    const prevNodeId = state.currentNodeId;
    const nextTree = state.tree.clone();
    mutate(nextTree);
    if (nextTree.currentNodeId === prevNodeId) {
      if (state.pendingPromotion !== null) {
        set((prev) => ({
          pendingPromotion: null,
          boardSyncNonce: prev.boardSyncNonce + 1,
        }));
      }
      return;
    }

    const nextFen = nextTree.getCurrentFen();
    set((prev) => ({
      tree: nextTree,
      treeVersion: prev.treeVersion + 1,
      currentNodeId: nextTree.currentNodeId,
      currentFen: nextFen,
      pendingPromotion: null,
      engineEval: null,
    }));
    dispatchSearch(true);
  };

  const initialTree = createTree(INITIAL_FEN);

  return {
    tree: initialTree,
    treeVersion: 0,
    currentNodeId: null,
    currentFen: INITIAL_FEN,
    orientation: 'white',
    pendingPromotion: null,
    boardSyncNonce: 0,
    pgnHeaders: {},
    pgnResult: '*',
    pgnDraft: '',
    inputError: '',
    analysisEnabled: true,
    multiPv: 1,
    engineStatus: 'idle',
    engineError: null,
    activeSearchId: 0,
    engineEval: null,

    initEngine: () => {
      if (activeAdapter !== null) {
        return;
      }

      const adapter = new WasmUciAdapter();
      activeAdapter = adapter;

      const unsubStatus = adapter.onStatus((status, error) => {
        if (activeAdapter !== adapter) {
          return;
        }
        set({
          engineStatus: status,
          engineError: error ?? null,
        });
      });

      const unsubUpdate = adapter.onUpdate((event) => {
        if (activeAdapter !== adapter) {
          return;
        }
        const state = get();
        if (
          !state.analysisEnabled ||
          event.searchId !== state.activeSearchId ||
          event.fen !== state.currentFen
        ) {
          return;
        }
        const status = computeEffectiveStatus(
          state.tree,
          state.currentNodeId,
          state.currentFen
        );
        if (status.isGameOver) {
          return;
        }
        set({ engineEval: event });
      });

      const unsubComplete = adapter.onComplete((event) => {
        void event;
      });

      adapterUnsubs = [unsubStatus, unsubUpdate, unsubComplete];

      adapter.init().catch((error: unknown) => {
        if (activeAdapter !== adapter) {
          return;
        }
        set({
          engineStatus: 'error',
          engineError:
            error instanceof Error
              ? error.message
              : 'Failed to initialize Stockfish WASM engine',
        });
      });

      if (get().analysisEnabled) {
        dispatchSearch(false);
      }
    },

    disposeEngine: () => {
      cleanupAdapter();
    },

    attemptBoardMove: (from, to) => {
      const state = get();
      const status = computeEffectiveStatus(
        state.tree,
        state.currentNodeId,
        state.currentFen
      );
      if (status.isGameOver) {
        set((prev) => ({ boardSyncNonce: prev.boardSyncNonce + 1 }));
        return;
      }

      if (isPromotionMove(state.currentFen, from, to)) {
        set({
          pendingPromotion: {
            from,
            to,
            color: status.turn,
          },
        });
        return;
      }

      commitMove({ from, to });
    },

    completePromotion: (piece) => {
      const pending = get().pendingPromotion;
      if (!pending) {
        return;
      }
      commitMove({
        from: pending.from,
        to: pending.to,
        promotion: piece,
      });
    },

    cancelPromotion: () => {
      if (!get().pendingPromotion) {
        return;
      }
      set((prev) => ({
        pendingPromotion: null,
        boardSyncNonce: prev.boardSyncNonce + 1,
      }));
    },

    goToNode: (nodeId) => {
      applyNavigation((tree) => {
        try {
          tree.goToNode(nodeId);
        } catch {
          // Ignore nonexistent node IDs
        }
      });
    },

    stepForward: () => {
      applyNavigation((tree) => {
        tree.stepForward(0);
      });
    },

    stepBackward: () => {
      applyNavigation((tree) => {
        tree.stepBackward();
      });
    },

    goToStart: () => {
      applyNavigation((tree) => {
        tree.goToStart();
      });
    },

    goToEnd: () => {
      applyNavigation((tree) => {
        tree.goToEnd();
      });
    },

    flipBoard: () => {
      set((prev) => ({
        orientation: prev.orientation === 'white' ? 'black' : 'white',
      }));
    },

    resetBoard: () => {
      const fresh = createTree(INITIAL_FEN);
      set((prev) => ({
        tree: fresh,
        treeVersion: prev.treeVersion + 1,
        currentNodeId: null,
        currentFen: INITIAL_FEN,
        pendingPromotion: null,
        boardSyncNonce: prev.boardSyncNonce + 1,
        pgnHeaders: {},
        pgnResult: '*',
        inputError: '',
        engineEval: null,
      }));
      dispatchSearch(true);
    },

    loadFen: (rawFen) => {
      const trimmed = rawFen.trim();
      const validation = validateFen(trimmed);
      if (!validation.valid) {
        set({ inputError: validation.error });
        return;
      }

      const normalizedFen = trimmed.replace(/\s+/g, ' ');
      const fresh = createTree(normalizedFen);
      set((prev) => ({
        tree: fresh,
        treeVersion: prev.treeVersion + 1,
        currentNodeId: null,
        currentFen: fresh.initialFen,
        pendingPromotion: null,
        boardSyncNonce: prev.boardSyncNonce + 1,
        pgnHeaders: {},
        pgnResult: '*',
        inputError: '',
        engineEval: null,
      }));
      dispatchSearch(true);
    },

    setPgnDraft: (value) => {
      set({ pgnDraft: value });
    },

    loadPgn: (rawPgn) => {
      try {
        const parsed = parsePgn(rawPgn);
        parsed.tree.goToEnd();
        const nextFen = parsed.tree.getCurrentFen();
        set((prev) => ({
          tree: parsed.tree,
          treeVersion: prev.treeVersion + 1,
          currentNodeId: parsed.tree.currentNodeId,
          currentFen: nextFen,
          pendingPromotion: null,
          boardSyncNonce: prev.boardSyncNonce + 1,
          pgnHeaders: parsed.headers,
          pgnResult: parsed.result,
          inputError: '',
          engineEval: null,
        }));
        dispatchSearch(true);
      } catch (error: unknown) {
        set({
          inputError:
            error instanceof Error ? error.message : 'Invalid PGN input',
        });
      }
    },

    exportPgn: () => {
      const state = get();
      const status = computeEffectiveStatus(
        state.tree,
        state.currentNodeId,
        state.currentFen
      );
      let resolvedResult = state.pgnResult;
      if (status.isCheckmate) {
        resolvedResult = status.turn === 'b' ? '1-0' : '0-1';
      } else if (status.isDraw) {
        resolvedResult = '1/2-1/2';
      }

      const serialized = serializePgn(
        state.tree,
        state.pgnHeaders,
        resolvedResult
      );
      set({
        pgnDraft: serialized,
        inputError: '',
      });
    },

    setMultiPv: (multiPv) => {
      if (get().multiPv === multiPv) {
        return;
      }
      set({
        multiPv,
        engineEval: null,
      });
      if (get().analysisEnabled) {
        dispatchSearch(true);
      }
    },

    toggleAnalysis: () => {
      const nextEnabled = !get().analysisEnabled;
      if (!nextEnabled) {
        set((prev) => ({
          analysisEnabled: false,
          activeSearchId: prev.activeSearchId + 1,
        }));
        activeAdapter?.stop();
        return;
      }

      set({ analysisEnabled: true });
      dispatchSearch(false);
    },
  };
});
