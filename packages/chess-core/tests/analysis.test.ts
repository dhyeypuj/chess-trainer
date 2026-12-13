import { describe, expect, it } from 'vitest';
import {
  calculateAcpl,
  cpToWinPct,
  formatWhiteScore,
  MATE_CP_CAP,
  normalizeEvalToWhite,
  scoreToWhiteWinPct,
  WIN_PCT_K,
} from '../src/index.js';

describe('Win% conversion and perspective normalization', () => {
  it('exposes exact calibration constants', () => {
    expect(WIN_PCT_K).toBe(0.00368208);
    expect(MATE_CP_CAP).toBe(1000);
  });

  it('computes cpToWinPct accurately with symmetry and [0, 100] clamping', () => {
    expect(cpToWinPct(0)).toBe(50);

    const plus100 = cpToWinPct(100);
    const minus100 = cpToWinPct(-100);
    expect(plus100).toBeCloseTo(59.1, 1);
    expect(plus100 + minus100).toBeCloseTo(100, 10);

    expect(cpToWinPct(400)).toBeGreaterThan(cpToWinPct(100));
    expect(cpToWinPct(10000)).toBeLessThanOrEqual(100);
    expect(cpToWinPct(-10000)).toBeGreaterThanOrEqual(0);
    expect(cpToWinPct(Number.POSITIVE_INFINITY)).toBe(100);
    expect(cpToWinPct(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(cpToWinPct(Number.NaN)).toBe(50);
  });

  it('normalizes cp, mate, bounds, WDL, and -0 to White perspective', () => {
    expect(
      normalizeEvalToWhite(
        { type: 'cp', value: 45, bound: 'lowerbound' },
        'w',
        { win: 400, draw: 500, loss: 100 }
      )
    ).toEqual({
      whiteCp: 45,
      bound: 'lowerbound',
      wdl: { win: 400, draw: 500, loss: 100 },
    });

    expect(
      normalizeEvalToWhite(
        { type: 'cp', value: -120, bound: 'lowerbound' },
        'b',
        { win: 120, draw: 330, loss: 550 }
      )
    ).toEqual({
      whiteCp: 120,
      bound: 'upperbound',
      wdl: { win: 550, draw: 330, loss: 120 },
    });

    const zeroFromBlack = normalizeEvalToWhite({ type: 'cp', value: 0 }, 'b');
    expect(Object.is(zeroFromBlack.whiteCp, 0)).toBe(true);

    expect(normalizeEvalToWhite({ type: 'mate', value: 2 }, 'b')).toEqual({
      whiteMate: -2,
    });
  });

  it('computes monotonic mate Win% and resolves mate 0 via sideToMove', () => {
    const m1 = scoreToWhiteWinPct({ type: 'mate', value: 1 }, 'w');
    const m2 = scoreToWhiteWinPct({ type: 'mate', value: 2 }, 'w');
    const m10 = scoreToWhiteWinPct({ type: 'mate', value: 10 }, 'w');
    expect(m1).toBe(100);
    expect(m1).toBeGreaterThan(m2);
    expect(m2).toBeGreaterThan(m10);
    expect(m10).toBeGreaterThan(99);

    const negM1 = scoreToWhiteWinPct({ type: 'mate', value: 1 }, 'b');
    const negM2 = scoreToWhiteWinPct({ type: 'mate', value: 2 }, 'b');
    const negM10 = scoreToWhiteWinPct({ type: 'mate', value: 10 }, 'b');
    expect(negM1).toBe(0);
    expect(negM1).toBeLessThan(negM2);
    expect(negM2).toBeLessThan(negM10);
    expect(negM10).toBeLessThan(1);

    // mate 0 means sideToMove is currently checkmated
    expect(scoreToWhiteWinPct({ type: 'mate', value: 0 }, 'w')).toBe(0);
    expect(scoreToWhiteWinPct({ type: 'mate', value: 0 }, 'b')).toBe(100);
  });

  it('formats White-normalized cp and mate scores cleanly', () => {
    expect(formatWhiteScore({ type: 'cp', value: 45 }, 'w')).toBe('+0.45');
    expect(formatWhiteScore({ type: 'cp', value: 120 }, 'b')).toBe('-1.20');
    expect(formatWhiteScore({ type: 'cp', value: 0 }, 'b')).toBe('0.00');
    expect(formatWhiteScore({ type: 'cp', value: -0 }, 'w')).toBe('0.00');
    expect(formatWhiteScore({ type: 'mate', value: 3 }, 'w')).toBe('M3');
    expect(formatWhiteScore({ type: 'mate', value: 2 }, 'b')).toBe('-M2');
    expect(formatWhiteScore({ type: 'mate', value: -4 }, 'b')).toBe('M4');
    expect(formatWhiteScore({ type: 'mate', value: 0 }, 'w')).toBe('-M0');
    expect(formatWhiteScore({ type: 'mate', value: 0 }, 'b')).toBe('M0');
  });
});

describe('ACPL calculation', () => {
  it('returns zero ACPL safely on empty input or missing side plies', () => {
    expect(calculateAcpl([])).toEqual({
      perPlyLoss: [],
      whiteAcpl: 0,
      blackAcpl: 0,
    });

    const whiteOnly = calculateAcpl([
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: 50,
        evalAfterWhiteCpOrMate: 20,
      },
    ]);
    expect(whiteOnly).toEqual({
      perPlyLoss: [30],
      whiteAcpl: 30,
      blackAcpl: 0,
    });
  });

  it('clamps negative losses to zero and computes separate White/Black averages', () => {
    const res = calculateAcpl([
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: 20,
        evalAfterWhiteCpOrMate: 40, // improved for White -> 0 loss
      },
      {
        sideToMove: 'b',
        evalBeforeWhiteCpOrMate: 40,
        evalAfterWhiteCpOrMate: 100, // worsened for Black -> 60 loss
      },
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: 100,
        evalAfterWhiteCpOrMate: 40, // worsened for White -> 60 loss
      },
      {
        sideToMove: 'b',
        evalBeforeWhiteCpOrMate: 40,
        evalAfterWhiteCpOrMate: 10, // improved for Black -> 0 loss
      },
    ]);
    expect(res.perPlyLoss).toEqual([0, 60, 60, 0]);
    expect(res.whiteAcpl).toBe(30);
    expect(res.blackAcpl).toBe(30);
  });

  it('applies finite MATE_CP_CAP to both cp and mate evaluations', () => {
    const res = calculateAcpl([
      // Transitioning from +1500 cp to mate-in-1 must be 0 loss (both clamped at 1000)
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: { type: 'cp', value: 1500 },
        evalAfterWhiteCpOrMate: { type: 'mate', value: 1 },
      },
      // Losing mate-in-2 to +200 cp -> 1000 - 200 = 800 loss
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: { type: 'mate', value: 2 },
        evalAfterWhiteCpOrMate: { type: 'cp', value: 200 },
      },
      // White delivers checkmate (mate 0 with Black mated) from +900 -> 0 loss
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: { type: 'cp', value: 900 },
        evalAfterWhiteCpOrMate: { type: 'mate', value: 0 },
      },
    ]);

    expect(res.perPlyLoss).toEqual([0, 800, 0]);
    expect(Number.isFinite(res.whiteAcpl)).toBe(true);
    expect(res.whiteAcpl).toBeCloseTo(800 / 3, 6);
    expect(res.blackAcpl).toBe(0);
  });

  it('guards NaN mate values safely to 0 cp instead of mate-0 fallback', () => {
    const res = calculateAcpl([
      {
        sideToMove: 'w',
        evalBeforeWhiteCpOrMate: { type: 'mate', value: Number.NaN },
        evalAfterWhiteCpOrMate: 0,
      },
      {
        sideToMove: 'b',
        evalBeforeWhiteCpOrMate: 0,
        evalAfterWhiteCpOrMate: { type: 'mate', value: Number.NaN },
      },
    ]);
    expect(res).toEqual({
      perPlyLoss: [0, 0],
      whiteAcpl: 0,
      blackAcpl: 0,
    });
  });
});
