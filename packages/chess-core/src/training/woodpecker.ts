export interface WoodpeckerAttempt {
  puzzleId: string;
  solved: boolean;
  timeMs: number;
}

export interface WoodpeckerCycleStats {
  totalPuzzles: number;
  solvedCount: number;
  accuracyPct: number;
  totalTimeMs: number;
  avgSecPerPuzzle: number;
  passedTarget: boolean;
  bottleneckPuzzleIds: string[];
}

export function computeWoodpeckerCycleStats(
  attempts: readonly WoodpeckerAttempt[],
  targetAccuracyPct = 90,
  targetSecPerPuzzle = 15,
): WoodpeckerCycleStats {
  if (attempts.length === 0) {
    return {
      totalPuzzles: 0,
      solvedCount: 0,
      accuracyPct: 0,
      totalTimeMs: 0,
      avgSecPerPuzzle: 0,
      passedTarget: false,
      bottleneckPuzzleIds: [],
    };
  }

  const solvedCount = attempts.filter((a) => a.solved).length;
  const totalTimeMs = attempts.reduce((sum, a) => sum + Math.max(0, a.timeMs), 0);
  const accuracyPct = Math.round((solvedCount / attempts.length) * 1000) / 10;
  const avgSecPerPuzzle =
    Math.round((totalTimeMs / attempts.length / 1000) * 10) / 10;

  const bottleneckPuzzleIds = attempts
    .filter((a) => !a.solved || a.timeMs > targetSecPerPuzzle * 2000)
    .map((a) => a.puzzleId);

  return {
    totalPuzzles: attempts.length,
    solvedCount,
    accuracyPct,
    totalTimeMs,
    avgSecPerPuzzle,
    passedTarget:
      accuracyPct >= targetAccuracyPct && avgSecPerPuzzle <= targetSecPerPuzzle,
    bottleneckPuzzleIds,
  };
}
