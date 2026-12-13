import { Cpu, Pause, Play } from 'lucide-react';
import { useTrainerStore } from '../stores/useTrainerStore';

const STATUS_BADGE_STYLES: Readonly<Record<string, string>> = {
  idle: 'bg-slate-800 text-slate-300 border-slate-700',
  initializing: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  searching: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  error: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function EnginePanel() {
  const engineStatus = useTrainerStore((s) => s.engineStatus);
  const engineError = useTrainerStore((s) => s.engineError);
  const multiPv = useTrainerStore((s) => s.multiPv);
  const analysisEnabled = useTrainerStore((s) => s.analysisEnabled);
  const engineEval = useTrainerStore((s) => s.engineEval);

  const setMultiPv = useTrainerStore((s) => s.setMultiPv);
  const toggleAnalysis = useTrainerStore((s) => s.toggleAnalysis);

  const pvLines = engineEval?.lines ?? [];
  const badgeClass =
    STATUS_BADGE_STYLES[engineStatus] ?? STATUS_BADGE_STYLES.idle;

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Stockfish WASM
          </h2>
          <span
            data-testid="engine-status"
            className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${badgeClass}`}
          >
            {engineStatus}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="multipv-select"
            className="text-xs font-medium text-slate-400"
          >
            Lines
          </label>
          <select
            id="multipv-select"
            data-testid="multipv-select"
            value={String(multiPv)}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (parsed === 1 || parsed === 2 || parsed === 3) {
                setMultiPv(parsed);
              }
            }}
            className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
          </select>

          <button
            type="button"
            data-testid="analysis-toggle-btn"
            aria-pressed={analysisEnabled}
            onClick={toggleAnalysis}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
              analysisEnabled
                ? 'border-sky-500/40 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {analysisEnabled ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Analysis On
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Analysis Off
              </>
            )}
          </button>
        </div>
      </div>

      {engineError && (
        <div className="mt-2 rounded-md border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-xs text-rose-300">
          {engineError}
        </div>
      )}

      <div data-testid="engine-multipv" className="mt-3 flex flex-col gap-1.5">
        {pvLines.map((line) => (
          <div
            key={line.multipv}
            className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs"
          >
            <span className="w-5 shrink-0 font-mono text-[11px] text-slate-500">
              #{line.multipv}
            </span>
            <span className="w-12 shrink-0 font-mono font-semibold text-slate-100">
              {line.displayScore}
            </span>
            <span className="shrink-0 font-mono text-[11px] text-slate-400">
              d{line.depth}
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-slate-300">
              {line.pv.slice(0, 8).join(' ')}
            </span>
          </div>
        ))}
      </div>

      {pvLines.length === 0 && (
        <p className="mt-2 text-xs text-slate-500">
          {analysisEnabled
            ? 'Waiting for engine evaluation...'
            : 'Analysis paused.'}
        </p>
      )}
    </section>
  );
}
