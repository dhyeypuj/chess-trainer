import { describe, expect, it } from 'vitest';
import {
  clampElo,
  computeAdaptiveSearchParams,
  CONVERSION_DRILLS,
  explainMove,
  flipFenTurnForThreat,
  INITIAL_FEN,
  selectAdaptiveMove,
} from '../src/index.js';

describe('coach adaptive Elo & personas', () => {
  it('clamps Elo bounds cleanly', () => {
    expect(clampElo(200)).toBe(600);
    expect(clampElo(4500)).toBe(3000);
    expect(clampElo(1450)).toBe(1450);
  });

  it('uses UCI_LimitStrength for balanced >= 1320 and MultiPV softmax for lower Elo', () => {
    const balancedHigh = computeAdaptiveSearchParams(1800, 'balanced');
    expect(balancedHigh.useLimitStrength).toBe(true);
    expect(balancedHigh.uciElo).toBe(1800);

    const beginner = computeAdaptiveSearchParams(800, 'balanced');
    expect(beginner.useLimitStrength).toBe(false);
    expect(beginner.multiPv).toBe(5);
    expect(beginner.temperature).toBeGreaterThan(100);
  });

  it('filters mate-in-1 blunders above 1000 Elo when a safe move exists', () => {
    const picked = selectAdaptiveMove(
      [
        { uci: 'e2e4', cp: 30, mate: null },
        { uci: 'g2g4', cp: null, mate: -1 },
      ],
      1200,
      'balanced',
      () => 0.99,
    );
    expect(picked?.uci).toBe('e2e4');
  });
});

describe('flipFenTurnForThreat', () => {
  it('inverts active turn on normal positions and clears en-passant', () => {
    const flipped = flipFenTurnForThreat(INITIAL_FEN);
    expect(flipped).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1',
    );
  });

  it('returns null when the side to move is in check (safety guard)', () => {
    // Black king on e8 in check from White queen on e2
    const inCheckFen = '4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1';
    expect(flipFenTurnForThreat(inCheckFen)).toBeNull();
  });

  it('returns null for invalid FENs', () => {
    expect(flipFenTurnForThreat('invalid-fen')).toBeNull();
  });
});

describe('explainMove', () => {
  it('detects fork motifs and generates 3-tier hints', () => {
    // White knight on d5 forks Black king on e7? Let's use Nc7+ forking Ka8 and Qe8? Even simpler: Nf7+ or Nc7+ forking Ka8 and Ra6/Qd8
    // White knight on b5 -> c7+ forks Black king on e8 and rook on a8!
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    const explanation = explainMove(fen, 'b5c7', ['b5c7', 'e8d8', 'c7a8']);
    expect(explanation.motifs).toContain('check');
    expect(explanation.motifs).toContain('fork');
    expect(explanation.tier2FromSquare).toBe('b5');
    expect(explanation.summary).toContain('Nc7+');
  });

  it('provides curated winning position conversion drills', () => {
    expect(CONVERSION_DRILLS.length).toBeGreaterThanOrEqual(3);
  });
});
