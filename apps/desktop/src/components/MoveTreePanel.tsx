import { useMemo, type ReactNode } from 'react';
import {
  formatNag,
  nagToSymbol,
  type VariationNode,
} from '@chess-trainer/chess-core';
import {
  ArrowUpDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { computeEffectiveStatus } from '../stores/chessTrainerHelpers';
import { useTrainerStore } from '../stores/useTrainerStore';

const GAME_STATUS_BADGE_STYLES: Readonly<Record<string, string>> = {
  Playing: 'border-slate-700 bg-slate-800 text-slate-200',
  Check: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  Checkmate: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  Stalemate: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  Draw: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
};

function formatMovePrefix(
  node: VariationNode,
  forceBlackNumber: boolean
): string {
  const isWhiteMove = node.turnAfter === 'b';
  if (isWhiteMove) {
    return `${node.moveNumber}. `;
  }
  return forceBlackNumber ? `${node.moveNumber}... ` : '';
}

function renderBranchItems(
  startNodes: VariationNode[],
  initialForceBlackNumber: boolean,
  currentNodeId: string | null,
  onSelectNode: (nodeId: string) => void
): ReactNode[] {
  const items: ReactNode[] = [];
  let currentList = startNodes;
  let forceBlackNumber = initialForceBlackNumber;

  while (currentList.length > 0) {
    const main = currentList[0];
    const siblings = currentList.slice(1);
    const isActive = main.id === currentNodeId;
    const prefix = formatMovePrefix(main, forceBlackNumber);
    const nagText = main.nags
      .map((nag) => nagToSymbol(nag) ?? formatNag(nag))
      .join('');

    if (main.preComment) {
      items.push(
        <span
          key={`${main.id}-pre`}
          className="text-xs italic text-slate-400"
        >
          {main.preComment}
        </span>
      );
    }

    items.push(
      <button
        key={main.id}
        type="button"
        data-testid={`move-node-${main.id}`}
        data-active={isActive ? 'true' : 'false'}
        data-san={main.san}
        onClick={() => onSelectNode(main.id)}
        className={`inline-flex items-baseline rounded px-1.5 py-0.5 font-mono text-xs transition ${
          isActive
            ? 'bg-amber-400 font-semibold text-slate-950 shadow-xs'
            : 'text-slate-200 hover:bg-slate-800 hover:text-white'
        }`}
      >
        {prefix}
        {main.san}
        {nagText && (
          <span className={isActive ? 'text-slate-900' : 'text-amber-300'}>
            {nagText}
          </span>
        )}
      </button>
    );

    if (main.comment) {
      items.push(
        <span
          key={`${main.id}-comment`}
          className="text-xs italic text-emerald-300/80"
        >
          {main.comment}
        </span>
      );
    }

    if (main.clock) {
      items.push(
        <span
          key={`${main.id}-clk`}
          className="rounded bg-slate-800/80 px-1 py-0.5 font-mono text-[10px] text-slate-400"
        >
          {main.clock}
        </span>
      );
    }

    for (const alt of siblings) {
      items.push(
        <span
          key={`${alt.id}-var`}
          className="inline-flex flex-wrap items-baseline gap-1 rounded border border-slate-800 bg-slate-950/60 px-1.5 py-0.5 text-slate-400"
        >
          <span className="font-mono text-xs text-slate-500">(</span>
          {renderBranchItems([alt], true, currentNodeId, onSelectNode)}
          <span className="font-mono text-xs text-slate-500">)</span>
        </span>
      );
    }

    forceBlackNumber = Boolean(
      main.comment || main.clock || siblings.length > 0
    );
    currentList = main.children;
  }

  return items;
}

export function MoveTreePanel() {
  const tree = useTrainerStore((s) => s.tree);
  const treeVersion = useTrainerStore((s) => s.treeVersion);
  const currentNodeId = useTrainerStore((s) => s.currentNodeId);
  const currentFen = useTrainerStore((s) => s.currentFen);

  const goToNode = useTrainerStore((s) => s.goToNode);
  const goToStart = useTrainerStore((s) => s.goToStart);
  const stepBackward = useTrainerStore((s) => s.stepBackward);
  const stepForward = useTrainerStore((s) => s.stepForward);
  const goToEnd = useTrainerStore((s) => s.goToEnd);
  const flipBoard = useTrainerStore((s) => s.flipBoard);
  const resetBoard = useTrainerStore((s) => s.resetBoard);

  const status = useMemo(
    () => computeEffectiveStatus(tree, currentNodeId, currentFen),
    [tree, treeVersion, currentNodeId, currentFen]
  );

  const rootAnnotations = useMemo(
    () => tree.getRootAnnotations(),
    [tree, treeVersion]
  );

  const treeContent = useMemo(
    () => renderBranchItems(tree.children, true, currentNodeId, goToNode),
    [tree, treeVersion, currentNodeId, goToNode]
  );

  const statusBadgeClass =
    GAME_STATUS_BADGE_STYLES[status.label] ?? GAME_STATUS_BADGE_STYLES.Playing;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-100">Move Tree</h2>
          <span
            data-testid="game-status"
            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass}`}
          >
            {status.label}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="flip-board-btn"
            onClick={flipBoard}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            Flip
          </button>
          <button
            type="button"
            data-testid="reset-board-btn"
            onClick={resetBoard}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-4 gap-1.5">
        <button
          type="button"
          data-testid="nav-start"
          onClick={goToStart}
          aria-label="Go to start"
          className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 py-1.5 text-slate-200 transition hover:bg-slate-700"
        >
          <ChevronFirst className="h-4 w-4" />
        </button>
        <button
          type="button"
          data-testid="nav-prev"
          onClick={stepBackward}
          aria-label="Previous move"
          className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 py-1.5 text-slate-200 transition hover:bg-slate-700"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          data-testid="nav-next"
          onClick={stepForward}
          aria-label="Next move"
          className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 py-1.5 text-slate-200 transition hover:bg-slate-700"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          data-testid="nav-end"
          onClick={goToEnd}
          aria-label="Go to end"
          className="flex items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 py-1.5 text-slate-200 transition hover:bg-slate-700"
        >
          <ChevronLast className="h-4 w-4" />
        </button>
      </div>

      <div
        data-testid="move-tree"
        className="mt-3 flex min-h-28 max-h-52 flex-wrap content-start items-baseline gap-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/70 p-2.5"
      >
        {rootAnnotations.comment && (
          <span className="text-xs italic text-emerald-300/80">
            {rootAnnotations.comment}
          </span>
        )}
        {rootAnnotations.clock && (
          <span className="rounded bg-slate-800/80 px-1 py-0.5 font-mono text-[10px] text-slate-400">
            {rootAnnotations.clock}
          </span>
        )}
        {treeContent.length > 0 ? (
          treeContent
        ) : (
          <span className="text-xs text-slate-500">
            Play a move on the board or load a PGN.
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-center gap-2 rounded-md border border-slate-800 bg-slate-950/80 px-2.5 py-1.5">
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          FEN
        </span>
        <code
          data-testid="current-fen"
          className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-slate-300"
        >
          {currentFen}
        </code>
      </div>
    </section>
  );
}
