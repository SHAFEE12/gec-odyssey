/**
 * Lightweight reusable production browser benchmark script for Windows.
 *
 * Usage:
 *   1. npm run build
 *   2. npm run preview -- --port 4173
 *   3. npx playwright install chromium   (first time only, or point CHROME_PATH to msedge/chrome.exe)
 *   4. node scripts/benchmark-browser.mjs
 */
import fs from 'node:fs';

const TARGET_URL = process.env.BENCH_URL || 'http://localhost:4173';
const SAMPLE_MS = Number(process.env.BENCH_SAMPLE_MS || 8000);

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error(
    'Playwright is not installed. Run `npm i -D playwright` or `npx playwright test`, or use the in-game F2 Benchmark runner on `npm run preview`.'
  );
  process.exit(1);
}

const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl'],
});

const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(TARGET_URL, { waitUntil: 'networkidle' });

// Enter game from start screen (clicks primary Explore / Play button if present)
const startBtn = page.locator('button:has-text("Explore"), button:has-text("Play"), button:has-text("Continue")').first();
if (await startBtn.isVisible().catch(() => false)) {
  await startBtn.click();
}

await page.waitForFunction(() => Boolean(window.__GEC_PERF__ && window.__GEC_PERF__.drawCalls > 0), {
  timeout: 45000,
});

await page.evaluate(() => {
  window.__longTasks = 0;
  if ('PerformanceObserver' in window) {
    const obs = new PerformanceObserver((list) => {
      window.__longTasks += list.getEntries().length;
    });
    obs.observe({ entryTypes: ['longtask'] });
  }
});

await page.waitForTimeout(SAMPLE_MS);

const result = await page.evaluate(() => ({
  perf: window.__GEC_PERF__,
  longTasks: window.__longTasks ?? 0,
}));

console.log(JSON.stringify(result, null, 2));
await browser.close();
