import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(__dirname, '..');
const outDir = path.join(desktopRoot, 'public', 'stockfish');

const FILES = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
];

let stockfishPkgPath;
try {
  stockfishPkgPath = require.resolve('stockfish/package.json', {
    paths: [desktopRoot, path.resolve(desktopRoot, '../..')],
  });
} catch (err) {
  console.error(
    "[copy-stockfish] Could not resolve 'stockfish/package.json'. Run 'npm install' at the workspace root first."
  );
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}

const stockfishBinDir = path.join(path.dirname(stockfishPkgPath), 'bin');
fs.mkdirSync(outDir, { recursive: true });

for (const file of FILES) {
  const src = path.join(stockfishBinDir, file);
  const dest = path.join(outDir, file);
  if (!fs.existsSync(src)) {
    console.error(`[copy-stockfish] Missing expected Stockfish asset: ${src}`);
    process.exit(1);
  }
  const srcStat = fs.statSync(src);
  const needsCopy =
    !fs.existsSync(dest) ||
    fs.statSync(dest).size !== srcStat.size ||
    srcStat.mtimeMs > fs.statSync(dest).mtimeMs;
  if (needsCopy) {
    fs.copyFileSync(src, dest);
    console.log(
      `[copy-stockfish] Copied ${file} -> ${path.relative(desktopRoot, dest)}`
    );
  }
}
