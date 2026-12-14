import { describe, expect, it } from 'vitest';
import {
  calculateGameAccuracy,
  classifyMove,
  detectGamePhase,
  detectImpulseBlunder,
  estimatePerformanceRating,
  INITIAL_FEN,
  parseClockMs,
} from '../src/index.js';

describe('Game Review classifier & stats', () => {
  it('classifies standard move tiers and special badges', () => {
    expect(classifyMove({ winBefore: 55, winAfter: 55, playedUci: 'e2e4', pv1Uci: 'e2e4' })).toBe('best');
    expect(classifyMove({ winBefore: 55, winAfter: 54, playedUci: 'e2e4', pv1Uci: 'e2e4', isSacrifice: true })).toBe('brilliant');
    expect(classifyMove({ winBefore: 60, winAfter: 60, playedUci: 'd2d4', pv1Uci: 'd2d4', pv1WinPct: 60, pv2WinPct: 40 })).toBe('great');
    expect(classifyMove({ winBefore: 55, winAfter: 48, playedUci: 'a2a3' })).toBe('inaccuracy');
    expect(classifyMove({ winBefore: 55, winAfter: 40, playedUci: 'a2a3' })).toBe('mistake');
    expect(classifyMove({ winBefore: 55, winAfter: 30, playedUci: 'a2a3' })).toBe('blunder');
    expect(classifyMove({ winBefore: 75, winAfter: 50, playedUci: 'a2a3', prevOpponentBlunder: true })).toBe('miss');
    expect(classifyMove({ winBefore: 52, winAfter: 52, playedUci: 'e2e4', isBook: true })).toBe('book');
  });

  it('computes game accuracy and performance rating', () => {
    expect(calculateGameAccuracy([0, 0, 1, 2])).toBeGreaterThan(95);
    expect(calculateGameAccuracy([25, 30])).toBeLessThan(40);
    expect(estimatePerformanceRating(90, 1500)).toBeGreaterThan(1700);
  });

  it('detects game phases and parses [%clk] + impulse blunders', () => {
    expect(detectGamePhase(INITIAL_FEN, 2)).toBe('opening');
    expect(detectGamePhase('4k3/8/8/8/8/8/4R3/4K3 w - - 0 40', 80)).toBe('endgame');
    expect(parseClockMs('good move [%clk 0:09:45]')).toBe(585_000);
    expect(parseClockMs('[%clk 04:12]')).toBe(252_000);
    expect(detectImpulseBlunder('blunder', 2100, 300_000)).toBe(true);
    expect(detectImpulseBlunder('blunder', 2100, 15_000)).toBe(false);
  });
});
