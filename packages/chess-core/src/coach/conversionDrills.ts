export interface ConversionDrill {
  id: string;
  title: string;
  description: string;
  fen: string;
  playerColor: 'white' | 'black';
  targetAdvantage: string;
}

export const CONVERSION_DRILLS: readonly ConversionDrill[] = [
  {
    id: 'extra-pawn-middlegame',
    title: 'Convert Extra Center Pawn (+2.2)',
    description: 'White is up a clean central pawn with solid development. Simplify and push.',
    fen: 'r2q1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 0 11',
    playerColor: 'white',
    targetAdvantage: '+1 Pawn',
  },
  {
    id: 'exchange-up-endgame',
    title: 'Convert the Exchange (+3.2)',
    description: 'White has Rook vs. Knight in an open position. Activate your rook and create targets.',
    fen: '4r1k1/pp3ppp/2n2n2/3p4/3P4/2P2N2/PP3PPP/R3R1K1 w - - 0 22',
    playerColor: 'white',
    targetAdvantage: '+Exchange',
  },
  {
    id: 'two-bishops-attack',
    title: 'Convert Two Bishops & Pawn (+2.8)',
    description: 'Black has the bishop pair and an extra pawn. Trade queens or open diagonals.',
    fen: 'r4rk1/pp1n1ppp/2pbp3/3p4/3P4/2N1PN2/PP2BPPP/R2Q1RK1 b - - 0 13',
    playerColor: 'black',
    targetAdvantage: '+1 Pawn & Initiative',
  },
];
