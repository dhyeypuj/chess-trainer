import { expect, type Page } from '@playwright/test';

export interface ErrorGuards {
  consoleErrors: string[];
  pageErrors: string[];
  assertZeroErrors: () => void;
}

export interface SvgShapeCounts {
  arrows: number;
  circles: number;
  total: number;
}

export interface SvgArrowCoords {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string | null;
}

export interface SvgCircleCoords {
  cx: number;
  cy: number;
  r: number;
  stroke: string | null;
}

export interface WdlReadout {
  win: number;
  draw: number;
  loss: number;
}

export function attachErrorGuards(page: Page): ErrorGuards {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err instanceof Error ? err.message : String(err));
  });

  const assertZeroErrors = (): void => {
    expect(
      consoleErrors,
      `Expected zero browser console errors, got:\n${consoleErrors.join('\n')}`,
    ).toEqual([]);
    expect(
      pageErrors,
      `Expected zero uncaught page errors, got:\n${pageErrors.join('\n')}`,
    ).toEqual([]);
  };

  return { consoleErrors, pageErrors, assertZeroErrors };
}

export async function gotoApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect(
    page.locator('[data-testid="chess-board"] cg-board'),
  ).toBeVisible();
  await expect(page.getByTestId('engine-status')).not.toHaveText(/error/i);
}

export async function waitForEngineReady(
  page: Page,
  timeout = 20_000,
): Promise<void> {
  await expect(page.getByTestId('engine-status')).toHaveText(
    /^(ready|searching)$/i,
    { timeout },
  );
}

export async function getBoardOrientation(
  page: Page,
): Promise<'white' | 'black'> {
  const cgWrap = page
    .locator(
      '[data-testid="chess-board"] .cg-wrap, [data-testid="chess-board"].cg-wrap',
    )
    .first();
  await expect(cgWrap).toBeVisible();
  const isBlack = await cgWrap.evaluate((el) =>
    el.classList.contains('orientation-black'),
  );
  return isBlack ? 'black' : 'white';
}

export async function getSquareCenter(
  page: Page,
  square: string,
): Promise<{ x: number; y: number }> {
  if (!/^[a-h][1-8]$/.test(square)) {
    throw new Error(`Invalid algebraic square: "${square}"`);
  }

  const board = page.locator('[data-testid="chess-board"] cg-board');
  await expect(board).toBeVisible();
  const box = await board.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    throw new Error('cg-board bounding box not available');
  }

  const orientation = await getBoardOrientation(page);
  const isBlack = orientation === 'black';

  const file = square.charCodeAt(0) - 97; // 'a'..'h' -> 0..7
  const rank = square.charCodeAt(1) - 49; // '1'..'8' -> 0..7
  const col = isBlack ? 7 - file : file;
  const row = isBlack ? rank : 7 - rank;

  return {
    x: box.x + (col + 0.5) * (box.width / 8),
    y: box.y + (row + 0.5) * (box.height / 8),
  };
}

export async function settleUi(page: Page, delayMs = 30): Promise<void> {
  await page.evaluate(
    (ms) =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, ms)),
        );
      }),
    delayMs,
  );
}

export async function dragMove(
  page: Page,
  from: string,
  to: string,
): Promise<void> {
  const fromPt = await getSquareCenter(page, from);
  const toPt = await getSquareCenter(page, to);

  await page.mouse.move(fromPt.x, fromPt.y);
  await page.mouse.down();
  await page.mouse.move(toPt.x, toPt.y, { steps: 10 });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  await page.mouse.up();
  await settleUi(page, 20);
}

export async function clickMove(
  page: Page,
  from: string,
  to: string,
): Promise<void> {
  const fromPt = await getSquareCenter(page, from);
  const toPt = await getSquareCenter(page, to);

  await page.mouse.click(fromPt.x, fromPt.y);
  await page.mouse.click(toPt.x, toPt.y);
  await settleUi(page, 20);
}

export async function loadFen(page: Page, fen: string): Promise<void> {
  await page.getByTestId('fen-input').fill(fen);
  await page.getByTestId('load-fen-btn').click();
}

export async function loadPgn(page: Page, pgn: string): Promise<void> {
  await page.getByTestId('pgn-input').fill(pgn);
  await page.getByTestId('load-pgn-btn').click();
}

export async function getCurrentFen(page: Page): Promise<string> {
  const loc = page.getByTestId('current-fen');
  const tagName = await loc.evaluate((el) => el.tagName.toLowerCase());
  if (tagName === 'input' || tagName === 'textarea') {
    return (await loc.inputValue()).trim();
  }
  return ((await loc.textContent()) ?? '').trim();
}

export async function getPgnInputValue(page: Page): Promise<string> {
  const loc = page.getByTestId('pgn-input');
  const tagName = await loc.evaluate((el) => el.tagName.toLowerCase());
  if (tagName === 'input' || tagName === 'textarea') {
    return (await loc.inputValue()).trim();
  }
  return ((await loc.textContent()) ?? '').trim();
}

export async function getWhitePct(page: Page): Promise<number> {
  const attr = await page
    .getByTestId('eval-bar')
    .getAttribute('data-white-pct');
  const parsed = Number(attr);
  if (attr === null || Number.isNaN(parsed)) {
    throw new Error(`Invalid data-white-pct attribute on eval-bar: "${attr}"`);
  }
  return parsed;
}

export async function getSvgShapeCounts(page: Page): Promise<SvgShapeCounts> {
  return page.locator('[data-testid="chess-board"]').evaluate((root) => {
    const arrows = root.querySelectorAll(
      'svg.cg-shapes > g line, svg.cg-shapes-below > g line',
    ).length;
    const circles = root.querySelectorAll(
      'svg.cg-shapes > g circle, svg.cg-shapes-below > g circle',
    ).length;
    const total = root.querySelectorAll(
      'svg.cg-shapes > g line, svg.cg-shapes > g circle, svg.cg-shapes > g rect, svg.cg-shapes > g path, svg.cg-shapes-below > g line, svg.cg-shapes-below > g circle, svg.cg-shapes-below > g rect, svg.cg-shapes-below > g path',
    ).length;
    return { arrows, circles, total };
  });
}

export async function getSvgArrowCoords(page: Page): Promise<SvgArrowCoords[]> {
  return page.locator('[data-testid="chess-board"]').evaluate((root) => {
    const lines = Array.from(
      root.querySelectorAll(
        'svg.cg-shapes > g line, svg.cg-shapes-below > g line',
      ),
    );
    return lines.map((line) => ({
      x1: Number(line.getAttribute('x1') ?? 'NaN'),
      y1: Number(line.getAttribute('y1') ?? 'NaN'),
      x2: Number(line.getAttribute('x2') ?? 'NaN'),
      y2: Number(line.getAttribute('y2') ?? 'NaN'),
      stroke: line.getAttribute('stroke'),
    }));
  });
}

export async function getSvgCircleCoords(
  page: Page,
): Promise<SvgCircleCoords[]> {
  return page.locator('[data-testid="chess-board"]').evaluate((root) => {
    const circles = Array.from(
      root.querySelectorAll(
        'svg.cg-shapes > g circle, svg.cg-shapes-below > g circle',
      ),
    );
    return circles.map((circle) => ({
      cx: Number(circle.getAttribute('cx') ?? 'NaN'),
      cy: Number(circle.getAttribute('cy') ?? 'NaN'),
      r: Number(circle.getAttribute('r') ?? 'NaN'),
      stroke: circle.getAttribute('stroke'),
    }));
  });
}

export function expectedSvgSquareCenter(
  square: string,
  orientation: 'white' | 'black',
): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = square.charCodeAt(1) - 49;
  const uFile = orientation === 'black' ? 7 - file : file;
  const uRank = orientation === 'black' ? 7 - rank : rank;
  return {
    x: uFile - 3.5,
    y: 3.5 - uRank,
  };
}

export async function waitForEvalScore(
  page: Page,
  regex: RegExp = /^[+-]?\d+\.\d{2}$|^-?M\d+$/,
  timeout = 15_000,
): Promise<string> {
  const scoreEl = page.getByTestId('eval-score');
  await expect(scoreEl).toHaveText(regex, { timeout });
  return ((await scoreEl.textContent()) ?? '').trim();
}

export function parseWdlText(raw: string): WdlReadout {
  const match = raw.match(/W\s*(\d+(?:\.\d+)?)%.*?D\s*(\d+(?:\.\d+)?)%.*?L\s*(\d+(?:\.\d+)?)%/i);
  if (!match) {
    throw new Error(`Unable to parse WDL readout: "${raw}"`);
  }
  return {
    win: Number(match[1]),
    draw: Number(match[2]),
    loss: Number(match[3]),
  };
}

export async function ensureAnalysisEnabled(
  page: Page,
  enabled: boolean,
): Promise<void> {
  const toggleBtn = page.getByTestId('analysis-toggle-btn');
  const pressed = await toggleBtn.getAttribute('aria-pressed');
  const text = ((await toggleBtn.textContent()) ?? '').toLowerCase();

  let currentlyOn: boolean;
  if (pressed === 'true' || pressed === 'false') {
    currentlyOn = pressed === 'true';
  } else if (text.includes('off') || text.includes('paused') || text.includes('enable') || text.includes('start')) {
    // Button label shows action "Enable Analysis" / state "Off"
    currentlyOn = text.includes('on') && !text.includes('off');
  } else {
    // Fall back to engine-status if aria-pressed is absent
    const status = ((await page.getByTestId('engine-status').textContent()) ?? '')
      .trim()
      .toLowerCase();
    currentlyOn = status === 'searching';
  }

  if (currentlyOn !== enabled) {
    await toggleBtn.click();
  }
}

export function moveNodesLocator(page: Page) {
  return page.locator('[data-testid="move-tree"] [data-testid^="move-node-"]');
}

export function activeMoveNodeLocator(page: Page) {
  return page.locator(
    '[data-testid="move-tree"] [data-testid^="move-node-"][data-active="true"]',
  );
}
