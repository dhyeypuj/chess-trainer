export interface BookStudyItem {
  id: string;
  title: string;
  author: string;
  year: number;
  category: 'endgame_study' | 'classic_book';
  fen: string;
  pgn: string;
  notes: string;
}

export const PUBLIC_DOMAIN_STUDIES: readonly BookStudyItem[] = [
  {
    id: 'reti-1921',
    title: 'The Réti Maneuver (King Chase)',
    author: 'Richard Réti',
    year: 1921,
    category: 'endgame_study',
    fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
    pgn: '[SetUp "1"]\n[FEN "7K/8/k1P5/7p/8/8/8/8 w - - 0 1"]\n\n1. Kg7 h4 2. Kf6 Kb6 3. Ke5 Kxc6 4. Kf4 *',
    notes: 'White’s king pursues two goals at once: catching the h-pawn and supporting c6.',
  },
  {
    id: 'saavedra-1895',
    title: 'The Saavedra Position (Underpromotion)',
    author: 'Fernando Saavedra',
    year: 1895,
    category: 'endgame_study',
    fen: '8/8/1KP5/3r4/8/8/8/k7 w - - 0 1',
    pgn: '[SetUp "1"]\n[FEN "8/8/1KP5/3r4/8/8/8/k7 w - - 0 1"]\n\n1. c7 Rd6+ 2. Kb5 Rd5+ 3. Kb4 Rd4+ 4. Kb3 Rd3+ 5. Kc2 Rd4 6. c8=R *',
    notes: 'Promoting to a queen allows ...Rc4+ Qxc4 stalemate; 6.c8=R! wins cleanly.',
  },
  {
    id: 'capablanca-1921-opposition',
    title: 'Chess Fundamentals: King & Pawn Opposition',
    author: 'José Raúl Capablanca',
    year: 1921,
    category: 'classic_book',
    fen: '4k3/8/8/8/8/4P3/4K3/8 w - - 0 1',
    pgn: '[SetUp "1"]\n[FEN "4k3/8/8/8/8/4P3/4K3/8 w - - 0 1"]\n\n1. Kf3 Kf7 2. Kf4 Kf6 3. e4 Ke6 4. e5 *',
    notes: 'Public-domain classic illustrating how the king must lead the pawn.',
  },
];
