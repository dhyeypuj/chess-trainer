export const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const AFTER_E4_FEN_PREFIX =
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq';

export const AFTER_E4_E5_FEN_PREFIX =
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq';

export const AFTER_E4_E5_NF3_FEN =
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';

export const AFTER_E4_E5_NF3_NC6_FEN =
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

export const AFTER_G1_F3_FEN =
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1';

// Scholar's Mate
export const SCHOLAR_PRE_MATE_FEN =
  'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
export const SCHOLAR_MATE_FEN =
  'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4';

// Fool's Mate
export const FOOL_PRE_MATE_FEN =
  'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
export const FOOL_MATE_FEN =
  'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

// Castling
export const CASTLING_BOTH_FEN =
  'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 4 8';
export const AFTER_WHITE_OO_FEN =
  'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R4RK1 b kq - 5 8';
export const AFTER_WHITE_OOO_FEN =
  'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/2KR3R b kq - 5 8';
export const CASTLING_BLOCKED_THROUGH_CHECK_FEN =
  'r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1';

// En Passant
export const EN_PASSANT_LEGAL_FEN =
  'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
export const EN_PASSANT_AFTER_EXD6_FEN =
  'rnbqkbnr/ppp1pppp/3P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3';
export const EN_PASSANT_PINNED_FEN =
  '4k3/8/8/K2pP2r/8/8/8/8 w - d6 0 1';

// Promotion & Underpromotion
export const PROMO_CHOICE_FEN = '5r1k/4P3/8/8/8/8/8/4K3 w - - 0 1';
export const WINNING_PROMO_FEN = '8/4P2k/8/8/8/8/4P3/4K3 w - - 0 1';
export const BLACK_PROMO_FEN = '4k3/8/8/8/8/8/4p3/5RK1 b - - 0 1';
export const UNDERPROMO_KNIGHT_MATE_FEN = '6bb/5Ppk/6pp/8/8/8/8/6K1 w - - 0 1';
export const UNDERPROMO_CAPTURE_KNIGHT_MATE_FEN =
  '5rnb/4P1pk/6pp/8/8/8/8/6K1 w - - 0 1';
export const UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN =
  '8/4P2p/5K1k/8/8/8/8/8 w - - 0 1';
export const UNDERPROMO_BISHOP_MATE_FEN =
  '8/3P4/p7/k2N4/2K5/1P6/8/8 w - - 0 1';

// Check, Stalemate, and Draw States
export const BLACK_IN_CHECK_FEN =
  'rnbqkbnr/ppp1pppp/8/1B1p4/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2';
export const PRE_STALEMATE_FEN = '7k/5Q2/8/5K2/8/8/8/8 w - - 0 1';
export const STALEMATE_FEN = '7k/8/6Q1/5K2/8/8/8/8 b - - 1 1';
export const INSUFF_K_VS_K_FEN = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
export const INSUFF_KN_VS_K_FEN = '4k3/8/8/8/8/8/8/4K1N1 w - - 0 1';
export const INSUFF_KB_VS_K_FEN = '4k3/8/8/8/8/8/8/4K1B1 w - - 0 1';
export const PRE_INSUFF_CAPTURE_FEN = '8/8/8/8/8/2k5/B7/Kn6 w - - 0 1';
export const AFTER_INSUFF_CAPTURE_FEN = '8/8/8/8/8/2k5/B7/1K6 b - - 0 1';

// Asymmetric & Black-to-Move Evaluation Normalization FENs
export const BLACK_TO_MOVE_BLACK_WINNING_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1';
export const BLACK_TO_MOVE_WHITE_WINNING_FEN =
  'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
export const WHITE_MATE_IN_2_FEN = '2r3k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1';
export const BLACK_TO_MOVE_WHITE_M1_FEN = '7k/5Q2/p5K1/8/8/8/8/8 b - - 0 1';
export const BLACK_TO_MOVE_BLACK_M1_FEN = '6k1/5ppp/8/8/8/8/3r1PPP/6K1 b - - 0 1';
export const BLACK_TO_MOVE_BLACK_M2_FEN =
  '4r1k1/4qppp/8/8/8/8/5PPP/2R3K1 b - - 0 1';
export const FEW_LEGAL_MOVES_FEN = '7k/5Q2/p5K1/8/8/8/8/8 b - - 0 1';

// Twenty-two move game final FEN (ply 44)
export const TWENTY_TWO_MOVE_GAME_FINAL_FEN =
  'r7/pp1q2pk/2p1N2p/3r1n2/3P4/7Q/PP3PPP/2R1R1K1 w - - 1 23';

export const INVALID_FENS = {
  twoWhiteKings: '4k3/8/8/8/8/8/4K3/4K3 w - - 0 1',
  missingWhiteKing: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w KQkq - 0 1',
  missingBlackKing: 'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  illegalRankSumTooLong:
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR9 w KQkq - 0 1',
  illegalRankSumTooShort:
    'rnbqkbnr/pppppppp/8/8/7/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pawnOnBackRank: 'rnbqkbnP/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  opponentKingInCheck: '4k3/4Q3/8/8/8/8/8/4K3 w - - 0 1',
  malformedString: 'not-a-valid-fen-at-all',
  badTurnToken: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1',
  emptyString: '',
} as const;

export const MALFORMED_PGNS = {
  unclosedVariation: '1. e4 e5 (1... c5 2. Nf3',
  illegalMove: '1. e4 e5 2. Kxe8 *',
  garbageTokens: '1. e4 e5 ??? @@@ ### 2. Nf3 *',
  emptyString: '   \n  ',
  invalidSetupFen: '[SetUp "1"]\n[FEN "invalid-fen"]\n\n1. e4 *',
} as const;

export const SCHOLARS_MATE_PGN =
  '[Event "Scholar\'s Mate"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';

export const FOOLS_MATE_PGN =
  '[Event "Fool\'s Mate"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1';

export const THREEFOLD_REPETITION_PGN =
  '[Event "Threefold"]\n[Result "1/2-1/2"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2';

export const THREEFOLD_REPETITION_BOARD_MOVES: ReadonlyArray<
  readonly [string, string]
> = [
  ['g1', 'f3'],
  ['g8', 'f6'],
  ['f3', 'g1'],
  ['f6', 'g8'],
  ['g1', 'f3'],
  ['g8', 'f6'],
  ['f3', 'g1'],
  ['f6', 'g8'],
];

export const ANNOTATED_NESTED_PGN = `[Event "Annotated Study"]
[Site "Local"]
[Date "2026.12.06"]
[Round "1"]
[White "Student"]
[Black "Coach"]
[Result "*"]

1. e4 {[%cal Ge2e4,Yd2d4] [%csl Ge4] [%clk 0:10:00]} 1... e5 $1 (1... c5 {[%cal Gc7c5] [%csl Rc5]} 2. Nf3 d6 (2... Nc6 3. d4 cxd4 (3... e6 $6 4. d5) 4. Nxd4) 3. d4) 2. Nf3 {[%clk 0:09:55]} 2... Nc6 $2 3. Bb5 {[%cal Gb5c6,Yf3e5,Re7e5,Bd1h5] [%csl Rc6,Ge5,Yf7,Bf3]} (3. Bc4 Bc5 $4) *`;

export const MALFORMED_ANNOTATION_PGN = `[Event "Malformed Annotation"]
[Result "*"]

1. e4 {[%cal Xz9z9,Ge2e4] [%csl Zz0,Ge4]} 1... e5 *`;

export const CUSTOM_SETUP_WHITE_PGN = `[Event "Endgame Study"]
[SetUp "1"]
[FEN "8/4P2p/5K1k/8/8/8/8/8 w - - 0 1"]
[Result "1-0"]

1. e8=R! {[%cal Ge8e1] [%csl Gh5] Avoids stalemate} (1. e8=Q $4 {Stalemate!}) 1... Kh5 2. Kf5 1-0`;

export const CUSTOM_SETUP_STALEMATE_BASE_PGN = `[Event "Stalemate Avoidance Setup"]
[SetUp "1"]
[FEN "8/4P2p/5K1k/8/8/8/8/8 w - - 0 1"]
[Result "*"]

*`;

export const CUSTOM_SETUP_BLACK_PGN = `[Event "Black To Move Custom Setup"]
[SetUp "1"]
[FEN "4k3/8/8/8/8/8/4p3/5RK1 b - - 0 1"]
[Result "0-1"]

1... exf1=Q+ 2. Kxf1 Kf7 0-1`;

export const TWENTY_TWO_MOVE_GAME_PGN = `[Event "22-Move Scrubbing Test"]
[White "White"]
[Black "Black"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 13. Ne4 Qc7 14. Rac1 Rd8 15. Ne5 Be6 16. Nc5 Qc8 17. Nxe6 fxe6 18. Qh3 Nf5 19. Bxd5 Rxd5 20. Nf3 Qd7 21. Ng5 h6 22. Nxe6 Kh7 1-0`;
