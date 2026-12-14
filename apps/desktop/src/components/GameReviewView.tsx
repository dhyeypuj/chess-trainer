import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMove,
  calculateGameAccuracy,
  classifyMove,
  detectGamePhase,
  detectImpulseBlunder,
  estimatePerformanceRating,
  explainMove,
  getLegalDests,
  INITIAL_FEN,
  parseClockMs,
  parsePgn,
  type MoveClassification,
  type Square,
} from '@chess-trainer/chess-core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { WasmUciAdapter, type EngineEvalEvent } from '../engine';

interface ReviewPly {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  whiteWinPct: number;
  winPctLoss: number;
  classification: MoveClassification;
  bestMoveUci: string | null;
  pv: string[];
  explanation: string;
  phase: 'opening' | 'middlegame' | 'endgame';
  clockMs: number | null;
  timeSpentMs: number | null;
  impulseBlunder: boolean;
}

interface GameSummaryItem {
  id: string;
  white: string;
  black: string;
  source: string;
  pgn: string;
}

const BADGE_STYLES: Record<MoveClassification, string> = {
  brilliant: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  great: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  best: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  excellent: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30',
  good: 'bg-lime-500/15 text-lime-200 border-lime-500/30',
  book: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  inaccuracy: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  mistake: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  blunder: 'bg-rose-500/25 text-rose-300 border-rose-500/50',
  miss: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40',
};

const BADGE_LABELS: Record<MoveClassification, string> = {
  brilliant: '!! Brilliant',
  great: '! Great',
  best: '★ Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: '?! Inaccuracy',
  mistake: '? Mistake',
  blunder: '?? Blunder',
  miss: '✕ Miss',
};

const SAMPLE_REVIEW_PGN = `[Event "Sample Game Review"]
[White "Player"]
[Black "Opponent"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 1-0`;

export function GameReviewView() {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);

  const [pgnInput, setPgnInput] = useState(SAMPLE_REVIEW_PGN);
  const [username, setUsername] = useState('');
  const [gamesList, setGamesList] = useState<GameSummaryItem[]>([]);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [nativeEngines, setNativeEngines] = useState<string[]>([]);

  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [plies, setPlies] = useState<ReviewPly[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [retryMode, setRetryMode] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  const currentFen =
    selectedIndex >= 0 && plies[selectedIndex]
      ? plies[selectedIndex]!.fenAfter
      : INITIAL_FEN;

  const selectedPly = selectedIndex >= 0 ? plies[selectedIndex] ?? null : null;

  const whiteAccuracy = useMemo(() => {
    const losses = plies.filter((_, idx) => idx % 2 === 0).map((p) => p.winPctLoss);
    return calculateGameAccuracy(losses);
  }, [plies]);

  const blackAccuracy = useMemo(() => {
    const losses = plies.filter((_, idx) => idx % 2 === 1).map((p) => p.winPctLoss);
    return calculateGameAccuracy(losses);
  }, [plies]);

  const criticalIndices = useMemo(
    () =>
      plies
        .map((p, i) => ({ p, i }))
        .filter(
          ({ p }) =>
            p.classification === 'blunder' ||
            p.classification === 'mistake' ||
            p.classification === 'miss' ||
            p.classification === 'brilliant',
        )
        .map(({ i }) => i),
    [plies],
  );

  const shapes = useMemo<DrawShape[]>(() => {
    if (!selectedPly || retryMode || !selectedPly.bestMoveUci) return [];
    const best = selectedPly.bestMoveUci;
    if (best.length < 4) return [];
    return [
      {
        orig: best.slice(0, 2) as Key,
        dest: best.slice(2, 4) as Key,
        brush: 'green',
      },
    ];
  }, [selectedPly, retryMode]);

  useEffect(() => {
    if (!boardRef.current) return;
    const cg = Chessground(boardRef.current, {
      fen: currentFen,
      movable: {
        free: false,
        dests: new Map(),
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
    const retryFen =
      retryMode && selectedPly ? selectedPly.fenBefore : currentFen;
    const turnColor = retryFen.split(' ')[1] === 'b' ? 'black' : 'white';

    cg.set({
      fen: retryFen,
      turnColor,
      movable: {
        free: false,
        color: retryMode ? turnColor : undefined,
        dests: retryMode ? (getLegalDests(retryFen) as Map<Key, Key[]>) : new Map(),
        events: {
          after: (orig: Key, dest: Key) => {
            if (!retryMode || !selectedPly) return;
            const uci = `${orig}${dest}`;
            if (selectedPly.bestMoveUci?.startsWith(uci)) {
              setRetryFeedback('Great! You found the top engine move.');
              setRetryMode(false);
            } else {
              const applied = applyMove(selectedPly.fenBefore, {
                from: orig as Square,
                to: dest as Square,
              });
              setRetryFeedback(
                `${applied?.san ?? uci} is not the best move — try again or click Show Solution.`,
              );
            }
          },
        },
      },
      drawable: {
        autoShapes: shapes,
      },
    });
  }, [currentFen, retryMode, selectedPly, shapes]);

  const handleDiscoverStockfish = async () => {
    try {
      const tauriInvoke = (
        window as unknown as {
          __TAURI_INTERNALS__?: {
            invoke?: <T>(cmd: string, args?: unknown) => Promise<T>;
          };
        }
      ).__TAURI_INTERNALS__?.invoke;

      if (tauriInvoke) {
        const found = await tauriInvoke<string[]>('discover_stockfish');
        setNativeEngines(found);
        setImportStatus(
          found.length > 0
            ? `Found ${found.length} native Stockfish binary(s).`
            : 'No local stockfish.exe found; using Stockfish WASM.',
        );
      } else {
        setImportStatus('Running in browser preview; using Stockfish WASM.');
      }
    } catch (err) {
      setImportStatus(`Discovery error: ${String(err)}`);
    }
  };

  const handleFetchChessCom = async () => {
    const user = username.trim().toLowerCase();
    if (!user) return;
    setImportStatus(`Fetching Chess.com games for ${user}…`);
    try {
      const res = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { archives?: string[] };
      const latestUrl = data.archives?.[data.archives.length - 1];
      if (!latestUrl) {
        setImportStatus('No Chess.com archives found.');
        return;
      }
      const gamesRes = await fetch(latestUrl);
      const gamesData = (await gamesRes.json()) as {
        games?: Array<{
          url: string;
          pgn?: string;
          rules?: string;
          white: { username: string };
          black: { username: string };
        }>;
      };
      const items = (gamesData.games ?? [])
        .filter((g) => g.rules === 'chess' && g.pgn)
        .slice(-15)
        .reverse()
        .map((g) => ({
          id: g.url,
          white: g.white.username,
          black: g.black.username,
          source: 'Chess.com',
          pgn: g.pgn!,
        }));
      setGamesList(items);
      setImportStatus(`Loaded ${items.length} recent Chess.com games.`);
    } catch (err) {
      setImportStatus(`Chess.com fetch failed: ${String(err)}`);
    }
  };

  const handleFetchLichess = async () => {
    const user = username.trim();
    if (!user) return;
    setImportStatus(`Fetching Lichess games for ${user}…`);
    try {
      const res = await fetch(
        `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=15&pgnInJson=true&clocks=true&opening=true`,
        { headers: { Accept: 'application/x-ndjson' } },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const items: GameSummaryItem[] = [];
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        const g = JSON.parse(line) as {
          id: string;
          variant?: string;
          pgn?: string;
          players: {
            white: { user?: { name?: string } };
            black: { user?: { name?: string } };
          };
        };
        if (g.variant !== 'standard' || !g.pgn) continue;
        items.push({
          id: g.id,
          white: g.players.white.user?.name ?? 'White',
          black: g.players.black.user?.name ?? 'Black',
          source: 'Lichess',
          pgn: g.pgn,
        });
      }
      setGamesList(items);
      setImportStatus(`Loaded ${items.length} recent Lichess games.`);
    } catch (err) {
      setImportStatus(`Lichess fetch failed: ${String(err)}`);
    }
  };

  const runFullReview = async () => {
    setAnalyzing(true);
    setPlies([]);
    setSelectedIndex(-1);
    setRetryMode(false);
    setRetryFeedback(null);

    try {
      const parsed = parsePgn(pgnInput);
      const tree = parsed.tree;
      const mainline: Array<{
        san: string;
        uci: string;
        fenBefore: string;
        fenAfter: string;
        comment: string;
      }> = [];

      let curFen = tree.initialFen;
      for (const node of tree.getMainline()) {
        mainline.push({
          san: node.san,
          uci: node.uci,
          fenBefore: curFen,
          fenAfter: node.fen,
          comment: node.comment ?? '',
        });
        curFen = node.fen;
      }

      if (mainline.length === 0) {
        setImportStatus('No moves found in PGN.');
        setAnalyzing(false);
        return;
      }

      setProgress({ done: 0, total: mainline.length });
      const adapter = new WasmUciAdapter();
      await adapter.init();

      const evalPosition = (fen: string, seq: number): Promise<EngineEvalEvent | null> =>
        new Promise((resolve) => {
          let latest: EngineEvalEvent | null = null;
          const u1 = adapter.onUpdate((ev) => {
            if (ev.searchId === seq) latest = ev;
          });
          const u2 = adapter.onComplete((ev) => {
            if (ev.searchId !== seq) return;
            u1();
            u2();
            resolve(latest);
          });
          adapter.analyze({ fen, searchId: seq, depth: 12, movetime: 220, multiPv: 2 });
        });

      const reviewed: ReviewPly[] = [];
      let prevWhiteClock: number | null = null;
      let prevBlackClock: number | null = null;
      let prevOpponentBlunder = false;
      let seq = 1;

      for (let i = 0; i < mainline.length; i++) {
        const m = mainline[i]!;
        const isWhiteMove = i % 2 === 0;
        const beforeEv = await evalPosition(m.fenBefore, seq++);
        const afterEv = await evalPosition(m.fenAfter, seq++);

        const pv1 = beforeEv?.lines[0];
        const pv2 = beforeEv?.lines[1];
        const afterLine = afterEv?.lines[0];

        const beforeWhitePct = pv1?.whiteWinPct ?? 50;
        const afterWhitePct = afterLine?.whiteWinPct ?? beforeWhitePct;

        const winBefore = isWhiteMove ? beforeWhitePct : 100 - beforeWhitePct;
        const winAfter = isWhiteMove ? afterWhitePct : 100 - afterWhitePct;
        const winPctLoss = Math.max(0, winBefore - winAfter);

        const pv1MoverPct = pv1
          ? isWhiteMove
            ? pv1.whiteWinPct
            : 100 - pv1.whiteWinPct
          : undefined;
        const pv2MoverPct = pv2
          ? isWhiteMove
            ? pv2.whiteWinPct
            : 100 - pv2.whiteWinPct
          : undefined;

        const classification = classifyMove({
          winBefore,
          winAfter,
          playedUci: m.uci,
          pv1Uci: pv1?.pv[0],
          pv1WinPct: pv1MoverPct,
          pv2WinPct: pv2MoverPct,
          isBook: i < 6,
          prevOpponentBlunder,
        });

        prevOpponentBlunder = classification === 'blunder';

        const clockMs = parseClockMs(m.comment);
        const prevClk = isWhiteMove ? prevWhiteClock : prevBlackClock;
        const timeSpentMs =
          clockMs !== null && prevClk !== null ? Math.max(0, prevClk - clockMs) : null;
        if (clockMs !== null) {
          if (isWhiteMove) prevWhiteClock = clockMs;
          else prevBlackClock = clockMs;
        }

        const bestMoveUci = pv1?.pv[0] ?? null;
        const exp = explainMove(
          m.fenBefore,
          bestMoveUci ?? m.uci,
          pv1?.pv ?? [],
        );

        reviewed.push({
          ply: i + 1,
          san: m.san,
          uci: m.uci,
          fenBefore: m.fenBefore,
          fenAfter: m.fenAfter,
          whiteWinPct: afterWhitePct,
          winPctLoss,
          classification,
          bestMoveUci,
          pv: pv1?.pv ?? [],
          explanation: exp.summary,
          phase: detectGamePhase(m.fenBefore, i + 1),
          clockMs,
          timeSpentMs,
          impulseBlunder: detectImpulseBlunder(classification, timeSpentMs, clockMs),
        });
        setProgress({ done: i + 1, total: mainline.length });
      }

      adapter.dispose();
      setPlies(reviewed);
      setSelectedIndex(reviewed.length - 1);
    } catch (err) {
      setImportStatus(`Review error: ${String(err)}`);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-5 lg:flex-row lg:items-start">
      <div className="flex flex-col items-center gap-3">
        <div className="relative aspect-square w-[min(92vw,520px)] overflow-hidden rounded-lg border border-slate-800 shadow-2xl">
          <div ref={boardRef} className="h-full w-full" />
        </div>

        {plies.length > 0 && (
          <div className="w-full rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
              <span>Win% Timeline (Click to jump)</span>
              <span>
                Est. Perf: W {estimatePerformanceRating(whiteAccuracy)} / B{' '}
                {estimatePerformanceRating(blackAccuracy)}
              </span>
            </div>
            <svg viewBox="0 0 400 70" className="h-16 w-full rounded bg-slate-950">
              <line x1="0" y1="35" x2="400" y2="35" stroke="#334155" strokeWidth="1" />
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2"
                points={plies
                  .map((p, idx) => {
                    const x = (idx / Math.max(1, plies.length - 1)) * 400;
                    const y = 70 - (p.whiteWinPct / 100) * 70;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />
              {plies.map((p, idx) => {
                const x = (idx / Math.max(1, plies.length - 1)) * 400;
                const y = 70 - (p.whiteWinPct / 100) * 70;
                return (
                  <circle
                    key={p.ply}
                    cx={x}
                    cy={y}
                    r={idx === selectedIndex ? 4 : 2.5}
                    className="cursor-pointer"
                    fill={
                      p.classification === 'blunder'
                        ? '#f43f5e'
                        : p.classification === 'mistake'
                          ? '#fb923c'
                          : '#34d399'
                    }
                    onClick={() => {
                      setSelectedIndex(idx);
                      setRetryMode(false);
                      setRetryFeedback(null);
                    }}
                  />
                );
              })}
            </svg>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Chess.com / Lichess Importer &amp; Game Review
            </h2>
            <button
              type="button"
              onClick={handleDiscoverStockfish}
              className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              Scan Native Stockfish
            </button>
          </div>

          {nativeEngines.length > 0 && (
            <div className="mt-2 text-xs text-emerald-300">
              Detected: {nativeEngines.join(', ')}
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Chess.com or Lichess username"
              className="min-w-[200px] flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={handleFetchChessCom}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Fetch Chess.com
            </button>
            <button
              type="button"
              onClick={handleFetchLichess}
              className="rounded-md border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Fetch Lichess
            </button>
          </div>

          {importStatus && (
            <p className="mt-2 text-xs text-slate-400">{importStatus}</p>
          )}

          {gamesList.length > 0 && (
            <div className="mt-3 max-h-32 space-y-1 overflow-y-auto rounded-md border border-slate-800 bg-slate-950/70 p-2">
              {gamesList.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setPgnInput(g.pgn)}
                  className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs text-slate-300 hover:bg-slate-800"
                >
                  <span>
                    {g.white} vs {g.black}
                  </span>
                  <span className="text-[11px] text-slate-500">{g.source}</span>
                </button>
              ))}
            </div>
          )}

          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            rows={4}
            className="mt-3 w-full rounded-md border border-slate-700 bg-slate-950 p-2.5 font-mono text-xs text-slate-200"
          />

          <div className="mt-3 flex items-center justify-between">
            <button
              type="button"
              disabled={analyzing}
              onClick={runFullReview}
              data-testid="run-game-review-btn"
              className="rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {analyzing
                ? `Reviewing (${progress.done}/${progress.total})…`
                : 'Run Game Review'}
            </button>

            {plies.length > 0 && (
              <div className="flex gap-4 text-xs font-semibold">
                <span className="text-emerald-300">White: {whiteAccuracy}%</span>
                <span className="text-sky-300">Black: {blackAccuracy}%</span>
              </div>
            )}
          </div>
        </div>

        {selectedPly && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-white">
                  {Math.ceil(selectedPly.ply / 2)}.
                  {selectedPly.ply % 2 === 0 ? '.. ' : ' '}
                  {selectedPly.san}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    BADGE_STYLES[selectedPly.classification]
                  }`}
                >
                  {BADGE_LABELS[selectedPly.classification]}
                </span>
                {selectedPly.impulseBlunder && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                    Impulse Blunder
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                {criticalIndices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next =
                        criticalIndices.find((idx) => idx > selectedIndex) ??
                        criticalIndices[0]!;
                      setSelectedIndex(next);
                      setRetryMode(true);
                      setRetryFeedback(null);
                    }}
                    className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-500/25"
                  >
                    Next Critical Moment
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRetryMode((r) => !r);
                    setRetryFeedback(null);
                  }}
                  className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-500/25"
                >
                  {retryMode ? 'Show Solution' : 'Retry Move'}
                </button>
              </div>
            </div>

            {retryFeedback && (
              <p className="mt-2 text-xs text-amber-300">{retryFeedback}</p>
            )}

            {!retryMode && (
              <p className="mt-2 text-xs text-slate-300">
                {selectedPly.explanation}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
