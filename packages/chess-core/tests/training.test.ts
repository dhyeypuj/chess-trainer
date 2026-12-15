import { describe, expect, it } from 'vitest';
import {
  computeWoodpeckerCycleStats,
  createInitialSrsCard,
  detectOpeningFromMoves,
  ENDGAME_CURRICULUM,
  evaluateTablebaseGuard,
  isLightSquare,
  isSrsCardDue,
  PUBLIC_DOMAIN_STUDIES,
  scheduleSrsReview,
  shortestKnightDistance,
} from '../src/index.js';

describe('Phase 4 training core modules', () => {
  it('schedules SM-2 SRS intervals and resets on failure', () => {
    const now = 1_700_000_000_000;
    const card = createInitialSrsCard(now);
    expect(isSrsCardDue(card, now)).toBe(true);

    const r1 = scheduleSrsReview(card, 4, now);
    expect(r1.intervalDays).toBe(1);
    expect(r1.repetitions).toBe(1);

    const r2 = scheduleSrsReview(r1, 5, now);
    expect(r2.intervalDays).toBe(6);

    const failed = scheduleSrsReview(r2, 1, now);
    expect(failed.repetitions).toBe(0);
    expect(failed.lapses).toBe(1);
  });

  it('computes Woodpecker cycle stats and bottleneck puzzles', () => {
    const stats = computeWoodpeckerCycleStats(
      [
        { puzzleId: 'p1', solved: true, timeMs: 5000 },
        { puzzleId: 'p2', solved: false, timeMs: 40000 },
      ],
      90,
      15,
    );
    expect(stats.accuracyPct).toBe(50);
    expect(stats.passedTarget).toBe(false);
    expect(stats.bottleneckPuzzleIds).toEqual(['p2']);
  });

  it('detects ECO openings and evaluates endgame Theory Guard', () => {
    const opening = detectOpeningFromMoves(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']);
    expect(opening?.eco).toBe('C50');
    expect(ENDGAME_CURRICULUM.length).toBeGreaterThanOrEqual(4);
    expect(evaluateTablebaseGuard('win', 'draw').flipped).toBe(true);
    expect(evaluateTablebaseGuard('win', 'loss').flipped).toBe(false);
  });

  it('includes public-domain studies and board vision geometry', () => {
    expect(PUBLIC_DOMAIN_STUDIES.length).toBeGreaterThanOrEqual(3);
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(shortestKnightDistance('b1', 'c3')).toBe(1);
    expect(shortestKnightDistance('a1', 'h8')).toBe(6);
  });
});
