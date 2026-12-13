import { expect, test } from '@playwright/test';
import {
  AFTER_INSUFF_CAPTURE_FEN,
  ANNOTATED_NESTED_PGN,
  BLACK_TO_MOVE_BLACK_WINNING_FEN,
  CUSTOM_SETUP_WHITE_PGN,
  PRE_INSUFF_CAPTURE_FEN,
  SCHOLAR_MATE_FEN,
  START_FEN,
  TWENTY_TWO_MOVE_GAME_FINAL_FEN,
  TWENTY_TWO_MOVE_GAME_PGN,
  UNDERPROMO_CAPTURE_KNIGHT_MATE_FEN,
  UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN,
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
  getWhitePct,
  gotoApp,
  loadFen,
  loadPgn,
  moveNodesLocator,
  settleUi,
  waitForEngineReady,
  waitForEvalScore,
} from './helpers/chessUi';

test.describe('Tier 4 — Real-World User Study Scenarios', () => {
  let guards: ErrorGuards | undefined;

  test.beforeEach(async ({ page }) => {
    guards = attachErrorGuards(page);
    await gotoApp(page);
  });

  test.afterEach(() => {
    guards?.assertZeroErrors();
  });

  test('T4-01: Scholar Mate full interactive game, checkmate eval, board lock, and PGN export', async ({
    page,
  }) => {
    await waitForEngineReady(page);

    const moves: ReadonlyArray<readonly [string, string]> = [
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['f1', 'c4'],
      ['b8', 'c6'],
      ['d1', 'h5'],
      ['g8', 'f6'],
      ['h5', 'f7'],
    ];
    for (const [from, to] of moves) {
      await dragMove(page, from, to);
    }

    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
    await expect(
      page.locator('[data-testid="chess-board"] cg-board square.check'),
    ).toHaveCount(1);
    await expect(moveNodesLocator(page)).toHaveCount(7);
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBe(100);

    // Terminal board lock
    await dragMove(page, 'a7', 'a6');
    await settleUi(page, 40);
    await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);

    // Export complete game
    await page.getByTestId('export-pgn-btn').click();
    const exported = await getPgnInputValue(page);
    expect(exported).toContain('Qxf7#');
  });

  test('T4-02: tactical sacrifice analysis with MultiPV 3, PV1 arrow, and forced mate sequence', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await page.getByTestId('multipv-select').selectOption('3');
    await loadFen(page, WHITE_MATE_IN_2_FEN);

    await waitForEvalScore(page, /^M[12]$/, 15_000);
    await expect(
      page.locator('[data-testid="engine-multipv"] > *').filter({ hasText: /\S/ }),
    ).toHaveCount(3, { timeout: 15_000 });

    const e2Origin = expectedSvgSquareCenter('e2', 'white');
    await expect
      .poll(async () => {
        const arrows = await getSvgArrowCoords(page);
        return arrows.some(
          (a) =>
            Math.abs(a.x1 - e2Origin.x) < 0.05 &&
            Math.abs(a.y1 - e2Origin.y) < 0.05,
        );
      })
      .toBe(true);

    // 1. Qe8+
    await dragMove(page, 'e2', 'e8');
    await expect(page.getByTestId('game-status')).toHaveText(/^Check$/i);
    await waitForEvalScore(page, /^M1$/, 15_000);

    // 1... Rxe8
    await dragMove(page, 'c8', 'e8');
    await waitForEvalScore(page, /^M1$/, 15_000);

    // 2. Rxe8#
    await dragMove(page, 'e1', 'e8');
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBe(100);

    // Terminal lock
    await dragMove(page, 'g7', 'g6');
    await settleUi(page, 40);
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
  });

  test('T4-03: endgame promotion & underpromotion puzzle from [SetUp "1"] custom FEN', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, CUSTOM_SETUP_WHITE_PGN);

    // Step into 1. e8=Q sideline -> Stalemate
    await page
      .locator('[data-testid="move-tree"] [data-san="e8=Q"]')
      .first()
      .click();
    await expect(page.getByTestId('game-status')).toHaveText(/^Stalemate$/i);
    await expect.poll(() => getWhitePct(page)).toBe(50);

    // Step back to root, then select 1. e8=R!
    await page.getByTestId('nav-prev').click();
    await expect
      .poll(() => getCurrentFen(page))
      .toBe(UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN);

    await page
      .locator('[data-testid="move-tree"] [data-san="e8=R"]')
      .first()
      .click();
    await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

    const e8Origin = expectedSvgSquareCenter('e8', 'white');
    const h5Center = expectedSvgSquareCenter('h5', 'white');
    await expect
      .poll(async () => {
        const arrows = await getSvgArrowCoords(page);
        const circles = await getSvgCircleCoords(page);
        return (
          arrows.some(
            (a) =>
              Math.abs(a.x1 - e8Origin.x) < 0.05 &&
              Math.abs(a.y1 - e8Origin.y) < 0.05,
          ) &&
          circles.some(
            (c) =>
              Math.abs(c.cx - h5Center.x) < 0.05 &&
              Math.abs(c.cy - h5Center.y) < 0.05,
          )
        );
      })
      .toBe(true);

    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBeGreaterThan(80);

    // Also verify capture knight underpromotion mate
    await loadFen(page, UNDERPROMO_CAPTURE_KNIGHT_MATE_FEN);
    await dragMove(page, 'e7', 'f8');
    await page.getByTestId('promotion-piece-n').click();
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="exf8=N#"]'),
    ).toBeVisible();
    await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
  });

  test('T4-04: multi-variation opening repertoire study with nested depth-3 sideline & round-trip', async ({
    page,
  }) => {
    await loadPgn(page, ANNOTATED_NESTED_PGN);

    // Navigate into depth-3 sideline (3... e6 $6 4. d5)
    await page
      .locator('[data-testid="move-tree"] [data-san="e6"]')
      .first()
      .click();
    await page.getByTestId('nav-next').click();
    await expect(activeMoveNodeLocator(page)).toHaveAttribute(
      'data-san',
      'd5',
    );

    // Play a new custom sideline 4... exd5 on the board
    await clickMove(page, 'e6', 'd5');
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="exd5"]'),
    ).toBeVisible();

    // Export -> reset -> re-import and verify round-trip
    await page.getByTestId('export-pgn-btn').click();
    const exported = await getPgnInputValue(page);
    expect(exported).toContain('exd5');
    expect(exported).toContain('[%cal');
    expect(exported).toContain('[%csl');

    await page.getByTestId('reset-board-btn').click();
    await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);

    await loadPgn(page, exported);
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="exd5"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="move-tree"] [data-san="Bb5"]'),
    ).toBeVisible();
  });

  test('T4-05: rapid 22-move game scrubbing session settles with zero stale eval leak', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadPgn(page, TWENTY_TWO_MOVE_GAME_PGN);
    await page.getByTestId('nav-start').click();

    const navNext = page.getByTestId('nav-next');
    const navPrev = page.getByTestId('nav-prev');

    // Forward 44 plies
    for (let i = 0; i < 44; i += 1) {
      await navNext.click();
      await page.waitForTimeout(10);
    }

    // Jump start, forward 20, jump end, back 15, jump end
    await page.getByTestId('nav-start').click();
    for (let i = 0; i < 20; i += 1) {
      await navNext.click();
      await page.waitForTimeout(10);
    }
    await page.getByTestId('nav-end').click();
    for (let i = 0; i < 15; i += 1) {
      await navPrev.click();
      await page.waitForTimeout(10);
    }
    await page.getByTestId('nav-end').click();

    await expect
      .poll(() => getCurrentFen(page))
      .toBe(TWENTY_TWO_MOVE_GAME_FINAL_FEN);
    await expect(activeMoveNodeLocator(page)).toHaveAttribute(
      'data-san',
      'Kh7',
    );

    await waitForEvalScore(page, /^(?:\+\d+\.\d{2}|M\d+)$/, 15_000);
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBeGreaterThan(54);
  });

  test('T4-06: stalemate and draw defense study with flipped Black orientation and synchronized eval bar', async ({
    page,
  }) => {
    await waitForEngineReady(page);
    await loadFen(page, BLACK_TO_MOVE_BLACK_WINNING_FEN);

    await page.getByTestId('flip-board-btn').click();
    await expect.poll(() => getBoardOrientation(page)).toBe('black');

    // EvalBar remains White-normalized even with Black at bottom
    await waitForEvalScore(page, /^(?:-\d+\.\d{2}|-M\d+)$/, 15_000);
    await expect
      .poll(() => getWhitePct(page), { timeout: 15_000 })
      .toBeLessThan(15);

    // Load insufficient material capture position while flipped
    await loadFen(page, PRE_INSUFF_CAPTURE_FEN);
    await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

    // Execute Kxb1 using orientation-aware coordinates
    const a1Center = await getSquareCenter(page, 'a1');
    const b1Center = await getSquareCenter(page, 'b1');
    await page.mouse.click(a1Center.x, a1Center.y);
    await page.mouse.click(b1Center.x, b1Center.y);

    await expect
      .poll(() => getCurrentFen(page))
      .toBe(AFTER_INSUFF_CAPTURE_FEN);
    await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);
    await expect(page.getByTestId('eval-score')).toHaveText('0.00', {
      timeout: 15_000,
    });
    await expect.poll(() => getWhitePct(page)).toBe(50);

    // Terminal lock
    await dragMove(page, 'c3', 'c4');
    await settleUi(page, 40);
    await expect
      .poll(() => getCurrentFen(page))
      .toBe(AFTER_INSUFF_CAPTURE_FEN);
  });
});
