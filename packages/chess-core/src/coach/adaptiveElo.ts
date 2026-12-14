export type OpponentPersona =
  | 'balanced'
  | 'gambit'
  | 'solid'
  | 'repertoire_tester';

export interface AdaptiveSearchParams {
  useLimitStrength: boolean;
  uciElo: number;
  multiPv: number;
  depth: number;
  movetimeMs: number;
  temperature: number;
}

export interface AdaptiveMoveCandidate {
  uci: string;
  cp: number | null;
  mate: number | null;
  isCapture?: boolean;
  isCheck?: boolean;
}

const MIN_LIMIT_STRENGTH_ELO = 1320;
const MAX_LIMIT_STRENGTH_ELO = 3190;

export function clampElo(elo: number): number {
  if (!Number.isFinite(elo)) return 1200;
  return Math.max(600, Math.min(3000, Math.round(elo)));
}

/**
 * Computes Stockfish search parameters for a target Elo and opponent persona.
 */
export function computeAdaptiveSearchParams(
  targetElo: number,
  persona: OpponentPersona = 'balanced',
): AdaptiveSearchParams {
  const elo = clampElo(targetElo);

  if (elo >= MIN_LIMIT_STRENGTH_ELO && persona === 'balanced') {
    return {
      useLimitStrength: true,
      uciElo: Math.min(MAX_LIMIT_STRENGTH_ELO, elo),
      multiPv: 1,
      depth: elo >= 2200 ? 16 : 12,
      movetimeMs: elo >= 2200 ? 800 : 450,
      temperature: 0,
    };
  }

  // Lower Elo or stylized persona uses MultiPV softmax sampling at bounded depth
  const depth =
    elo < 900 ? 4 : elo < 1200 ? 6 : elo < 1600 ? 8 : elo < 2000 ? 11 : 14;
  const movetimeMs = elo < 1200 ? 250 : elo < 1800 ? 400 : 650;
  const temperature =
    elo < 800
      ? 220
      : elo < 1100
        ? 140
        : elo < 1400
          ? 85
          : elo < 1800
            ? 40
            : 15;

  return {
    useLimitStrength: false,
    uciElo: Math.max(MIN_LIMIT_STRENGTH_ELO, Math.min(MAX_LIMIT_STRENGTH_ELO, elo)),
    multiPv: 5,
    depth,
    movetimeMs,
    temperature,
  };
}

function candidateToScoreCp(candidate: AdaptiveMoveCandidate): number {
  if (candidate.mate !== null) {
    return candidate.mate > 0 ? 10000 - candidate.mate * 10 : -10000 - candidate.mate * 10;
  }
  return candidate.cp ?? 0;
}

/**
 * Selects a human-like move from MultiPV candidates using Boltzmann softmax
 * parameterized by target Elo and opponent persona.
 */
export function selectAdaptiveMove(
  candidates: readonly AdaptiveMoveCandidate[],
  targetElo: number,
  persona: OpponentPersona = 'balanced',
  rng: () => number = Math.random,
): AdaptiveMoveCandidate | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0] ?? null;

  const elo = clampElo(targetElo);
  const { temperature } = computeAdaptiveSearchParams(elo, persona);

  // Filter out absurd mate-in-1 blunders above ~1000 Elo if a non-losing alternative exists
  let pool = [...candidates];
  if (elo >= 1000) {
    const nonMateLoss = pool.filter((c) => c.mate === null || c.mate > 0);
    if (nonMateLoss.length > 0) {
      pool = nonMateLoss;
    }
  }

  if (temperature <= 0 || pool.length === 1) {
    return pool[0] ?? null;
  }

  const bestScore = Math.max(...pool.map(candidateToScoreCp));

  const weights = pool.map((c) => {
    let adjustedScore = candidateToScoreCp(c) - bestScore;

    if (persona === 'gambit') {
      if (c.isCapture || c.isCheck) adjustedScore += 25;
    } else if (persona === 'solid') {
      if (!c.isCapture && adjustedScore >= -30) adjustedScore += 15;
    }

    const exponent = Math.max(-20, adjustedScore / temperature);
    return Math.exp(exponent);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0 || !Number.isFinite(totalWeight)) {
    return pool[0] ?? null;
  }

  let threshold = rng() * totalWeight;
  for (let i = 0; i < pool.length; i++) {
    threshold -= weights[i]!;
    if (threshold <= 0) {
      return pool[i] ?? null;
    }
  }

  return pool[pool.length - 1] ?? null;
}
