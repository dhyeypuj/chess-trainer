import { describe, expect, it } from 'vitest';
import {
  applyMove,
  buildUciCommand,
  calculateAcpl,
  CHESS_CORE_VERSION,
  cpToWinPct,
  createTree,
  formatWhiteScore,
  getLegalDests,
  getPositionStatus,
  INITIAL_FEN,
  isPromotionMove,
  isValidStandardFen,
  MATE_CP_CAP,
  normalizeEvalToWhite,
  parsePgn,
  parseUciLine,
  scoreToWhiteWinPct,
  serializePgn,
  validateFen,
  VariationTree,
  WIN_PCT_K,
} from '../src/index.js';

describe('chess-core public barrel & pure-TS isolation', () => {
  it('exports package version, standard initial FEN, and all core Phase 1 symbols', () => {
    expect(CHESS_CORE_VERSION).toBe('0.1.0');
    expect(INITIAL_FEN).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    );
    expect(typeof buildUciCommand.go).toBe('function');
    expect(typeof parseUciLine).toBe('function');
    expect(WIN_PCT_K).toBe(0.00368208);
    expect(MATE_CP_CAP).toBe(1000);
    expect(typeof cpToWinPct).toBe('function');
    expect(typeof normalizeEvalToWhite).toBe('function');
    expect(typeof scoreToWhiteWinPct).toBe('function');
    expect(typeof formatWhiteScore).toBe('function');
    expect(typeof calculateAcpl).toBe('function');
    expect(typeof validateFen).toBe('function');
    expect(typeof getLegalDests).toBe('function');
    expect(typeof isPromotionMove).toBe('function');
    expect(typeof applyMove).toBe('function');
    expect(typeof getPositionStatus).toBe('function');
    expect(typeof createTree).toBe('function');
    expect(VariationTree).toBeTypeOf('function');
    expect(typeof parsePgn).toBe('function');
    expect(typeof serializePgn).toBe('function');
  });

  it('runs without DOM globals (pure ES2023 domain)', () => {
    const g = globalThis as { window?: unknown; document?: unknown };
    expect(g.window).toBeUndefined();
    expect(g.document).toBeUndefined();
  });

  it('validates standard FENs using pure chessops logic', () => {
    expect(isValidStandardFen(INITIAL_FEN)).toBe(true);
    expect(
      isValidStandardFen(
        'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
      )
    ).toBe(true);
    expect(isValidStandardFen('')).toBe(false);
    expect(isValidStandardFen('not-a-valid-fen')).toBe(false);
    expect(isValidStandardFen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false);
  });
});
