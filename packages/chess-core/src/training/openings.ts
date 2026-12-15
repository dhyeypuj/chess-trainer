export interface EcoOpeningEntry {
  eco: string;
  name: string;
  uciLine: string[];
  plan: string;
}

export const ECO_OPENINGS: readonly EcoOpeningEntry[] = [
  {
    eco: 'C65',
    name: 'Ruy Lopez: Berlin Defense',
    uciLine: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6'],
    plan: 'Solid endgame-oriented structure; White fights for central space with d3/c3 or d4.',
  },
  {
    eco: 'C50',
    name: 'Italian Game: Giuoco Piano',
    uciLine: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'],
    plan: 'Classical central buildup with c3-d4 and kingside pressure on f7.',
  },
  {
    eco: 'B90',
    name: 'Sicilian Defense: Najdorf',
    uciLine: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'],
    plan: 'Dynamic imbalanced battle; Black counters on the c-file and queenside.',
  },
  {
    eco: 'D30',
    name: "Queen's Gambit Declined",
    uciLine: ['d2d4', 'd7d5', 'c2c4', 'e7e6'],
    plan: 'Classical d5-anchoring; White aims for minority attack or e4 central break.',
  },
  {
    eco: 'B12',
    name: 'Caro-Kann Defense',
    uciLine: ['e2e4', 'c7c6', 'd2d4', 'd7d5'],
    plan: 'Solid pawn structure with light-squared bishop development outside the chain.',
  },
  {
    eco: 'D02',
    name: 'London System',
    uciLine: ['d2d4', 'd7d5', 'c1f4'],
    plan: 'Harmonious e3-c3-Nd2 setup with strong e5 outpost control.',
  },
];

export function detectOpeningFromMoves(
  uciMoves: readonly string[],
): EcoOpeningEntry | null {
  let bestMatch: EcoOpeningEntry | null = null;
  for (const entry of ECO_OPENINGS) {
    if (entry.uciLine.length > uciMoves.length) continue;
    const matches = entry.uciLine.every((m, idx) => uciMoves[idx] === m);
    if (matches && (!bestMatch || entry.uciLine.length > bestMatch.uciLine.length)) {
      bestMatch = entry;
    }
  }
  return bestMatch;
}
