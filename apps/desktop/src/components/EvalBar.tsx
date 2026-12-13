import { useMemo } from 'react';
import {
  computeEffectiveStatus,
  computeEvalDisplay,
} from '../stores/chessTrainerHelpers';
import { useTrainerStore } from '../stores/useTrainerStore';

export function EvalBar() {
  const tree = useTrainerStore((s) => s.tree);
  const treeVersion = useTrainerStore((s) => s.treeVersion);
  const currentNodeId = useTrainerStore((s) => s.currentNodeId);
  const currentFen = useTrainerStore((s) => s.currentFen);
  const orientation = useTrainerStore((s) => s.orientation);
  const engineEval = useTrainerStore((s) => s.engineEval);

  const status = useMemo(
    () => computeEffectiveStatus(tree, currentNodeId, currentFen),
    [tree, treeVersion, currentNodeId, currentFen]
  );

  const display = useMemo(
    () => computeEvalDisplay(status, engineEval),
    [status, engineEval]
  );

  const whiteFromTop = orientation === 'black';

  return (
    <div className="flex shrink-0 flex-col items-center gap-2 self-stretch">
      <span
        data-testid="eval-score"
        className="min-w-14 rounded bg-slate-900 px-1.5 py-0.5 text-center font-mono text-xs font-semibold text-slate-100 ring-1 ring-slate-700"
      >
        {display.scoreText}
      </span>

      <div
        data-testid="eval-bar"
        data-white-pct={String(display.whitePct)}
        aria-label={`White evaluation ${display.whitePct}%`}
        className="relative w-7 flex-1 overflow-hidden rounded-md border border-slate-700 bg-slate-900 shadow-inner"
        style={{
          minHeight: '320px',
          maxHeight: '560px',
        }}
      >
        <div
          className={`absolute inset-x-0 bg-slate-100 transition-[height] duration-200 ease-out ${
            whiteFromTop ? 'top-0' : 'bottom-0'
          }`}
          style={{ height: `${display.whitePct}%` }}
        />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-amber-500/60" />
      </div>

      <span
        data-testid="eval-wdl"
        className="max-w-20 text-center font-mono text-[10px] leading-tight text-slate-300"
      >
        {display.wdlText}
      </span>
    </div>
  );
}
