import { useEffect, useRef, useState } from 'react';
import {
  generateRandomSquare,
  isLightSquare,
  PUBLIC_DOMAIN_STUDIES,
  shortestKnightDistance,
  type Square,
} from '@chess-trainer/chess-core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';

export function StudiesVisionHubView() {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);

  const [selectedStudyIdx, setSelectedStudyIdx] = useState(0);
  const [targetSquare, setTargetSquare] = useState<Square>(() => generateRandomSquare());
  const [visionScore, setVisionScore] = useState(0);
  const [visionFeedback, setVisionFeedback] = useState<string | null>(null);

  const study = PUBLIC_DOMAIN_STUDIES[selectedStudyIdx]!;

  useEffect(() => {
    if (!boardRef.current) return;
    const cg = Chessground(boardRef.current, {
      fen: study.fen,
      movable: { free: false },
    });
    cgRef.current = cg;
    return () => {
      cg.destroy();
      cgRef.current = null;
    };
  }, []);

  useEffect(() => {
    cgRef.current?.set({ fen: study.fen });
  }, [study]);

  const answerSquareColor = (guessLight: boolean) => {
    const actual = isLightSquare(targetSquare);
    if (guessLight === actual) {
      setVisionScore((s) => s + 1);
      setVisionFeedback(`Correct! ${targetSquare} is a ${actual ? 'light' : 'dark'} square.`);
    } else {
      setVisionFeedback(`Incorrect — ${targetSquare} is a ${actual ? 'light' : 'dark'} square.`);
    }
    setTargetSquare(generateRandomSquare());
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 lg:flex-row lg:items-start">
      <div className="relative aspect-square w-[min(92vw,520px)] overflow-hidden rounded-lg border border-slate-800 shadow-2xl">
        <div ref={boardRef} className="h-full w-full" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h2 className="text-sm font-semibold text-white">
            Public-Domain Chess Book &amp; Composition Studies
          </h2>
          <div className="mt-3 space-y-2">
            {PUBLIC_DOMAIN_STUDIES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedStudyIdx(idx)}
                className={`w-full rounded-lg border p-3 text-left text-xs ${
                  idx === selectedStudyIdx
                    ? 'border-emerald-500/60 bg-emerald-950/30'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="font-semibold text-emerald-300">
                  {s.title} — {s.author} ({s.year})
                </div>
                <div className="mt-1 text-slate-300">{s.notes}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              Board Vision &amp; Visualization Lab
            </h3>
            <span className="font-mono text-xs text-emerald-300">
              Score: {visionScore}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-300">
            Is <strong className="text-amber-300">{targetSquare}</strong> a light or dark square?
            (Knight distance from <span className="font-mono">b1</span>:{' '}
            {shortestKnightDistance('b1', targetSquare)} moves)
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => answerSquareColor(true)}
              className="rounded-md bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-white"
            >
              Light Square
            </button>
            <button
              type="button"
              onClick={() => answerSquareColor(false)}
              className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
            >
              Dark Square
            </button>
          </div>
          {visionFeedback && (
            <p className="mt-2 text-xs text-emerald-300">{visionFeedback}</p>
          )}
        </div>
      </div>
    </div>
  );
}
