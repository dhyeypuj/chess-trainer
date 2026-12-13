import { expect, test } from '@playwright/test';
import {
  AFTER_E4_FEN_PREFIX,
  ANNOTATED_NESTED_PGN,
  CUSTOM_SETUP_STALEMATE_BASE_PGN,
  INVALID_FENS,
  PROMO_CHOICE_FEN,
  SCHOLAR_MATE_FEN,
  SCHOLAR_PRE_MATE_FEN,
  SCHOLARS_MATE_PGN,
  START_FEN,
  TWENTY_TWO_MOVE_GAME_PGN,
  UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN,
  WINNING_PROMO_FEN,
} from './fixtures/positions';
import {
  attachErrorGuards,
  clickMove,
  dragMove,
  type ErrorGuards,
  expectedSvgSquareCenter,
  getBoardOrientation,
  getCurrentFen,
  getPgnInputValue,
  getSvgArrowCoords,
  getSvgCircleCoords,
  getSvgShapeCounts,
  getWhitePct,
  gotoApp,
  loadFen,
  loadPgn,
  moveNodesLocator,
  settleUi,
  waitForEngineReady,
  waitForEvalScore,
} from './helpers/chessUi';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test.describe('Tier 3 — Pairwise Cross-Feature Combinations', () => {
  let guards: ErrorGuards | undefined;

  test.beforeEach(async ({ page }) => {
    guards = attachErrorGuards(page);
    await gotoApp(page);
  });

  test.afterEach(() => {
    guards?.assertZeroErrors();
  });

  test('T3-01 (F1+F4+F3): playing 1. e4 updates FEN, live eval, and SVG engine arrow to Black reply', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await waitForEvalScore(page);

    await dragMove(page, 'e2', 'e4');
    await expect
      .poll(() => getCurrentFen(page))
      .toMatch(new RegExp(`^${escapeRegex(AFTER_E4_FEN_PREFIX)}`));

    await waitForEvalScore(page);
    // Black-to-move PV1 arrow must originate from rank 7 (y1 = -2.5) or rank 8 (y1 = -3.5)
    await expect
      .poll(async () => {
        const arrows = await getSvgArrowCoords(page);
        return arrows.some((a) => a.y1 <= -2.4);
      })
      .toBe(true);
  });

  test('T3-02 (F7+F3+F6+F5): loading annotated PGN and clicking 3. Bb5 updates SVG shapes and triggers re-eval', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, ANNOTATED_NESTED_PGN);

    await page
      .locator('[data-testid="move-tree"] [data-san="e4"]')
      .first()
      .click();
    const e4Circle = expectedSvgSquareCenter('e4', 'white');
    await expect
      .poll(async () => {
        const circles = await getSvgCircleCoords(page);
        return circles.some(
          (c) =>
            Math.abs(c.cx - e4Circle.x) < 0.05 &&
            Math.abs(c.cy - e4Circle.y) < 0.05,
        );
      })
      .toBe(true);

    await page
      .locator('[data-testid="move-tree"] [data-san="Bb5"]')
      .first()
      .click();
    const f7Circle = expectedSvgSquareCenter('f7', 'white');
    await expect
      .poll(async () => {
        const circles = await getSvgCircleCoords(page);
        return circles.some(
          (c) =>
            Math.abs(c.cx - f7Circle.x) < 0.05 &&
            Math.abs(c.cy - f7Circle.y) < 0.05,
        );
      })
      .toBe(true);

    await waitForEvalScore(page);
    await expect(
      page.locator('[data-testid="engine-multipv"] > *').filter({ hasText: /\S/ }),
    ).not.toHaveCount(0);
  });

  test('T3-03 (F2+F4+F7): promoting e7->e8=Q sets eval decisively to White and exports e8=Q in PGN', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadFen(page, WINNING_PROMO_FEN);

    await dragMove(page, 'e7', 'e8');
    await expect(page.getByTestId('promotion-dialog')).toBeVisible();
    await page.getByTestId('promotion-piece-q').click();

    await expect.poll(() => getCurrentFen(page)).toContain('4Q3/7k/');
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBeGreaterThan(90);

    await page.getByTestId('export-pgn-btn').click();
    await expect.poll(() => getPgnInputValue(page)).toContain('e8=Q');
  });

  test('T3-04 (F1+F3+F4): flipping board inverts SVG arrow coordinates while keeping eval White-normalized', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, ANNOTATED_NESTED_PGN);
    await page
      .locator('[data-testid="move-tree"] [data-san="e4"]')
      .first()
      .click();

    await waitForEvalScore(page);
    const pctBeforeFlip = await getWhitePct(page);
    expect(pctBeforeFlip).toBeGreaterThan(30);
    expect(pctBeforeFlip).toBeLessThan(70);

    await page.getByTestId('flip-board-btn').click();
    await expect.poll(() => getBoardOrientation(page)).toBe('black');

    const blackE2 = expectedSvgSquareCenter('e2', 'black');
    await expect
      .poll(async () => {
        const arrows = await getSvgArrowCoords(page);
        return arrows.some(
          (a) =>
            Math.abs(a.x1 - blackE2.x) < 0.05 &&
            Math.abs(a.y1 - blackE2.y) < 0.05,
        );
      })
      .toBe(true);

    const pctAfterFlip = await getWhitePct(page);
    expect(Math.abs(pctAfterFlip - pctBeforeFlip)).toBeLessThan(15);
  });

  test('T3-05 (F5+F3+F4): switching MultiPV 1 -> 3 expands PV lines while keeping primary arrow and eval aligned', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await page.getByTestId('multipv-select').selectOption('1');
    await waitForEvalScore(page);

    await page.getByTestId('multipv-select').selectOption('3');
    const lines = page
      .locator('[data-testid="engine-multipv"] > *')
      .filter({ hasText: /\S/ });
    await expect(lines).toHaveCount(3, { timeout: 15_000 });

    await waitForEvalScore(page);
    await expect
      .poll(async () => (await getSvgShapeCounts(page)).arrows)
      .toBeGreaterThanOrEqual(1);
  });

  test('T3-06 (F1+F6+F5): stepping back from Scholars Mate and playing g7->g6 creates sideline and resumes Playing eval', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, SCHOLARS_MATE_PGN);
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);

    await page.getByTestId('nav-prev').click();
    await page.getByTestId('nav-prev').click();
    await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

    await dragMove(page, 'g7', 'g6');
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="g6"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="Nf6"]'),
    ).toBeVisible();
    await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

    await waitForEvalScore(page);
  });

  test('T3-07 (F7+F2+F8+F4): custom SetUp PGN tests e8=Q Stalemate (50%) vs nav-prev + e8=R Playing (>80%)', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, CUSTOM_SETUP_STALEMATE_BASE_PGN);
    await expect
      .poll(() => getCurrentFen(page))
      .toBe(UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN);

    await dragMove(page, 'e7', 'e8');
    await page.getByTestId('promotion-piece-q').click();
    await expect(page.getByTestId('game-status')).toHaveText(/^Stalemate$/i);
    await expect.poll(() => getWhitePct(page)).toBe(50);

    await page.getByTestId('nav-prev').click();
    await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

    await dragMove(page, 'e7', 'e8');
    await page.getByTestId('promotion-piece-r').click();
    await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBeGreaterThan(80);
  });

  test('T3-08 (F1+F8+F4+F6): playing Qxf7# on board sets Checkmate, tree node, 100% eval, and board lock', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadFen(page, SCHOLAR_PRE_MATE_FEN);

    await dragMove(page, 'h5', 'f7');
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="Qxf7#"]'),
    ).toBeVisible();
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBe(100);

    await dragMove(page, 'a7', 'a6');
    await settleUi(page, 40);
    await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
  });

  test('T3-09 (F5+F6+F4): rapid 25-ply nav-next scrub then nav-start settles at START_FEN eval', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, TWENTY_TWO_MOVE_GAME_PGN);
    await page.getByTestId('nav-start').click();

    const navNext = page.getByTestId('nav-next');
    for (let i = 0; i < 25; i += 1) {
      await navNext.click();
      await page.waitForTimeout(15);
    }

    await page.getByTestId('nav-start').click();
    await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);

    await waitForEvalScore(page, /^[+-]?\d+\.\d{2}$/, 15_000);
    const pct = await getWhitePct(page);
    expect(pct).toBeGreaterThanOrEqual(40);
    expect(pct).toBeLessThanOrEqual(65);
  });

  test('T3-10 (F7+F1+F7): loading annotated PGN, adding board sideline Nf6, exporting and re-importing round-trips', async ({
    page,
  }) => {
    await loadPgn(page, ANNOTATED_NESTED_PGN);
    await page
      .locator('[data-testid="move-tree"] [data-san="Nf3"]')
      .first()
      .click();

    await clickMove(page, 'g8', 'f6');
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="Nf6"]'),
    ).toBeVisible();

    await page.getByTestId('export-pgn-btn').click();
    const exported = await getPgnInputValue(page);
    expect(exported).toContain('Nf6');
    expect(exported).toContain('[%cal');
    expect(exported).toContain('[%csl');
    expect(exported).toContain('[%clk');

    await page.getByTestId('reset-board-btn').click();
    await expect(moveNodesLocator(page)).toHaveCount(0);

    await loadPgn(page, exported);
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="Nf6"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="e6"]'),
    ).toBeVisible();
  });

  test('T3-11 (F5+F3+F4): toggling analysis OFF preserves node annotations and toggling ON resumes live PV arrow', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, ANNOTATED_NESTED_PGN);
    await page
      .locator('[data-testid="move-tree"] [data-san="e4"]')
      .first()
      .click();

    await page.getByTestId('analysis-toggle-btn').click();
    await expect
      .poll(async () => await getSvgShapeCounts(page))
      .toEqual({ arrows: 2, circles: 1, total: 3 });

    await page.getByTestId('analysis-toggle-btn').click();
    await waitForEvalScore(page);
    await expect
      .poll(async () => (await getSvgShapeCounts(page)).arrows)
      .toBeGreaterThanOrEqual(3);
  });

  test('T3-12 (F7+F8+F1): invalid FEN submission during Checkmate shows error and keeps Checkmate state intact', async ({
    page,
  }) => {
    await loadFen(page, SCHOLAR_MATE_FEN);
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);

    await loadFen(page, INVALID_FENS.malformedString);
    await expect(page.getByTestId('input-error')).not.toBeEmpty();
    await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
  });
});
