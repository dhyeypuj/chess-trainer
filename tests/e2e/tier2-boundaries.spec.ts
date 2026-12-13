import { expect, test } from '@playwright/test';
import {
  ANNOTATED_NESTED_PGN,
  BLACK_PROMO_FEN,
  BLACK_TO_MOVE_BLACK_M1_FEN,
  BLACK_TO_MOVE_BLACK_M2_FEN,
  BLACK_TO_MOVE_BLACK_WINNING_FEN,
  BLACK_TO_MOVE_WHITE_M1_FEN,
  BLACK_TO_MOVE_WHITE_WINNING_FEN,
  CASTLING_BLOCKED_THROUGH_CHECK_FEN,
  CUSTOM_SETUP_BLACK_PGN,
  CUSTOM_SETUP_WHITE_PGN,
  EN_PASSANT_PINNED_FEN,
  FEW_LEGAL_MOVES_FEN,
  FOOL_MATE_FEN,
  INSUFF_KB_VS_K_FEN,
  INSUFF_KN_VS_K_FEN,
  INVALID_FENS,
  MALFORMED_ANNOTATION_PGN,
  MALFORMED_PGNS,
  PRE_INSUFF_CAPTURE_FEN,
  AFTER_INSUFF_CAPTURE_FEN,
  PROMO_CHOICE_FEN,
  SCHOLAR_MATE_FEN,
  SCHOLARS_MATE_PGN,
  STALEMATE_FEN,
  START_FEN,
  THREEFOLD_REPETITION_BOARD_MOVES,
  TWENTY_TWO_MOVE_GAME_FINAL_FEN,
  TWENTY_TWO_MOVE_GAME_PGN,
  UNDERPROMO_BISHOP_MATE_FEN,
  UNDERPROMO_CAPTURE_KNIGHT_MATE_FEN,
  UNDERPROMO_KNIGHT_MATE_FEN,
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

test.describe('Tier 2 — Boundary & Corner Cases (F1–F8)', () => {
  let guards: ErrorGuards | undefined;

  test.beforeEach(async ({ page }) => {
    guards = attachErrorGuards(page);
    await gotoApp(page);
  });

  test.afterEach(() => {
    guards?.assertZeroErrors();
  });

  // =========================================================================
  // F1 Boundaries (5 tests)
  // =========================================================================
  test.describe('F1 Boundaries: Illegal Moves & Board Limits', () => {
    test('T2-F1-01: illegal move e2 -> e5 and e1 -> e8 snap back with unchanged FEN', async ({
      page,
    }) => {
      await dragMove(page, 'e2', 'e5');
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);

      await dragMove(page, 'e1', 'e8');
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });

    test('T2-F1-02: horizontally pinned en passant e5 -> d6 is rejected', async ({
      page,
    }) => {
      await loadFen(page, EN_PASSANT_PINNED_FEN);
      await expect.poll(() => getCurrentFen(page)).toBe(EN_PASSANT_PINNED_FEN);

      await dragMove(page, 'e5', 'd6');
      await settleUi(page, 40);

      await expect.poll(() => getCurrentFen(page)).toBe(EN_PASSANT_PINNED_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });

    test('T2-F1-03: castling through check e1 -> g1 is rejected while O-O-O e1 -> c1 succeeds', async ({
      page,
    }) => {
      await loadFen(page, CASTLING_BLOCKED_THROUGH_CHECK_FEN);
      await expect
        .poll(() => getCurrentFen(page))
        .toBe(CASTLING_BLOCKED_THROUGH_CHECK_FEN);

      await dragMove(page, 'e1', 'g1');
      await settleUi(page, 40);
      await expect
        .poll(() => getCurrentFen(page))
        .toBe(CASTLING_BLOCKED_THROUGH_CHECK_FEN);

      await dragMove(page, 'e1', 'c1');
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="O-O-O"]'),
      ).toBeVisible();
    });

    test('T2-F1-04: dragging Black piece e7 -> e5 on White turn is rejected', async ({
      page,
    }) => {
      await dragMove(page, 'e7', 'e5');
      await settleUi(page, 40);

      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });

    test('T2-F1-05: dropping piece outside cg-board bounds reverts cleanly with zero errors', async ({
      page,
    }) => {
      const boardBox = await page
        .locator('[data-testid="chess-board"] cg-board')
        .boundingBox();
      expect(boardBox).not.toBeNull();
      const e2 = await getSquareCenter(page, 'e2');

      await page.mouse.move(e2.x, e2.y);
      await page.mouse.down();
      await page.mouse.move(
        Math.max(0, (boardBox?.x ?? 50) - 40),
        Math.max(0, (boardBox?.y ?? 50) - 40),
        { steps: 8 },
      );
      await settleUi(page, 20);
      await page.mouse.up();
      await settleUi(page, 40);

      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });
  });

  // =========================================================================
  // F2 Boundaries (6 tests)
  // =========================================================================
  test.describe('F2 Boundaries: Promotion Cancel & Underpromotions', () => {
    test('T2-F2-01: pressing Escape cancels promotion-dialog and reverts pawn to e7', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'e8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect.poll(() => getCurrentFen(page)).toBe(PROMO_CHOICE_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });

    test('T2-F2-02: clicking promotion-cancel closes dialog and reverts pawn to e7', async ({
      page,
    }) => {
      await loadFen(page, PROMO_CHOICE_FEN);
      await dragMove(page, 'e7', 'e8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();

      await page.getByTestId('promotion-cancel').click();
      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect.poll(() => getCurrentFen(page)).toBe(PROMO_CHOICE_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });

    test('T2-F2-03: underpromotion to knight f7 -> f8=N# yields Checkmate', async ({
      page,
    }) => {
      await loadFen(page, UNDERPROMO_KNIGHT_MATE_FEN);
      await dragMove(page, 'f7', 'f8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();

      await page.getByTestId('promotion-piece-n').click();
      await expect(page.getByTestId('promotion-dialog')).toBeHidden();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="f8=N#"]'),
      ).toBeVisible();
      await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    });

    test('T2-F2-04: capture underpromotion e7 -> f8=N# yields Checkmate', async ({
      page,
    }) => {
      await loadFen(page, UNDERPROMO_CAPTURE_KNIGHT_MATE_FEN);
      await dragMove(page, 'e7', 'f8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();

      await page.getByTestId('promotion-piece-n').click();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="exf8=N#"]'),
      ).toBeVisible();
      await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    });

    test('T2-F2-05: underpromotion e7 -> e8=R keeps Playing while e8=Q causes Stalemate', async ({
      page,
    }) => {
      await loadFen(page, UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN);
      await dragMove(page, 'e7', 'e8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-r').click();

      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=R"]'),
      ).toBeVisible();
      await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

      await loadFen(page, UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN);
      await dragMove(page, 'e7', 'e8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-q').click();

      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e8=Q"]'),
      ).toBeVisible();
      await expect(page.getByTestId('game-status')).toHaveText(/^Stalemate$/i);
    });

    test('T2-F2-06: Black 1st-rank promotion e2 -> e1=Q and White d7 -> d8=B# Checkmate', async ({
      page,
    }) => {
      await loadFen(page, BLACK_PROMO_FEN);
      await dragMove(page, 'e2', 'e1');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-q').click();

      await expect(
        page.locator('[data-testid="move-tree"] [data-san="e1=Q"]'),
      ).toBeVisible();

      await loadFen(page, UNDERPROMO_BISHOP_MATE_FEN);
      await dragMove(page, 'd7', 'd8');
      await expect(page.getByTestId('promotion-dialog')).toBeVisible();
      await page.getByTestId('promotion-piece-b').click();

      await expect(
        page.locator('[data-testid="move-tree"] [data-san="d8=B#"]'),
      ).toBeVisible();
      await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    });
  });

  // =========================================================================
  // F3 Boundaries (5 tests)
  // =========================================================================
  test.describe('F3 Boundaries: SVG Shape Edge Cases', () => {
    test('T2-F3-01: disabling analysis on unannotated START_FEN leaves svg.cg-shapes empty', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('analysis-toggle-btn').click();

      await expect
        .poll(async () => (await getSvgShapeCounts(page)).total)
        .toBe(0);
    });

    test('T2-F3-02: node 3. Bb5 renders all 4 arrow colors and 4 highlight colors (8 shapes)', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('analysis-toggle-btn').click();

      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="Bb5"]')
        .first()
        .click();

      await expect
        .poll(async () => await getSvgShapeCounts(page))
        .toEqual({ arrows: 4, circles: 4, total: 8 });

      const arrows = await getSvgArrowCoords(page);
      const circles = await getSvgCircleCoords(page);
      const arrowColors = new Set(arrows.map((a) => a.stroke));
      const circleColors = new Set(circles.map((c) => c.stroke));
      expect(arrowColors.size).toBe(4);
      expect(circleColors.size).toBe(4);
    });

    test('T2-F3-03: malformed [%cal Xz9z9,Ge2e4] degrades gracefully without console/page errors', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('analysis-toggle-btn').click();

      await loadPgn(page, MALFORMED_ANNOTATION_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();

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
    });

    test('T2-F3-04: flipping board orientation inverts SVG arrow coordinates', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('analysis-toggle-btn').click();

      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();

      const whiteE2 = expectedSvgSquareCenter('e2', 'white');
      await expect
        .poll(async () => {
          const arrows = await getSvgArrowCoords(page);
          return arrows.some(
            (a) =>
              Math.abs(a.x1 - whiteE2.x) < 0.05 &&
              Math.abs(a.y1 - whiteE2.y) < 0.05,
          );
        })
        .toBe(true);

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
    });

    test('T2-F3-05: toggling analysis OFF on 1. e4 keeps [%cal Ge2e4,Yd2d4] and [%csl Ge4]', async ({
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
    });
  });

  // =========================================================================
  // F4 Boundaries (6 tests)
  // =========================================================================
  test.describe('F4 Boundaries: Perspective Normalization & Mate 0', () => {
    test('T2-F4-01: Black-to-move Black winning normalizes negative eval, white-pct < 15, W < L', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, BLACK_TO_MOVE_BLACK_WINNING_FEN);

      await waitForEvalScore(page, /^(?:-\d+\.\d{2}|-M\d+)$/, 15_000);
      await expect
        .poll(() => getWhitePct(page), { timeout: 15_000 })
        .toBeLessThan(15);

      const wdlText = ((await page.getByTestId('eval-wdl').textContent()) ?? '').trim();
      const { win, loss } = parseWdlText(wdlText);
      expect(loss).toBeGreaterThan(win);
    });

    test('T2-F4-02: Black-to-move White winning normalizes positive eval, white-pct > 85, W > L', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, BLACK_TO_MOVE_WHITE_WINNING_FEN);

      await waitForEvalScore(page, /^(?:\+\d+\.\d{2}|M\d+)$/, 15_000);
      await expect
        .poll(() => getWhitePct(page), { timeout: 15_000 })
        .toBeGreaterThan(85);

      const wdlText = ((await page.getByTestId('eval-wdl').textContent()) ?? '').trim();
      const { win, loss } = parseWdlText(wdlText);
      expect(win).toBeGreaterThan(loss);
    });

    test('T2-F4-03: Black-to-move forced mate for White shows positive M2 and white-pct > 99', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, BLACK_TO_MOVE_WHITE_M1_FEN);

      await waitForEvalScore(page, /^M[12]$/, 15_000);
      expect(await getWhitePct(page)).toBeGreaterThan(99);
    });

    test('T2-F4-04: Black-to-move forced mate for Black shows negative -M2/-M1 and white-pct < 1', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, BLACK_TO_MOVE_BLACK_M2_FEN);

      await waitForEvalScore(page, /^-M[12]$/, 15_000);
      expect(await getWhitePct(page)).toBeLessThan(1);
    });

    test('T2-F4-05: terminal mate 0 with Black to move (SCHOLAR_MATE_FEN) resolves white-pct >= 99', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, SCHOLAR_MATE_FEN);

      await expect
        .poll(() => getWhitePct(page), { timeout: 15_000 })
        .toBeGreaterThanOrEqual(99);
      const score = ((await page.getByTestId('eval-score').textContent()) ?? '').trim();
      expect(score.startsWith('-')).toBe(false);
    });

    test('T2-F4-06: terminal mate 0 with White to move (FOOL_MATE_FEN) resolves white-pct <= 1', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadFen(page, FOOL_MATE_FEN);

      await expect
        .poll(() => getWhitePct(page), { timeout: 15_000 })
        .toBeLessThanOrEqual(1);
    });
  });

  // =========================================================================
  // F5 Boundaries (5 tests)
  // =========================================================================
  test.describe('F5 Boundaries: Rapid Scrubbing & searchId Fencing', () => {
    test('T2-F5-01: >=20 rapid sequential nav-next moves (44 plies) settle on final FEN eval without stale leak', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadPgn(page, TWENTY_TWO_MOVE_GAME_PGN);
      await page.getByTestId('nav-start').click();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);

      const navNext = page.getByTestId('nav-next');
      for (let ply = 0; ply < 44; ply += 1) {
        await navNext.click();
        await page.waitForTimeout(15);
      }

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

      await page.waitForTimeout(800);
      await expect(page.getByTestId('eval-score')).toHaveText(
        /^(?:\+\d+\.\d{2}|M\d+)$/,
      );
      expect(await getWhitePct(page)).toBeGreaterThan(54);
    });

    test('T2-F5-02: >=20 rapid alternating FEN loads settle cleanly on final position with zero stale polarity leak', async ({
      page,
    }) => {
      await waitForEngineReady(page);

      const sequence = [
        BLACK_TO_MOVE_WHITE_WINNING_FEN,
        BLACK_TO_MOVE_BLACK_WINNING_FEN,
        WHITE_MATE_IN_2_FEN,
        BLACK_TO_MOVE_BLACK_M1_FEN,
      ];

      for (let i = 0; i < 21; i += 1) {
        await loadFen(page, sequence[i % sequence.length]);
        await page.waitForTimeout(25);
      }
      await loadFen(page, BLACK_TO_MOVE_BLACK_M2_FEN);

      await expect
        .poll(() => getCurrentFen(page))
        .toBe(BLACK_TO_MOVE_BLACK_M2_FEN);

      await waitForEvalScore(page, /^-M[12]$/, 15_000);
      expect(await getWhitePct(page)).toBeLessThan(1);

      await page.waitForTimeout(1_000);
      expect(await getWhitePct(page)).toBeLessThan(1);
    });

    test('T2-F5-03: rapidly switching multipv-select converges cleanly to 3 lines', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      const select = page.getByTestId('multipv-select');

      for (const pv of ['1', '3', '2', '1', '3']) {
        await select.selectOption(pv);
        await page.waitForTimeout(30);
      }

      const lines = page
        .locator('[data-testid="engine-multipv"] > *')
        .filter({ hasText: /\S/ });
      await expect(lines).toHaveCount(3, { timeout: 15_000 });
    });

    test('T2-F5-04: multipv-select 3 on FEW_LEGAL_MOVES_FEN (1 legal move) renders 1 line without error', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await page.getByTestId('multipv-select').selectOption('3');
      await loadFen(page, FEW_LEGAL_MOVES_FEN);

      await waitForEvalScore(page, /^M[12]$/, 15_000);
      const lines = page
        .locator('[data-testid="engine-multipv"] > *')
        .filter({ hasText: /\S/ });
      await expect(lines).toHaveCount(1, { timeout: 15_000 });
    });

    test('T2-F5-05: toggling analysis OFF mid-search during rapid scrubbing halts eval mutations', async ({
      page,
    }) => {
      await waitForEngineReady(page);
      await loadPgn(page, TWENTY_TWO_MOVE_GAME_PGN);
      await page.getByTestId('nav-start').click();

      for (let i = 0; i < 6; i += 1) {
        await page.getByTestId('nav-next').click();
        await page.waitForTimeout(15);
      }

      await page.getByTestId('analysis-toggle-btn').click();
      await expect(page.getByTestId('engine-status')).toHaveText(
        /^(ready|idle)$/i,
        { timeout: 10_000 },
      );

      const snapshotScore = (
        (await page.getByTestId('eval-score').textContent()) ?? ''
      ).trim();
      await page.waitForTimeout(600);
      const afterWaitScore = (
        (await page.getByTestId('eval-score').textContent()) ?? ''
      ).trim();
      expect(afterWaitScore).toBe(snapshotScore);
    });
  });

  // =========================================================================
  // F6 Boundaries (5 tests)
  // =========================================================================
  test.describe('F6 Boundaries: Deep Sidelines & Nav Limits', () => {
    test('T2-F6-01: nested depth >= 3 sideline node e6 is clickable and advances to 4. d5', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);

      const e6Node = page
        .locator('[data-testid="move-tree"] [data-san="e6"]')
        .first();
      await expect(e6Node).toBeVisible();
      await e6Node.click();
      await expect(e6Node).toHaveAttribute('data-active', 'true');

      await page.getByTestId('nav-next').click();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'd5',
      );
    });

    test('T2-F6-02: Black 1... numbering in ANNOTATED_NESTED_PGN and CUSTOM_SETUP_BLACK_PGN navigates accurately', async ({
      page,
    }) => {
      await loadPgn(page, ANNOTATED_NESTED_PGN);
      await expect(page.getByTestId('move-tree')).toContainText(/1\.\.\./);

      await loadPgn(page, CUSTOM_SETUP_BLACK_PGN);
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="exf1=Q+"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="Kf7"]'),
      ).toBeVisible();
    });

    test('T2-F6-03: nav-start at root and nav-end at leaf are safe no-ops', async ({
      page,
    }) => {
      await loadPgn(page, SCHOLARS_MATE_PGN);
      await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);

      await page.getByTestId('nav-end').click();
      await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);

      await page.getByTestId('nav-start').click();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await page.getByTestId('nav-start').click();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
    });

    test('T2-F6-04: adding sideline c5 from 1. e4 retains mainline Qxf7# and nav-end reaches leaf', async ({
      page,
    }) => {
      await loadPgn(page, SCHOLARS_MATE_PGN);
      await page
        .locator('[data-testid="move-tree"] [data-san="e4"]')
        .first()
        .click();

      await dragMove(page, 'c7', 'c5');
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="c5"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="move-tree"] [data-san="Qxf7#"]'),
      ).toBeVisible();

      await page.getByTestId('nav-end').click();
      await expect(activeMoveNodeLocator(page)).toHaveCount(1);
    });

    test('T2-F6-05: empty root move-tree handles all 4 nav buttons as safe no-ops', async ({
      page,
    }) => {
      await expect(moveNodesLocator(page)).toHaveCount(0);

      await page.getByTestId('nav-start').click();
      await page.getByTestId('nav-prev').click();
      await page.getByTestId('nav-next').click();
      await page.getByTestId('nav-end').click();

      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      await expect(moveNodesLocator(page)).toHaveCount(0);
    });
  });

  // =========================================================================
  // F7 Boundaries (6 tests)
  // =========================================================================
  test.describe('F7 Boundaries: Invalid FEN/PGN & Custom SetUp', () => {
    test('T2-F7-01: invalid FEN with two White kings or back-rank pawn shows input-error and preserves FEN', async ({
      page,
    }) => {
      await loadFen(page, INVALID_FENS.twoWhiteKings);
      await expect(page.getByTestId('input-error')).not.toBeEmpty();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);

      await loadFen(page, INVALID_FENS.pawnOnBackRank);
      await expect(page.getByTestId('input-error')).not.toBeEmpty();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
    });

    test('T2-F7-02: invalid FEN missing White or Black king shows input-error and preserves FEN', async ({
      page,
    }) => {
      await loadFen(page, INVALID_FENS.missingWhiteKing);
      await expect(page.getByTestId('input-error')).not.toBeEmpty();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);

      await loadFen(page, INVALID_FENS.missingBlackKing);
      await expect(page.getByTestId('input-error')).not.toBeEmpty();
      await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
    });

    test('T2-F7-03: malformed rank sums, opponent in check, malformed string, empty FEN show input-error', async ({
      page,
    }) => {
      for (const badFen of [
        INVALID_FENS.illegalRankSumTooLong,
        INVALID_FENS.illegalRankSumTooShort,
        INVALID_FENS.opponentKingInCheck,
        INVALID_FENS.malformedString,
        INVALID_FENS.badTurnToken,
        INVALID_FENS.emptyString,
      ]) {
        await loadFen(page, START_FEN);
        await expect(page.getByTestId('input-error')).toBeEmpty();

        await loadFen(page, badFen);
        await expect(page.getByTestId('input-error')).not.toBeEmpty();
        await expect.poll(() => getCurrentFen(page)).toBe(START_FEN);
      }
    });

    test('T2-F7-04: malformed PGN unclosedVariation shows input-error and preserves prior tree', async ({
      page,
    }) => {
      await loadPgn(page, SCHOLARS_MATE_PGN);
      await expect(moveNodesLocator(page)).toHaveCount(7);

      await loadPgn(page, MALFORMED_PGNS.unclosedVariation);
      await expect(page.getByTestId('input-error')).not.toBeEmpty();
      await expect(moveNodesLocator(page)).toHaveCount(7);
      await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
    });

    test('T2-F7-05: malformed PGNs (illegalMove, garbageTokens, emptyString, invalidSetupFen) show input-error', async ({
      page,
    }) => {
      for (const badPgn of [
        MALFORMED_PGNS.illegalMove,
        MALFORMED_PGNS.garbageTokens,
        MALFORMED_PGNS.emptyString,
        MALFORMED_PGNS.invalidSetupFen,
      ]) {
        await loadPgn(page, SCHOLARS_MATE_PGN);
        await expect(page.getByTestId('input-error')).toBeEmpty();
        await expect(moveNodesLocator(page)).toHaveCount(7);

        await loadPgn(page, badPgn);
        await expect(page.getByTestId('input-error')).not.toBeEmpty();
        await expect(moveNodesLocator(page)).toHaveCount(7);
        await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
      }
    });

    test('T2-F7-06: custom [SetUp "1"] White and Black PGNs load setup FEN at root and play to end', async ({
      page,
    }) => {
      await loadPgn(page, CUSTOM_SETUP_WHITE_PGN);
      await page.getByTestId('nav-start').click();
      await expect
        .poll(() => getCurrentFen(page))
        .toBe(UNDERPROMO_ROOK_AVOIDS_STALEMATE_FEN);

      await page.getByTestId('nav-end').click();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Kf5',
      );

      await loadPgn(page, CUSTOM_SETUP_BLACK_PGN);
      await page.getByTestId('nav-start').click();
      await expect.poll(() => getCurrentFen(page)).toBe(BLACK_PROMO_FEN);

      await page.getByTestId('nav-end').click();
      await expect(activeMoveNodeLocator(page)).toHaveAttribute(
        'data-san',
        'Kf7',
      );
    });
  });

  // =========================================================================
  // F8 Boundaries (5 tests)
  // =========================================================================
  test.describe('F8 Boundaries: Terminal Board Locks & Draw Variants', () => {
    test('T2-F8-01: terminal board lock on Checkmate rejects further moves', async ({
      page,
    }) => {
      await loadFen(page, SCHOLAR_MATE_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);

      await dragMove(page, 'a7', 'a6');
      await clickMove(page, 'f6', 'e4');
      await settleUi(page, 40);

      await expect.poll(() => getCurrentFen(page)).toBe(SCHOLAR_MATE_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Checkmate$/i);
    });

    test('T2-F8-02: terminal board lock on Stalemate rejects further moves', async ({
      page,
    }) => {
      await loadFen(page, STALEMATE_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Stalemate$/i);

      await dragMove(page, 'h8', 'g8');
      await settleUi(page, 40);

      await expect.poll(() => getCurrentFen(page)).toBe(STALEMATE_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Stalemate$/i);
    });

    test('T2-F8-03: insufficient material K+N vs K and K+B vs K report Draw and lock board', async ({
      page,
    }) => {
      await loadFen(page, INSUFF_KN_VS_K_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);
      await dragMove(page, 'g1', 'f3');
      await settleUi(page, 40);
      await expect.poll(() => getCurrentFen(page)).toBe(INSUFF_KN_VS_K_FEN);

      await loadFen(page, INSUFF_KB_VS_K_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);
      await dragMove(page, 'g1', 'e3');
      await settleUi(page, 40);
      await expect.poll(() => getCurrentFen(page)).toBe(INSUFF_KB_VS_K_FEN);
    });

    test('T2-F8-04: capture Kxb1 into insufficient material transitions Playing -> Draw and locks board', async ({
      page,
    }) => {
      await loadFen(page, PRE_INSUFF_CAPTURE_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Playing$/i);

      await dragMove(page, 'a1', 'b1');
      await expect
        .poll(() => getCurrentFen(page))
        .toBe(AFTER_INSUFF_CAPTURE_FEN);
      await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);

      await dragMove(page, 'c3', 'c4');
      await settleUi(page, 40);
      await expect
        .poll(() => getCurrentFen(page))
        .toBe(AFTER_INSUFF_CAPTURE_FEN);
    });

    test('T2-F8-05: 3-fold repetition via board moves triggers Draw and locks board', async ({
      page,
    }) => {
      for (const [from, to] of THREEFOLD_REPETITION_BOARD_MOVES) {
        await clickMove(page, from, to);
      }

      await expect(page.getByTestId('game-status')).toHaveText(/^Draw$/i);
      const fenAtDraw = await getCurrentFen(page);

      await clickMove(page, 'e2', 'e4');
      await settleUi(page, 40);
      await expect.poll(() => getCurrentFen(page)).toBe(fenAtDraw);
    });
  });
});
