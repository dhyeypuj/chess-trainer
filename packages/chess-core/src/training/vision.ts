import type { FileChar, RankChar, Square } from '../chess/types.js';

const FILES: readonly FileChar[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS: readonly RankChar[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

export function isLightSquare(sq: Square): boolean {
  const f = FILES.indexOf(sq[0] as FileChar);
  const r = RANKS.indexOf(sq[1] as RankChar);
  return (f + r) % 2 === 1;
}

export function generateRandomSquare(rng: () => number = Math.random): Square {
  const f = FILES[Math.floor(rng() * 8)]!;
  const r = RANKS[Math.floor(rng() * 8)]!;
  return `${f}${r}` as Square;
}

/**
 * Computes minimum knight moves between two squares via BFS.
 */
export function shortestKnightDistance(from: Square, to: Square): number {
  if (from === to) return 0;
  const startF = FILES.indexOf(from[0] as FileChar);
  const startR = RANKS.indexOf(from[1] as RankChar);
  const targetF = FILES.indexOf(to[0] as FileChar);
  const targetR = RANKS.indexOf(to[1] as RankChar);

  const deltas = [
    [1, 2],
    [2, 1],
    [2, -1],
    [1, -2],
    [-1, -2],
    [-2, -1],
    [-2, 1],
    [-1, 2],
  ] as const;

  const visited = new Set<string>([`${startF},${startR}`]);
  const queue: Array<[number, number, number]> = [[startF, startR, 0]];

  while (queue.length > 0) {
    const [f, r, dist] = queue.shift()!;
    for (const [df, dr] of deltas) {
      const nf = f + df;
      const nr = r + dr;
      if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8) continue;
      if (nf === targetF && nr === targetR) return dist + 1;
      const key = `${nf},${nr}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push([nf, nr, dist + 1]);
      }
    }
  }
  return -1;
}
