export interface SrsCardState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAtMs: number;
}

export function createInitialSrsCard(nowMs = Date.now()): SrsCardState {
  return {
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueAtMs: nowMs,
  };
}

/**
 * SM-2 spaced repetition scheduler.
 * @param quality 0..5 (0-2 = fail/reset, 3 = hard, 4 = good, 5 = easy)
 */
export function scheduleSrsReview(
  card: SrsCardState,
  quality: 0 | 1 | 2 | 3 | 4 | 5,
  nowMs = Date.now(),
): SrsCardState {
  let { easeFactor, intervalDays, repetitions, lapses } = card;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
    lapses += 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.round(intervalDays * easeFactor);
    }
    repetitions += 1;
  }

  easeFactor = Math.max(
    1.3,
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)),
  );

  const dueAtMs = nowMs + intervalDays * 24 * 60 * 60 * 1000;
  return { easeFactor, intervalDays, repetitions, lapses, dueAtMs };
}

export function isSrsCardDue(card: SrsCardState, nowMs = Date.now()): boolean {
  return card.dueAtMs <= nowMs;
}
