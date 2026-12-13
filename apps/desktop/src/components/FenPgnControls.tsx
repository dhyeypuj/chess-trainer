import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useTrainerStore } from '../stores/useTrainerStore';

export function FenPgnControls() {
  const [fenDraft, setFenDraft] = useState('');
  const pgnDraft = useTrainerStore((s) => s.pgnDraft);
  const inputError = useTrainerStore((s) => s.inputError);

  const loadFen = useTrainerStore((s) => s.loadFen);
  const setPgnDraft = useTrainerStore((s) => s.setPgnDraft);
  const loadPgn = useTrainerStore((s) => s.loadPgn);
  const exportPgn = useTrainerStore((s) => s.exportPgn);

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <h2 className="text-sm font-semibold text-slate-100">FEN &amp; PGN</h2>

      <div
        data-testid="input-error"
        role="alert"
        className={
          inputError
            ? 'mt-2 rounded-md border border-rose-500/40 bg-rose-950/50 px-2.5 py-1.5 text-xs text-rose-300'
            : 'mt-1 min-h-0 text-xs text-rose-300'
        }
      >
        {inputError}
      </div>

      <div className="mt-2 flex flex-col gap-2">
        <label
          htmlFor="fen-input"
          className="text-xs font-medium text-slate-400"
        >
          FEN Position
        </label>
        <div className="flex gap-2">
          <input
            id="fen-input"
            type="text"
            data-testid="fen-input"
            value={fenDraft}
            onChange={(e) => setFenDraft(e.target.value)}
            placeholder="Paste FEN string..."
            className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="button"
            data-testid="load-fen-btn"
            onClick={() => loadFen(fenDraft)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Load FEN
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        <label
          htmlFor="pgn-input"
          className="text-xs font-medium text-slate-400"
        >
          PGN Study / Game
        </label>
        <textarea
          id="pgn-input"
          data-testid="pgn-input"
          rows={4}
          value={pgnDraft}
          onChange={(e) => setPgnDraft(e.target.value)}
          placeholder="Paste PGN text or export the current variation tree..."
          className="w-full rounded-md border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="load-pgn-btn"
            onClick={() => loadPgn(pgnDraft)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Load PGN
          </button>
          <button
            type="button"
            data-testid="export-pgn-btn"
            onClick={exportPgn}
            className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25"
          >
            <Download className="h-3.5 w-3.5" />
            Export PGN
          </button>
        </div>
      </div>
    </section>
  );
}
