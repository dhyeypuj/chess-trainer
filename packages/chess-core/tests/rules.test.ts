import { describe, expect, it } from 'vitest';
import {
  applyMove,
  getLegalDests,
  getPositionStatus,
  INITIAL_FEN,
  isPromotionMove,
  isValidStandardFen,
  validateFen,
} from '../src/index.js';

describe('Chess rules, FEN validation, and legal move engine', () => {
  it('computes 20 legal moves from INITIAL_FEN', () => {
    const dests = getLegalDests(INITIAL_FEN);
    let totalMoves = 0;
    for (const targets of dests.values()) {
      totalMoves += targets.length;
    }
    expect(totalMoves).toBe(20);
    expect(dests.get('e2')).toEqual(['e3', 'e4']);
    expect(dests.get('g1')).toEqual(['f3', 'h3']);
  });

  it('strictly validates 6-field standard FENs and rejects variants/malformed FENs', () => {
    expect(validateFen(INITIAL_FEN)).toEqual({ valid: true });
    expect(validateFen('')).toMatchObject({ valid: false });
    expect(
      validateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0')
    ).toMatchObject({ valid: false });
    expect(
      validateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 0')
    ).toMatchObject({ valid: false });
    expect(
      validateFen(
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR_w_KQkq_-_0_1'
      )
    ).toMatchObject({ valid: false });
    expect(
      validateFen(
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[Q] w KQkq - 0 1'
      )
    ).toMatchObject({ valid: false });
    expect(
      isValidStandardFen(
        'rnbqkbnr/pppppppp/8/8/8/8/PPPP~PPP/RNBQKBNR w KQkq - 0 1'
      )
    ).toBe(false);
    expect(isValidStandardFen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false);
    expect(getPositionStatus('invalid-fen')).toBeNull();
    expect(getLegalDests('invalid-fen').size).toBe(0);
  });

  it('normalizes castling from both king-target (g1/c1) and rook-target (h1/a1)', () => {
    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const dests = getLegalDests(castleFen);
    expect(dests.get('e1')).toContain('g1');
    expect(dests.get('e1')).toContain('h1');
    expect(dests.get('e1')).toContain('c1');
    expect(dests.get('e1')).toContain('a1');

    const viaKing = applyMove(castleFen, { from: 'e1', to: 'g1' });
    const viaRook = applyMove(castleFen, { from: 'e1', to: 'h1' });
    expect(viaKing).not.toBeNull();
    expect(viaRook).toEqual(viaKing);
    expect(viaRook?.to).toBe('g1');
    expect(viaRook?.uci).toBe('e1g1');
    expect(viaRook?.san).toBe('O-O');

    const queenside = applyMove(castleFen, { from: 'e1', to: 'a1' });
    expect(queenside?.to).toBe('c1');
    expect(queenside?.uci).toBe('e1c1');
    expect(queenside?.san).toBe('O-O-O');

    // Castling through check is illegal
    const throughCheckFen = '4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1';
    expect(applyMove(throughCheckFen, { from: 'e1', to: 'g1' })).toBeNull();
  });

  it('handles en passant and rejects pinned en passant captures', () => {
    const epFen = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
    const epMove = applyMove(epFen, { from: 'e5', to: 'd6' });
    expect(epMove).not.toBeNull();
    expect(epMove?.san).toBe('exd6');
    expect(epMove?.uci).toBe('e5d6');

    // Horizontal pin: White king a5, White pawn d5, Black pawn e5, Black rook h5
    const pinnedEpFen = '4k3/8/8/K2pP2r/8/8/8/8 w - e6 0 1';
    expect(applyMove(pinnedEpFen, { from: 'd5', to: 'e6' })).toBeNull();
  });

  it('handles promotions, underpromotions, and rejects illegal promotion probes', () => {
    const promoFen = '1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    expect(isPromotionMove(promoFen, 'a7', 'a8')).toBe(true);
    expect(isPromotionMove(promoFen, 'a7', 'b8')).toBe(true);
    expect(isPromotionMove(promoFen, 'a7', 'c8')).toBe(false);
    expect(isPromotionMove(promoFen, 'e1', 'e2')).toBe(false);

    // Missing promotion piece on backrank is rejected
    expect(applyMove(promoFen, { from: 'a7', to: 'a8' })).toBeNull();

    const queenPromo = applyMove(promoFen, {
      from: 'a7',
      to: 'a8',
      promotion: 'q',
    });
    expect(queenPromo?.san).toBe('a8=Q');
    expect(queenPromo?.uci).toBe('a7a8q');
    expect(queenPromo?.promotion).toBe('q');

    const knightUnderpromo = applyMove(promoFen, {
      from: 'a7',
      to: 'b8',
      promotion: 'n',
    });
    expect(knightUnderpromo?.san).toBe('axb8=N');
    expect(knightUnderpromo?.uci).toBe('a7b8n');
    expect(knightUnderpromo?.promotion).toBe('n');

    // Promotion specified on non-backrank move is rejected
    expect(
      applyMove(INITIAL_FEN, { from: 'e2', to: 'e4', promotion: 'q' })
    ).toBeNull();
  });

  it('detects check, checkmate, stalemate, insufficient material, and 50-move draw', () => {
    // Fool's mate
    let fen = INITIAL_FEN;
    fen = applyMove(fen, { from: 'f2', to: 'f3' })!.fen;
    fen = applyMove(fen, { from: 'e7', to: 'e5' })!.fen;
    fen = applyMove(fen, { from: 'g2', to: 'g4' })!.fen;
    const mateMove = applyMove(fen, { from: 'd8', to: 'h4' })!;
    expect(mateMove.san).toBe('Qh4#');
    expect(mateMove.inCheck).toBe(true);
    expect(mateMove.isCheckmate).toBe(true);
    expect(mateMove.isDraw).toBe(false);
    expect(getPositionStatus(mateMove.fen)).toEqual({
      inCheck: true,
      isCheckmate: true,
      isStalemate: false,
      isInsufficientMaterial: false,
      isFiftyMoveDraw: false,
      isDraw: false,
      isGameOver: true,
      turn: 'w',
    });

    // Stalemate
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(getPositionStatus(stalemateFen)).toEqual({
      inCheck: false,
      isCheckmate: false,
      isStalemate: true,
      isInsufficientMaterial: false,
      isFiftyMoveDraw: false,
      isDraw: true,
      isGameOver: true,
      turn: 'b',
    });

    // Insufficient material (K+N vs K)
    const insuffFen = '4k3/8/8/8/8/8/4N3/4K3 w - - 0 1';
    expect(getPositionStatus(insuffFen)).toMatchObject({
      isInsufficientMaterial: true,
      isDraw: true,
      isGameOver: true,
    });

    // 50-move draw (halfmove >= 100, not checkmate)
    const fiftyFen = '4k3/8/8/8/8/8/3Q4/4K3 w - - 100 60';
    expect(getPositionStatus(fiftyFen)).toMatchObject({
      isFiftyMoveDraw: true,
      isDraw: true,
      isGameOver: true,
    });
  });
});
