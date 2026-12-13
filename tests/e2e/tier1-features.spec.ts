import { expect, test } from '@playwright/test';
import {
  AFTER_E4_E5_FEN_PREFIX,
  AFTER_E4_E5_NF3_FEN,
  AFTER_E4_E5_NF3_NC6_FEN,
  AFTER_E4_FEN_PREFIX,
  AFTER_G1_F3_FEN,
  AFTER_WHITE_OO_FEN,
  AFTER_WHITE_OOO_FEN,
  ANNOTATED_NESTED_PGN,
  BLACK_IN_CHECK_FEN,
  BLACK_TO_MOVE_BLACK_M1_FEN,
  BLACK_TO_MOVE_WHITE_WINNING_FEN,
  CASTLING_BOTH_FEN,
  CUSTOM_SETUP_WHITE_PGN,
  EN_PASSANT_AFTER_EXD6_FEN,
  EN_PASSANT_LEGAL_FEN,
  INSUFF_K_VS_K_FEN,
  PRE_STALEMATE_FEN,
  PROMO_CHOICE_FEN,
  SCHOLAR_MATE_FEN,
  SCHOLAR_PRE_MATE_FEN,
  SCHOLARS_MATE_PGN,
  STALEMATE_FEN,
  START_FEN,
  THREEFOLD_REPETITION_BOARD_MOVES,
  WHITE_MATE_IN_2_FEN,
} from './fixtures/positions';
import {
  activeMoveNodeLocator,
  attachErrorGuards,
  clickMove,
  dragMove,
  type ErrorGuards,
  expectedSvgSquareCenter,
  getBoardOrientation,
  getCurrentFen,
  getPgnInputValue,
  getSquareCenter,
  getSvgArrowCoords,
  getSvgCircleCoords,
  getSvgShapeCounts,
  getWhitePct,
  gotoApp,
  loadFen,
  loadPgn,
  moveNodesLocator,
  parseWdlText,
  settleUi,
  waitForEngineReady,
  waitForEvalScore,
} from './helpers/chessUi';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test.describe('Tier 1 — Core Feature Coverage (F1–F8)', () => {
  let guards: ErrorGuards | undefined;

  test.beforeEach(async ({ page }) => {
    guards = attachErrorGuards(page);
    await gotoApp(page);
  });

  test.afterEach(() => {
    guards?.assertZeroErrors();
  });

  // =========================================================================
  // F1: Board & Legal Moves (6 tests)
  // =========================================================================
  test.describe('F1: Board & Legal Moves', () => {
    test('T1-F1-01: initial render shows START_FEN, white orientation, and Playing status', async ({
      page,
    }) => {
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect.poll(() => getBoardOrientation(page)).toBe('white');
      await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);
      await expect(
        page.locator('[data-testid="chess-board"] cg-board piece'),
      ).toHaveCount(32);
    });

    test('T1-F1-02: dragging pawn e2 -> e4 updates FEN, last-move highlights, and move-tree', async ({
      page,
    }) => {
      await dragMove(page, 'e2', 'e4');

      await expect
        .poll(() => getCurrentFen(page))
        .toMatch(
          new RegExp(`^${escapeRegex(AFTER_E4_FEN_PREFIX)} (?:e3|-) 0 1$`),
        );
      await expect(
        page.locator('[data-testid="chess-board"] cg-board square.last-move'),
      ).toHaveCount(2);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e4"]'),
      ).toBeVisible();
    });

    test('T1-F1-03: clicking g1 highlights legal dests f3/h3 and clicking f3 plays Nf3', async ({
      page,
    }) => {
      const g1 = await getSquareCenter(page, 'g1');
      await page.mouse.click(g1.x, g1.y);

      const moveDests = page.locator(
        '[data-testid="chess-board"] cg-board square.move-dest',
      );
      await expect(moveDests).toHaveCount(2);

      const f3 = await getSquareCenter(page, 'f3');
      await page.mouse.click(f3.x, f3.y);

      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_G1_F3_FEN);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="Nf3"]'),
      ).toBeVisible();
    });

    test('T1-F1-04: castling kingside e1 -> g1 moves King and Rook and records O-O', async ({
      page,
    }) => {
      await loadFen(page, CASTLING_BOTH_FEN);
      await expect.poll(() => getCurrentFen(page)).toBe(CASTLING_BOTH_FEN);

      await dragMove(page, 'e1', 'g1');

      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_WHITE_OO_FEN);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="O-O"]'),
      ).toBeVisible();
    });

    test('T1-F1-05: castling queenside e1 -> c1 moves King and Rook and records O-O-O', async ({
      page,
    }) => {
      await loadFen(page, CASTLING_BOTH_FEN);
      await expect.poll(() => getCurrentFen(page)).toBe(CASTLING_BOTH_FEN);

      await dragMove(page, 'e1', 'c1');

      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_WHITE_OOO_FEN);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="O-O-O"]'),
      ).toBeVisible();
    });

    test('T1-F1-06: en passant exd6 removes d5 pawn, flip-board toggles orientation, reset-board restores START_FEN', async ({
      page,
    }) => {
      await loadFen(page, EN_PASSANT_LEGAL_FEN);
      await expect.poll(() => getCurrentFen(page)).toBe(EN_PASSANT_LEGAL_FEN);

      await dragMove(page, 'e5', 'd6');
      await expect
        .poll(() => getCurrentFen(page))
        .toBe(EN_PASSANT_AFTER_EXD6_FEN);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="exd6"]'),
      ).toBeVisible();

      await page.getByTestId('flip-board-btn').click();
      await expect.poll(() => getBoardOrientation(page)).toBe('black');

      await page.getByTestId('flip-board-btn').click();
      await expect.poll(() => getBoardOrientation(page)).toBe('white');

      await page.getByTestId('reset-board-btn').click();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
    });
  });

  // =========================================================================
  // F2: Promotion & Underpromotion (5 tests)
  // =========================================================================
  test.describe('F2: Promotion & Underpromotion', () => {
    test('T1-F2-01: dragging pawn e7 -> e8 opens promotion-dialog with Q/R/B/N and cancel', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'e8');

      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await expect(page.getByTestId('promotion-piece-q')).toBeVisible();
      await expect(page.getByTestId('promotion-piece-r')).toBeVisible();
      await expect(page.getByTestId('promotion-piece-b')).toBeVisible();
      await expect(page.getByTestId('promotion-piece-n')).toBeVisible();
      await expect(page.getByTestId('promotion-cancel')).toBeVisible();
    });

    test('T1-F2-02: selecting promotion-piece-q closes dialog and records e8=Q', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'e8');

      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-q').click();

      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect.poll(() => getCurrentFen(page)).toContain('4Qr1k/');
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=Q"]'),
      ).toBeVisible();
    });

    test('T1-F2-03: selecting promotion-piece-r closes dialog and records e8=R', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'e8');

      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-r').click();

      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect.poll(() => getCurrentFen(page)).toContain('4Rr1k/');
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=R"]'),
      ).toBeVisible();
    });

    test('T1-F2-04: selecting promotion-piece-b closes dialog and records e8=B', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'e8');

      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-b').click();

      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect.poll(() => getCurrentFen(page)).toContain('4Br1k/');
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=B"]'),
      ).toBeVisible();
    });

    test('T1-F2-05: capture promotion e7 -> f8 selecting knight records exf8=N', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'f8');

      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-n').click();

      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect.poll(() => getCurrentFen(page)).toContain('5N1k/');
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="exf8=N"]'),
      ).toBeVisible();
    });
  });

  // =========================================================================
  // F3: SVG Arrows & Square Highlights (5 tests)
  // =========================================================================
  test.describe('F3: SVG Arrows & Square Highlights', () => {
    test('T1-F3-01: live Stockfish analysis on START_FEN renders at least 1 PV arrow in svg.cg-shapes', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await waitForEvalScore(page);

      await expect
        .poll(async () => (await getSvgShapeCounts(page)).arrows)
        .toBeGreaterThanOrEqual(1);
    });

    test('T1-F3-02: loading ANNOTATED_NESTED_PGN and selecting 1. e4 renders [%cal Ge2e4,Yd2d4] arrows', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();

      const e2Origin = expectedSvgSquareCenter('e2', 'white');
      const d2Origin = expectedSvgSquareCenter('d2', 'white');

      await expect
        .poll(async () => {
          const arrows = await getSvgArrowCoords(page);
          const hasE2 = arrows.some(
            (a) =>
              Math.abs(a.x1 - e2Origin.x) < 0.05 &&
              Math.abs(a.y1 - e2Origin.y) < 0.05,
          );
          const hasD2 = arrows.some(
            (a) =>
              Math.abs(a.x1 - d2Origin.x) < 0.05 &&
              Math.abs(a.y1 - d2Origin.y) < 0.05,
          );
          return hasE2 && hasD2;
        })
        .toBe(true);
    });

    test('T1-F3-03: at 1. e4 of ANNOTATED_NESTED_PGN, [%csl Ge4] square highlight renders in svg.cg-shapes', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();

      const e4Center = expectedSvgSquareCenter('e4', 'white');
      await expect
        .poll(async () => {
          const circles = await getSvgCircleCoords(page);
          return circles.some(
            (c) =>
              Math.abs(c.cx - e4Center.x) < 0.05 &&
              Math.abs(c.cy - e4Center.y) < 0.05,
          );
        })
        .toBe(true);
    });

    test('T1-F3-04: navigating from 1. e4 to 3. Bb5 updates svg.cg-shapes to Bb5 node annotations', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();

      const d2Origin = expectedSvgSquareCenter('d2', 'white');
      await expect
        .poll(async () => {
          const arrows = await getSvgArrowCoords(page);
          return arrows.some(
            (a) =>
              Math.abs(a.x1 - d2Origin.x) < 0.05 &&
              Math.abs(a.y1 - d2Origin.y) < 0.05,
          );
        })
        .toBe(true);

      await page
        .locator('[data-testid="move-tree"] [data-san="Bb5"]')
        .first()
        .click();

      const b5Origin = expectedSvgSquareCenter('b5', 'white');
      const f7Highlight = expectedSvgSquareCenter('f7', 'white');

      await expect
        .poll(async () => {
          const arrows = await getSvgArrowCoords(page);
          const circles = await getSvgCircleCoords(page);
          const hasBb5Arrow = arrows.some(
            (a) =>
              Math.abs(a.x1 - b5Origin.x) < 0.05 &&
              Math.abs(a.y1 - b5Origin.y) < 0.05,
          );
          const hasF7Circle = circles.some(
            (c) =>
              Math.abs(c.cx - f7Highlight.x) < 0.05 &&
              Math.abs(c.cy - f7Highlight.y) < 0.05,
          );
          return hasBb5Arrow && hasF7Circle;
        })
        .toBe(true);
    });

    test('T1-F3-05: toggling analysis-toggle-btn off removes live engine PV arrow while board stays interactive', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await waitForEvalScore(page);
      await expect
        .poll(async () => (await getSvgShapeCounts(page)).arrows)
        .toBeGreaterThanOrEqual(1);

      await page.getByTestId('analysis-toggle-btn').click();
      await expect
        .poll(async () => (await getSvgShapeCounts(page)).arrows)
        .toBe(0);

      await clickMove(page, 'e2', 'e4');
      await expect
        .poll(() => getCurrentFen(page))
        .toMatch(new RegExp(`^${escapeRegex(AFTER_E4_FEN_PREFIX)}`));
    });
  });

  // =========================================================================
  // F4: Live EvalBar (cp / mate / wdl) (6 tests)
  // =========================================================================
  test.describe('F4: Live EvalBar (cp / mate / wdl)', () => {
    test('T1-F4-01: on START_FEN eval-bar exposes data-white-pct in [40, 65] matching Win% sigmoid and formatted eval-score', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await waitForEvalScore(page, /^[+-]?\d+\.\d{2}$/);

      let snapshot: { pct: number; diff: number } | null = null;
      await expect
        .poll(
          async () => {
            snapshot = await page.evaluate(() => {
              const scoreEl = document.querySelector(
                '[data-testid="eval-score"]',
              );
              const barEl = document.querySelector('[data-testid="eval-bar"]');
              const rawScore = (scoreEl?.textContent ?? '').trim();
              const rawPct = barEl?.getAttribute('data-white-pct');
              if (!/^[+-]?\d+\.\d{2}$/.test(rawScore) || rawPct === null) {
                return null;
              }
              const pct = Number(rawPct);
              if (Number.isNaN(pct)) return null;
              const cp = Math.round(parseFloat(rawScore) * 100);
              const expectedSigmoidPct =
                50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
              return { pct, diff: Math.abs(pct - expectedSigmoidPct) };
            });
            return snapshot !== null;
          },
          { timeout: 15_000 },
        )
        .toBe(true);

      expect(snapshot).not.toBeNull();
      expect(snapshot!.pct).toBeGreaterThanOrEqual(40);
      expect(snapshot!.pct).toBeLessThanOrEqual(65);
      expect(snapshot!.diff).toBeLessThanOrEqual(1.0);
    });

    test('T1-F4-02: eval-wdl displays formatted W / D / L percentages summing near 100%', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await waitForEvalScore(page);

      const wdlEl = page.getByTestId('eval-wdl');
      await expect(wdlEl).toHaveText(
        /W\s*\d+(?:\.\d+)?%.*D\s*\d+(?:\.\d+)?%.*L\s*\d+(?:\.\d+)?%/i,
      );

      const raw = ((await wdlEl.textContent()) ?? '').trim();
      const { win, draw, loss } = parseWdlText(raw);
      expect(win).toBeGreaterThanOrEqual(0);
      expect(draw).toBeGreaterThanOrEqual(0);
      expect(loss).toBeGreaterThanOrEqual(0);
      expect(Math.abs(win + draw + loss - 100)).toBeLessThanOrEqual(3);
    });

    test('T1-F4-03: loading BLACK_TO_MOVE_WHITE_WINNING_FEN updates white-pct > 85 and positive eval-score', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, BLACK_TO_MOVE_WHITE_WINNING_FEN);

      await expect
        .poll(() => getWhitePct(page), { timeout: 15_000 })
        .toBeGreaterThan(85);
      await waitForEvalScore(page, /^(?:\+\d+\.\d{2}|M\d+)$/);
    });

    test('T1-F4-04: loading WHITE_MATE_IN_2_FEN updates eval-score to M2/M1 and white-pct > 98', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, WHITE_MATE_IN_2_FEN);

      await waitForEvalScore(page, /^M[12]$/, 15_000);
      const pct = await getWhitePct(page);
      expect(pct).toBeGreaterThan(98);
    });

    test('T1-F4-05: loading BLACK_TO_MOVE_BLACK_M1_FEN updates eval-score to -M1 and white-pct < 2', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, BLACK_TO_MOVE_BLACK_M1_FEN);

      await waitForEvalScore(page, /^-M1$/, 15_000);
      const pct = await getWhitePct(page);
      expect(pct).toBeLessThan(2);
    });

    test('T1-F4-06: playing e2 -> e4 then g1 -> f3 triggers live re-evaluation for Black-to-move position', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await waitForEvalScore(page, /^[+-]?\d+\.\d{2}$/);

      // On START_FEN (White to move), engine PV1 arrow originates from White's half (rank 1/2: y1 >= 2.4)
      await expect
        .poll(async () => {
          const arrows = await getSvgArrowCoords(page);
          return arrows.some((a) => a.y1 >= 2.4);
        })
        .toBe(true);

      await dragMove(page, 'e2', 'e4');
      await dragMove(page, 'e7', 'e5');
      await dragMove(page, 'g1', 'f3');

      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_E4_E5_NF3_FEN);

      // Re-evaluation for AFTER_E4_E5_NF3_FEN (Black to move) must emit a Black PV1 arrow
      // (every legal Black move originates from rank 7/8: y1 <= -2.4, since e5 is blocked)
      await expect
        .poll(
          async () => {
            const arrows = await getSvgArrowCoords(page);
            return arrows.some((a) => a.y1 <= -2.4);
          },
          { timeout: 15_000 },
        )
        .toBe(true);

      await waitForEvalScore(page, /^[+-]?\d+\.\d{2}$/, 15_000);
      const pct = await getWhitePct(page);
      expect(pct).toBeGreaterThanOrEqual(40);
      expect(pct).toBeLessThanOrEqual(65);

      const wdlText = ((await page.getByTestId('eval-wdl').textContent()) ?? '').trim();
      const { win, draw, loss } = parseWdlText(wdlText);
      expect(Math.abs(win + draw + loss - 100)).toBeLessThanOrEqual(3);
    });
  });

  // =========================================================================
  // F5: Stockfish WASM MultiPV & Rapid Position Fencing (5 tests)
  // =========================================================================
  test.describe('F5: Stockfish WASM MultiPV & Fencing', () => {
    test('T1-F5-01: engine-status transitions cleanly to ready/searching without error', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      const status = ((await page.getByTestId('engine-status').textContent()) ?? '')
        .trim()
        .toLowerCase();
      expect(['ready', 'searching']).toContain(status);
    });

    test('T1-F5-02: selecting 1 in multipv-select displays 1 PV line in engine-multipv', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('multipv-select').selectOption('1');
      await waitForEvalScore(page);

      const lines = page
        .locator('[data-testid="engine-multipv"] > *')
        .filter({ hasText: /\S/ });
      await expect(lines).toHaveCount(1);
    });

    test('T1-F5-03: selecting 3 in multipv-select displays up to 3 distinct PV lines', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('multipv-select').selectOption('3');

      const lines = page
        .locator('[data-testid="engine-multipv"] > *')
        .filter({ hasText: /\S/ });
      await expect(lines).toHaveCount(3, { timeout: 15_000 });

      const texts = await lines.allInnerTexts();
      const unique = new Set(texts.map((t) => t.trim()));
      expect(unique.size).toBe(3);
    });

    test('T1-F5-04: selecting 2 in multipv-select updates engine-multipv to 2 PV lines', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('multipv-select').selectOption('3');
      await expect(
        page.locator('[data-testid="engine-multipv"] > *').filter({ hasText: /\S/ }),
      ).toHaveCount(3, { timeout: 15_000 });

      await page.getByTestId('multipv-select').selectOption('2');
      await expect(
        page.locator('[data-testid="engine-multipv"] > *').filter({ hasText: /\S/ }),
      ).toHaveCount(2, { timeout: 15_000 });
    });

    test('T1-F5-05: toggling analysis-toggle-btn off stops search and toggling back on resumes', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await waitForEvalScore(page);

      await page.getByTestId('analysis-toggle-btn').click();
      await expect(page.getByTestId('engine-status')).toHaveText(
        /^(ready|idle)$/i,
        { timeout: 10_000 },
      );

      await page.getByTestId('analysis-toggle-btn').click();
      await expect(page.getByTestId('engine-status')).toHaveText(
        /^(searching|ready)$/i,
        { timeout: 10_000 },
      );
      await waitForEvalScore(page);
    });
  });

  // =========================================================================
  // F6: Variation Tree & Navigation (6 tests)
  // =========================================================================
  test.describe('F6: Variation Tree & Navigation', () => {
    async function playFourPlies(page: import('@playwright/test').Page) {
      await clickMove(page, 'e2', 'e4');
      await clickMove(page, 'e7', 'e5');
      await clickMove(page, 'g1', 'f3');
      await clickMove(page, 'b8', 'c6');
    }

    test('T1-F6-01: playing 1. e4 e5 2. Nf3 Nc6 renders 4 ordered nodes with Nc6 active', async ({
      page,
    }) => {
      await playFourPlies(page);

      const nodes = moveNodesLocator(page);
      await expect(nodes).toHaveCount(4);

      const sans = await nodes.evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-san')),
      );
      expect(sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);

      await expect(activeMoveNodeLocator(page)).toHaveCount(1);
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Nc6',
      );
    });

    test('T1-F6-02: clicking nav-prev steps backward one ply and updates active node and FEN', async ({
      page,
    }) => {
      await playFourPlies(page);
      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_E4_E5_NF3_NC6_FEN);

      await page.getByTestId('nav-prev').click();

      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Nf3',
      );
      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_E4_E5_NF3_FEN);
    });

    test('T1-F6-03: clicking nav-next steps forward one ply back to Nc6', async ({
      page,
    }) => {
      await playFourPlies(page);
      await page.getByTestId('nav-prev').click();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Nf3',
      );

      await page.getByTestId('nav-next').click();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Nc6',
      );
      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_E4_E5_NF3_NC6_FEN);
    });

    test('T1-F6-04: nav-start jumps to root START_FEN and nav-end jumps to leaf Nc6', async ({
      page,
    }) => {
      await playFourPlies(page);

      await page.getByTestId('nav-start').click();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect(activeMoveNodeLocator(page)).toHaveCount(0);

      await page.getByTestId('nav-end').click();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Nc6',
      );
      await expect.poll(() => getCurrentFen(page)).toBe(AFTER_E4_E5_NF3_NC6_FEN);
    });

    test('T1-F6-05: clicking directly on e5 move-node jumps board FEN to post-1...e5', async ({
      page,
    }) => {
      await playFourPlies(page);

      await page
        .locator('[data-testid="move-tree"] [data-san="e5"]')
        .first()
        .click();

      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'e5',
      );
      await expect
        .poll(() => getCurrentFen(page))
        .toMatch(
          new RegExp(`^${escapeRegex(AFTER_E4_E5_FEN_PREFIX)} (?:e6|-) 0 2$`),
        );
    });

    test('T1-F6-06: navigating to e4 and playing c7 -> c5 creates sideline c5 while retaining e5', async ({
      page,
    }) => {
      await playFourPlies(page);

      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();
      await dragMove(page, 'c7', 'c5');

      await expect(
        page.locator('[data-testid="move-tree"] [data-san="c5"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e5"]'),
      ).toBeVisible();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'c5',
      );
    });
  });

  // =========================================================================
  // F7: FEN / PGN Import & Export (6 tests)
  // =========================================================================
  test.describe('F7: FEN / PGN Import & Export', () => {
    test('T1-F7-01: loading CASTLING_BOTH_FEN updates current-fen and clears input-error', async ({
      page,
    }) => {
      await loadFen(page, CASTLING_BOTH_FEN);

      await expect.poll(() => getCurrentFen(page)).toBe(CASTLING_BOTH_FEN);
      await expect(page.getByTestId('input-error')).toBeEmpty();
    });

    test('T1-F7-02: loading SCHOLARS_MATE_PGN populates 7 mainline nodes ending in Qxf7#', async ({
      page,
    }) => {
      await loadPgn(page, SCHOLARS_MATE_PGN);

      const nodes = moveNodesLocator(page);
      await expect(nodes).toHaveCount(7);
      const sans = await nodes.evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-san')),
      );
      expect(sans).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
      await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
    });

    test('T1-F7-03: loading ANNOTATED_NESTED_PGN preserves NAGs and annotations in move-tree', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);

      const moveTree = page.getByTestId('move-tree');
      await expect(moveTree).toContainText(/!|\$1/);
      await expect(moveTree).toContainText(/\?\?|\$4/);
      await expect(moveTree).toContainText(/\?!|\$6/);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="Bb5"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="Bc4"]'),
      ).toBeVisible();
    });

    test('T1-F7-04: playing 1. e4 e5 and clicking export-pgn-btn populates pgn-input with 1. e4 e5', async ({
      page,
    }) => {
      await clickMove(page, 'e2', 'e4');
      await clickMove(page, 'e7', 'e5');

      await page.getByTestId('export-pgn-btn').click();
      await expect
        .poll(() => getPgnInputValue(page))
        .toMatch(/1\.\s*e4\s+(?:1\.\.\.\s*)?e5/);
    });

    test('T1-F7-05: exporting annotated PGNs and re-loading preserves [%cal], [%csl], [%clk], NAGs, prose comments, and sidelines', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await page.getByTestId('export-pgn-btn').click();

      const exported = await getPgnInputValue(page);
      expect(exported).toContain('[%cal');
      expect(exported).toContain('[%csl');
      expect(exported).toContain('[%clk');
      expect(exported).toContain('c5');
      expect(exported).toContain('e6');
      expect(exported).toMatch(/\$1\b|e5!/);
      expect(exported).toMatch(/\$2\b|Nc6\?/);
      expect(exported).toMatch(/\$4\b|Bc5\?\?/);
      expect(exported).toMatch(/\$6\b|e6\?!/);

      await page.getByTestId('reset-board-btn').click();
      await expect(moveNodesLocator(page)).toHaveCount(0);

      await loadPgn(page, exported);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e6"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="Bb5"]'),
      ).toBeVisible();
      const moveTree = page.getByTestId('move-tree');
      await expect(moveTree).toContainText(/!|\$1/);
      await expect(moveTree).toContainText(/\?|\$2/);
      await expect(moveTree).toContainText(/\?\?|\$4/);
      await expect(moveTree).toContainText(/\?!|\$6/);

      // Also verify prose comments ("Avoids stalemate", "Stalemate!") and NAGs survive export/re-import round-trip
      await loadPgn(page, CUSTOM_SETUP_WHITE_PGN);
      await page.getByTestId('export-pgn-btn').click();
      const exportedCustom = await getPgnInputValue(page);
      expect(exportedCustom).toContain('Avoids stalemate');
      expect(exportedCustom).toContain('Stalemate!');
      expect(exportedCustom).toMatch(/\$1\b|e8=R!/);
      expect(exportedCustom).toMatch(/\$4\b|e8=Q\?\?/);

      await page.getByTestId('reset-board-btn').click();
      await expect(moveNodesLocator(page)).toHaveCount(0);

      await loadPgn(page, exportedCustom);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=R"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=Q"]'),
      ).toBeVisible();
      await expect(moveTree).toContainText(/!|\$1/);

      await page.getByTestId('export-pgn-btn').click();
      const reExportedCustom = await getPgnInputValue(page);
      expect(reExportedCustom).toContain('Avoids stalemate');
      expect(reExportedCustom).toContain('Stalemate!');
      expect(reExportedCustom).toMatch(/\$1\b|e8=R!/);
      expect(reExportedCustom).toMatch(/\$4\b|e8=Q\?\?/);
    });

    test('T1-F7-06: load-fen-btn clears prior input-error when valid FEN is subsequently loaded', async ({
      page,
    }) => {
      await loadFen(page, 'not-a-valid-fen-at-all');
      await expect(page.getByTestId('input-error')).not.toBeEmpty();

      await loadFen(page, CASTLING_BOTH_FEN);
      await expect.poll(() => getCurrentFen(page)).toBe(CASTLING_BOTH_FEN);
      await expect(page.getByTestId('input-error')).toBeEmpty();
    });
  });

  // =========================================================================
  // F8: Game Over States (Checkmate / Stalemate / Draw) (5 tests)
  // =========================================================================
  test.describe('F8: Game Over States', () => {
    test('T1-F8-01: loading BLACK_IN_CHECK_FEN shows Check status and square.check on e8', async ({
      page,
    }) => {
      await loadFen(page, BLACK_IN_CHECK_FEN);

      await expect(page.getByTestId('game-status')).toHaveText(/^Check$/i);
      const checkSquare = page.locator(
        '[data-testid="chess-board"] cg-board square.check',
      );
      await expect(checkSquare).toHaveCount(1);

      const checkBox = await checkSquare.boundingBox();
      const e8Center = await getSquareCenter(page, 'e8');
      expect(checkBox).not.toBeNull();
      if (checkBox) {
        expect(e8Center.x).toBeGreaterThanOrEqual(checkBox.x);
        expect(e8Center.x).toBeLessThanOrEqual(checkBox.x + checkBox.width);
        expect(e8Center.y).toBeGreaterThanOrEqual(checkBox.y);
        expect(e8Center.y).toBeLessThanOrEqual(checkBox.y + checkBox.height);
      }
    });

    test('T1-F8-02: playing Qxf7# on SCHOLAR_PRE_MATE_FEN sets game-status to Checkmate', async ({
      page,
    }) => {
      await loadFen(page, SCHOLAR_PRE_MATE_FEN);
      await dragMove(page, 'h5', 'f7');

      await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
      await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
    });

    test('T1-F8-03: playing f7 -> g6 on PRE_STALEMATE_FEN sets game-status to Stalemate', async ({
      page,
    }) => {
      await loadFen(page, PRE_STALEMATE_FEN);
      await dragMove(page, 'f7', 'g6');

      await expect(page.getByTestId('game-status')).toHaveText(/^Stalemate$/i);
      await expect.poll(() => getCurrentFen(page)).toBe(STALEMATE_FEN);
    });

    test('T1-F8-04: loading INSUFF_K_VS_K_FEN sets game-status to Draw', async ({
      page,
    }) => {
      await loadFen(page, INSUFF_K_VS_K_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);
    });

    test('T1-F8-05: playing threefold repetition moves on board sets game-status to Draw', async ({
      page,
    }) => {
      for (const [from, to] of THREEFOLD_REPETITION_BOARD_MOVES) {
        await clickMove(page, from, to);
      }

      await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);
    });
  });
});
