import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer, preview } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const desktopRoot = path.resolve(__dirname, '..');
const tauriConfPath = path.join(desktopRoot, 'src-tauri', 'tauri.conf.json');

function findLocalHeadlessShell() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) {
    return null;
  }
  const msPlaywrightDir = path.join(localAppData, 'ms-playwright');
  if (!fs.existsSync(msPlaywrightDir)) {
    return null;
  }
  const entries = fs.readdirSync(msPlaywrightDir, { withFileTypes: true });
  const shellDirs = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name.startsWith('chromium_headless_shell-')
    )
    .sort((a, b) => b.name.localeCompare(a.name));

  for (const dir of shellDirs) {
    const candidate = path.join(
      msPlaywrightDir,
      dir.name,
      'chrome-headless-shell-win64',
      'chrome-headless-shell.exe'
    );
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function launchBrowserWithFallback() {
  const attempts = [
    { label: 'chromium (default)', options: { headless: true } },
    { label: 'msedge', options: { channel: 'msedge', headless: true } },
    { label: 'chrome', options: { channel: 'chrome', headless: true } },
  ];

  const localShell = findLocalHeadlessShell();
  if (localShell) {
    attempts.push({
      label: `local headless shell (${localShell})`,
      options: { executablePath: localShell, headless: true },
    });
  }

  const errors = [];
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.options);
      console.log(`[browser-verify] Launched browser via: ${attempt.label}`);
      return browser;
    } catch (error) {
      errors.push(
        `${attempt.label}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  throw new Error(
    `Unable to launch any Playwright browser:\n${errors.join('\n')}`
  );
}

function attachPageMonitors(page, bucket) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      bucket.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    bucket.pageErrors.push(err instanceof Error ? err.message : String(err));
  });
  page.on('requestfailed', (req) => {
    bucket.requestFailures.push(
      `${req.method()} ${req.url()} -> ${req.failure()?.errorText ?? 'failed'}`
    );
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      bucket.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
}

function assertCleanBucket(bucket, phaseLabel) {
  assert.deepEqual(
    bucket.consoleErrors,
    [],
    `${phaseLabel}: unexpected console errors`
  );
  assert.deepEqual(
    bucket.pageErrors,
    [],
    `${phaseLabel}: unexpected page errors`
  );
  assert.deepEqual(
    bucket.requestFailures,
    [],
    `${phaseLabel}: unexpected request failures`
  );
  assert.deepEqual(
    bucket.httpErrors,
    [],
    `${phaseLabel}: unexpected HTTP >= 400 responses`
  );
}

async function verifyDevWasmAdapter(browser) {
  const smokeHtmlPlugin = {
    name: 'm3-engine-smoke-html',
    configureServer(srv) {
      srv.middlewares.use('/engine-smoke.html', async (req, res, next) => {
        if (req.method !== 'GET') {
          return next();
        }
        try {
          const rawHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" href="data:," />
    <title>Engine Smoke</title>
  </head>
  <body>
    <script type="module">
      import * as Engine from '/src/engine/index.ts';
      import * as ChessCore from '@chess-trainer/chess-core';
      window.__ENGINE_SMOKE__ = { Engine, ChessCore };
    </script>
  </body>
</html>`;
          const html = await srv.transformIndexHtml('/engine-smoke.html', rawHtml);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html');
          res.end(html);
        } catch (err) {
          next(err);
        }
      });
    },
  };

  const server = await createServer({
    root: desktopRoot,
    configFile: path.join(desktopRoot, 'vite.config.ts'),
    plugins: [smokeHtmlPlugin],
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
  });

  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') {
    await server.close();
    throw new Error('Vite dev server did not bind to a TCP port');
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const context = await browser.newContext();
  const page = await context.newPage();
  const bucket = {
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
  };
  attachPageMonitors(page, bucket);

  try {
    await page.goto(`${baseUrl}/engine-smoke.html`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__ENGINE_SMOKE__));

    const summary = await page.evaluate(async () => {
      const { Engine, ChessCore } = window.__ENGINE_SMOKE__;
      const { WasmUciAdapter } = Engine;
      const { INITIAL_FEN, applyMove } = ChessCore;

      const adapter = new WasmUciAdapter({
        initTimeoutMs: 15_000,
        stopTimeoutMs: 5_000,
      });

      const statuses = [];
      const updates = [];
      const completes = [];
      let latestIssuedId = 0;
      const staleLeaks = [];

      adapter.onStatus((status, error) => {
        statuses.push({ status, error });
      });
      adapter.onUpdate((ev) => {
        updates.push(ev);
        if (latestIssuedId > 0 && ev.searchId !== latestIssuedId) {
          staleLeaks.push(
            `onUpdate leaked searchId=${ev.searchId} while latest=${latestIssuedId}`
          );
        }
      });
      adapter.onComplete((ev) => {
        completes.push(ev);
        if (latestIssuedId > 0 && ev.searchId !== latestIssuedId) {
          staleLeaks.push(
            `onComplete leaked searchId=${ev.searchId} while latest=${latestIssuedId}`
          );
        }
      });

      const waitForComplete = (targetId, timeoutMs = 20_000) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            unsub();
            reject(new Error(`Timed out waiting for searchId=${targetId}`));
          }, timeoutMs);
          const unsub = adapter.onComplete((ev) => {
            if (ev.searchId === targetId) {
              clearTimeout(timer);
              unsub();
              resolve(ev);
            }
          });
        });

      await adapter.init();

      // 1. MultiPV 3 on INITIAL_FEN
      latestIssuedId = 1;
      const p1 = waitForComplete(1);
      adapter.analyze({
        searchId: 1,
        fen: INITIAL_FEN,
        depth: 6,
        multiPv: 3,
      });
      const c1 = await p1;
      const multiPvUpdates = updates.filter((u) => u.searchId === 1);
      const lastMultiPv = multiPvUpdates[multiPvUpdates.length - 1];

      // 2. stop() interrupts deeper search
      latestIssuedId = 2;
      adapter.analyze({
        searchId: 2,
        fen: INITIAL_FEN,
        depth: 18,
        multiPv: 1,
      });
      await new Promise((r) => setTimeout(r, 40));
      latestIssuedId = 0;
      adapter.stop();
      await new Promise((r) => setTimeout(r, 150));
      const statusAfterStop = adapter.getStatus();

      // 3. Terminal checkmate (bestmove (none))
      latestIssuedId = 3;
      const p3 = waitForComplete(3);
      adapter.analyze({
        searchId: 3,
        fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
        depth: 4,
      });
      const c3 = await p3;
      const mateLine = updates
        .filter((u) => u.searchId === 3)
        .slice(-1)[0]?.lines[0];

      // 4. Terminal stalemate (bestmove (none))
      latestIssuedId = 4;
      const p4 = waitForComplete(4);
      adapter.analyze({
        searchId: 4,
        fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
        depth: 4,
      });
      const c4 = await p4;
      const stalemateLine = updates
        .filter((u) => u.searchId === 4)
        .slice(-1)[0]?.lines[0];

      // 5. 25 rapid sequential position changes
      const moveSeq = [
        ['e2', 'e4'],
        ['e7', 'e5'],
        ['g1', 'f3'],
        ['b8', 'c6'],
        ['f1', 'b5'],
        ['a7', 'a6'],
        ['b5', 'a4'],
        ['g8', 'f6'],
        ['e1', 'g1'],
        ['f8', 'e7'],
        ['f1', 'e1'],
        ['b7', 'b5'],
        ['a4', 'b3'],
        ['d7', 'd6'],
        ['c2', 'c3'],
        ['e8', 'g8'],
        ['h2', 'h3'],
        ['c6', 'a5'],
        ['b3', 'c2'],
        ['c7', 'c5'],
        ['d2', 'd4'],
        ['d8', 'c7'],
        ['b1', 'd2'],
        ['c5', 'd4'],
      ];
      const fens = [INITIAL_FEN];
      let cur = INITIAL_FEN;
      for (const [from, to] of moveSeq) {
        const applied = applyMove(cur, { from, to });
        if (!applied) {
          throw new Error(`Illegal move in rapid sequence: ${from}${to}`);
        }
        cur = applied.fen;
        fens.push(cur);
      }

      const rapidUpdates = [];
      const unsubRapid = adapter.onUpdate((ev) => {
        if (ev.searchId >= 100) {
          rapidUpdates.push(ev.searchId);
        }
      });

      const finalId = 100 + fens.length - 1;
      const pFinal = waitForComplete(finalId, 20_000);
      for (let i = 0; i < fens.length; i += 1) {
        const searchId = 100 + i;
        latestIssuedId = searchId;
        adapter.analyze({
          searchId,
          fen: fens[i],
          depth: i === fens.length - 1 ? 6 : 12,
          multiPv: 2,
        });
        await new Promise((r) => setTimeout(r, 10));
      }
      const cFinal = await pFinal;
      unsubRapid();

      adapter.dispose();
      const countBeforePostDispose = updates.length + completes.length;
      adapter.analyze({ searchId: 999, fen: INITIAL_FEN, depth: 4 });
      await new Promise((r) => setTimeout(r, 50));
      const countAfterPostDispose = updates.length + completes.length;

      return {
        statuses,
        c1,
        multiPvCount: lastMultiPv?.lines.length ?? 0,
        multiPvIndices: lastMultiPv?.lines.map((l) => l.multipv) ?? [],
        hasWdl: Boolean(lastMultiPv?.lines[0]?.wdl),
        wdlSum: lastMultiPv?.lines[0]?.wdl
          ? lastMultiPv.lines[0].wdl.win +
            lastMultiPv.lines[0].wdl.draw +
            lastMultiPv.lines[0].wdl.loss
          : 0,
        hasBestArrow: Boolean(lastMultiPv?.lines[0]?.bestArrow),
        statusAfterStop,
        c3,
        mateLine,
        c4,
        stalemateLine,
        rapidCount: fens.length,
        finalId,
        cFinal,
        rapidUpdates,
        staleLeaks,
        postDisposeDelta: countAfterPostDispose - countBeforePostDispose,
      };
    });

    assertCleanBucket(bucket, 'Vite dev WasmUciAdapter');
    assert.deepEqual(summary.staleLeaks, [], 'Stale searchId leak detected');
    assert.equal(summary.statuses[0]?.status, 'initializing');
    assert.equal(summary.statuses[1]?.status, 'ready');
    assert.equal(summary.multiPvCount, 3);
    assert.deepEqual(summary.multiPvIndices, [1, 2, 3]);
    assert.equal(summary.hasWdl, true);
    assert.equal(summary.wdlSum, 1000);
    assert.equal(summary.hasBestArrow, true);
    assert.match(summary.c1.bestMove ?? '', /^[a-h][1-8][a-h][1-8][qrbn]?$/);
    assert.equal(summary.statusAfterStop, 'ready');
    assert.deepEqual(summary.c3, { searchId: 3, bestMove: null });
    assert.equal(summary.mateLine?.displayScore, '-M0');
    assert.deepEqual(summary.c4, { searchId: 4, bestMove: null });
    assert.equal(summary.stalemateLine?.whiteCp, 0);
    assert.equal(summary.rapidCount, 25);
    assert.equal(summary.cFinal.searchId, summary.finalId);
    assert.match(
      summary.cFinal.bestMove ?? '',
      /^[a-h][1-8][a-h][1-8][qrbn]?$/
    );
    assert.ok(summary.rapidUpdates.includes(summary.finalId));
    for (let i = 1; i < summary.rapidUpdates.length; i += 1) {
      assert.ok(summary.rapidUpdates[i] >= summary.rapidUpdates[i - 1]);
    }
    assert.equal(summary.postDisposeDelta, 0);

    console.log(
      `[browser-verify] Dev WasmUciAdapter PASS (MultiPV=${summary.multiPvCount}, rapidPositions=${summary.rapidCount}, staleLeaks=0)`
    );
  } finally {
    await context.close();
    await server.close();
  }
}

async function verifyPreviewUnderTauriCsp(browser) {
  const distDir = path.join(desktopRoot, 'dist');
  if (!fs.existsSync(distDir)) {
    throw new Error(
      `Missing ${distDir}; run "npm run build" before verify-wasm-browser.mjs`
    );
  }

  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  const tauriCsp = tauriConf?.app?.security?.csp;
  assert.ok(
    typeof tauriCsp === 'string' && tauriCsp.length > 0,
    'Expected app.security.csp in tauri.conf.json'
  );

  const previewServer = await preview({
    root: desktopRoot,
    configFile: path.join(desktopRoot, 'vite.config.ts'),
    preview: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
  });

  const address = previewServer.httpServer?.address();
  if (!address || typeof address === 'string') {
    previewServer.httpServer?.close();
    throw new Error('Vite preview server did not bind to a TCP port');
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const context = await browser.newContext();
  const page = await context.newPage();
  const bucket = {
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
  };
  attachPageMonitors(page, bucket);

  let wasmContentType = null;
  page.on('response', (res) => {
    if (res.url().endsWith('/stockfish/stockfish-19-lite-single.wasm')) {
      wasmContentType = res.headers()['content-type'] ?? null;
    }
  });

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/favicon.ico') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    const response = await route.fetch();
    const headers = { ...response.headers() };
    if (route.request().resourceType() === 'document') {
      headers['content-security-policy'] = tauriCsp;
    }
    await route.fulfill({ response, headers });
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    const workerResult = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker('/stockfish/stockfish-19-lite-single.js');
          const lines = [];
          let gotUciok = false;
          let gotReadyok = false;
          let gotWdl = false;
          let bestmove = null;

          const timer = setTimeout(() => {
            worker.terminate();
            reject(
              new Error(
                `Preview CSP worker timed out. Lines: ${lines.slice(-10).join(' | ')}`
              )
            );
          }, 15_000);

          worker.onerror = (ev) => {
            clearTimeout(timer);
            worker.terminate();
            reject(new Error(ev?.message || 'Worker error under Tauri CSP'));
          };

          worker.onmessage = (ev) => {
            const line = String(ev.data ?? '').trim();
            if (!line) return;
            lines.push(line);

            if (line === 'uciok' && !gotUciok) {
              gotUciok = true;
              worker.postMessage('setoption name UCI_ShowWDL value true');
              worker.postMessage('isready');
            } else if (line === 'readyok' && !gotReadyok) {
              gotReadyok = true;
              worker.postMessage('position startpos');
              worker.postMessage('go depth 5');
            } else if (line.includes(' wdl ')) {
              gotWdl = true;
            } else if (line.startsWith('bestmove ')) {
              bestmove = line;
              clearTimeout(timer);
              worker.postMessage('quit');
              worker.terminate();
              resolve({ gotUciok, gotReadyok, gotWdl, bestmove });
            }
          };

          worker.postMessage('uci');
        })
    );

    assertCleanBucket(bucket, 'Vite preview + Tauri CSP');
    assert.ok(
      wasmContentType && wasmContentType.includes('application/wasm'),
      `Expected application/wasm Content-Type, got ${wasmContentType}`
    );
    assert.equal(workerResult.gotUciok, true);
    assert.equal(workerResult.gotReadyok, true);
    assert.equal(workerResult.gotWdl, true);
    assert.match(workerResult.bestmove, /^bestmove [a-h][1-8][a-h][1-8]/);

    console.log(
      `[browser-verify] Preview + Tauri CSP PASS (wasm=${wasmContentType}, ${workerResult.bestmove})`
    );
  } finally {
    await context.close();
    if (typeof previewServer.close === 'function') {
      await previewServer.close();
    } else {
      previewServer.httpServer?.close();
    }
  }
}

async function main() {
  const browser = await launchBrowserWithFallback();
  try {
    await verifyDevWasmAdapter(browser);
    await verifyPreviewUnderTauriCsp(browser);
    console.log('[browser-verify] ALL BROWSER WASM CHECKS PASSED');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error('[browser-verify] FAILED:', error);
  process.exitCode = 1;
});
