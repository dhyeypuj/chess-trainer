import { useEffect, useMemo, useRef } from 'react';
import { getLegalDests, type Square } from '@chess-trainer/chess-core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Dests, Key } from '@lichess-org/chessground/types';
import {
  buildAutoShapes,
  computeEffectiveStatus,
} from '../stores/chessTrainerHelpers';
import { useTrainerStore } from '../stores/useTrainerStore';
import { PromotionDialog } from './PromotionDialog';

export function ChessBoard() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cgApiRef = useRef<Api | null>(null);

  const tree = useTrainerStore((s) => s.tree);
  const treeVersion = useTrainerStore((s) => s.treeVersion);
  const currentNodeId = useTrainerStore((s) => s.currentNodeId);
  const currentFen = useTrainerStore((s) => s.currentFen);
  const orientation = useTrainerStore((s) => s.orientation);
  const pendingPromotion = useTrainerStore((s) => s.pendingPromotion);
  const boardSyncNonce = useTrainerStore((s) => s.boardSyncNonce);
  const analysisEnabled = useTrainerStore((s) => s.analysisEnabled);
  const engineEval = useTrainerStore((s) => s.engineEval);

  const attemptBoardMove = useTrainerStore((s) => s.attemptBoardMove);
  const completePromotion = useTrainerStore((s) => s.completePromotion);
  const cancelPromotion = useTrainerStore((s) => s.cancelPromotion);

  const moveHandlerRef = useRef(attemptBoardMove);
  moveHandlerRef.current = attemptBoardMove;

  const status = useMemo(
    () => computeEffectiveStatus(tree, currentNodeId, currentFen),
    [tree, treeVersion, currentNodeId, currentFen]
  );

  const currentNode = useMemo(
    () => (currentNodeId ? (tree.getNode(currentNodeId) ?? null) : null),
    [tree, treeVersion, currentNodeId]
  );

  const legalDests = useMemo(
    () => getLegalDests(currentFen) as unknown as Dests,
    [currentFen]
  );

  const autoShapes = useMemo(
    () =>
      buildAutoShapes({
        tree,
        currentNode,
        engineEval,
        analysisEnabled,
        isGameOver: status.isGameOver,
        currentFen,
      }),
    [
      tree,
      treeVersion,
      currentNode,
      engineEval,
      analysisEnabled,
      status.isGameOver,
      currentFen,
    ]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const api = Chessground(el, {
      coordinates: true,
      animation: { enabled: false },
      trustAllEvents: true,
      premovable: { enabled: false },
      predroppable: { enabled: false },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        showDests: true,
        rookCastle: false,
        events: {
          after: (orig, dest) => {
            moveHandlerRef.current(orig as Square, dest as Square);
          },
        },
      },
      drawable: {
        enabled: true,
        visible: true,
      },
    });

    cgApiRef.current = api;

    return () => {
      cgApiRef.current = null;
      api.destroy();
    };
  }, []);

  useEffect(() => {
    const api = cgApiRef.current;
    if (!api) {
      return;
    }

    const turnColor = status.turn === 'w' ? 'white' : 'black';
    const isLocked = status.isGameOver || pendingPromotion !== null;
    const lastMove: [Key, Key] | undefined = currentNode
      ? [currentNode.from as Key, currentNode.to as Key]
      : undefined;

    api.set({
      fen: currentFen,
      orientation,
      turnColor,
      check: status.inCheck ? turnColor : false,
      lastMove,
      animation: { enabled: false },
      trustAllEvents: true,
      premovable: { enabled: false },
      predroppable: { enabled: false },
      highlight: { lastMove: true, check: true },
      draggable: {
        enabled: !isLocked,
        showGhost: true,
      },
      selectable: {
        enabled: !isLocked,
      },
      movable: {
        free: false,
        color: isLocked ? undefined : turnColor,
        dests: isLocked ? new Map() : legalDests,
        showDests: true,
        rookCastle: false,
        events: {
          after: (orig, dest) => {
            moveHandlerRef.current(orig as Square, dest as Square);
          },
        },
      },
      drawable: {
        enabled: true,
        visible: true,
        autoShapes,
      },
    });
  }, [
    currentFen,
    orientation,
    status.turn,
    status.inCheck,
    status.isGameOver,
    currentNode,
    legalDests,
    autoShapes,
    pendingPromotion,
    boardSyncNonce,
  ]);

  return (
    <div
      data-testid="chess-board"
      style={{
        width: 'min(560px, calc(100vw - 8rem), calc(100vh - 10rem))',
      }}
      className="relative aspect-square shrink-0 select-none overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-2xl"
    >
      <div ref={containerRef} className="h-full w-full" />
      {pendingPromotion && (
        <PromotionDialog
          color={pendingPromotion.color}
          onSelect={completePromotion}
          onCancel={cancelPromotion}
        />
      )}
    </div>
  );
}
