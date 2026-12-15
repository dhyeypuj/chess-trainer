import { useEffect, useRef, useState } from 'react';
import {
  ECO_OPENINGS,
  ENDGAME_CURRICULUM,
  getLegalDests,
} from '@chess-trainer/chess-core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';

export function OpeningsEndgameView() {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);

  const [section, setSection] = useState<'openings' | 'endgames'>('openings');
  const [selectedOpeningIdx, setSelectedOpeningIdx] = useState(0);
  const [selectedEndgameIdx, setSelectedEndgameIdx] = useState(0);
  const [tablebaseStatus, setTablebaseStatus] = useState<string | null>(null);

  const opening = ECO_OPENINGS[selectedOpeningIdx]!;
  const endgame = ENDGAME_CURRICULUM[selectedEndgameIdx]!;

  const activeFen =
    section === 'endgames'
      ? endgame.fen
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const shapes: DrawShape[] =
    section === 'endgames'
      ? endgame.keySquares.map((sq) => ({
          orig: sq as Key,
          brush: 'green',
        }))
      : [];

  useEffect(() => {
    if (!boardRef.current) return;
    const cg = Chessground(boardRef.current, {
      fen: activeFen,
      movable: {
        free: false,
        dests: getLegalDests(activeFen) as Map<Key, Key[]>,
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
    cg.set({
      fen: activeFen,
      movable: {
        free: false,
        dests: getLegalDests(activeFen) as Map<Key, Key[]>,
      },
      drawable: {
        autoShapes: shapes,
      },
    });
  }, [activeFen, section, selectedEndgameIdx]);

  const querySyzygyTablebase = async () => {
    setTablebaseStatus('Querying 7-piece Syzygy Tablebase…');
    try {
      const res = await fetch(
        `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(endgame.fen)}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        category?: string;
        dtz?: number | null;
        moves?: Array<{ san: string; category: string }>;
      };
      const best = data.moves?.[0];
      setTablebaseStatus(
        `Syzygy: ${data.category ?? 'unknown'} (DTZ ${data.dtz ?? '?'})${
          best ? ` · Best: ${best.san} (${best.category})` : ''
        }`,
      );
    } catch (err) {
      setTablebaseStatus(`Tablebase lookup unavailable: ${String(err)}`);
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 lg:flex-row lg:items-start">
      <div className="relative aspect-square w-[min(92vw,520px)] overflow-hidden rounded-lg border border-slate-800 shadow-2xl">
        <div ref={boardRef} className="h-full w-full" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSection('openings')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              section === 'openings'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-700 text-slate-300'
            }`}
          >
            Openings Trainer &amp; ECO
          </button>
          <button
            type="button"
            onClick={() => setSection('endgames')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              section === 'endgames'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-700 text-slate-300'
            }`}
          >
            Endgame Lab &amp; Syzygy
          </button>
        </div>

        {section === 'openings' ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <h2 className="text-sm font-semibold text-white">
              ECO Opening Encyclopedia &amp; Repertoire
            </h2>
            <div className="mt-3 space-y-2">
              {ECO_OPENINGS.map((op, idx) => (
                <button
                  key={op.eco}
                  type="button"
                  onClick={() => setSelectedOpeningIdx(idx)}
                  className={`w-full rounded-lg border p-3 text-left text-xs ${
                    idx === selectedOpeningIdx
                      ? 'border-emerald-500/60 bg-emerald-950/30'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="font-semibold text-emerald-300">
                    {op.eco} · {op.name}
                  </div>
                  <div className="mt-1 text-slate-300">{op.plan}</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400">
                    {op.uciLine.join(' ')}
                  </div>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Selected: {opening.eco} {opening.name}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Endgame Curriculum &amp; Theory Guard
              </h2>
              <button
                type="button"
                onClick={querySyzygyTablebase}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                Check Syzygy Tablebase
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {ENDGAME_CURRICULUM.map((eg, idx) => (
                <button
                  key={eg.id}
                  type="button"
                  onClick={() => {
                    setSelectedEndgameIdx(idx);
                    setTablebaseStatus(null);
                  }}
                  className={`w-full rounded-lg border p-3 text-left text-xs ${
                    idx === selectedEndgameIdx
                      ? 'border-emerald-500/60 bg-emerald-950/30'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="font-semibold text-emerald-300">
                    {eg.title} ({eg.goal.toUpperCase()})
                  </div>
                  <div className="mt-1 text-slate-300">{eg.lessonNote}</div>
                </button>
              ))}
            </div>
            {tablebaseStatus && (
              <p className="mt-3 rounded-md border border-slate-800 bg-slate-950/70 p-2.5 text-xs text-amber-300">
                {tablebaseStatus}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
