/**
 * Responsive screenshot set + PWA PNG icons.
 * Uses playwright-core with a locally installed Chromium-based browser (Edge or Chrome),
 * so no browser download is needed. Requires the dev or preview server running:
 *   npm run dev   (then)   npm run screenshots -- http://localhost:5180
 */
import { chromium } from 'playwright-core';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2] ?? 'http://localhost:5180';
const out = path.join(root, 'screenshots');
const STORAGE_KEY = 'arth-vendor-prototype:demo-state:v1';

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel });
    } catch {
      /* try next */
    }
  }
  throw new Error('No local Edge/Chrome found for playwright-core.');
}

const VIEWPORTS = [
  { name: '320', width: 320, height: 720 },
  { name: '360', width: 360, height: 780 },
  { name: '390', width: 390, height: 844 },
  { name: '430', width: 430, height: 932 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 860 },
  { name: '1440', width: 1440, height: 900 },
];

/** [file, scenario, path resolver] */
const job = (ref, sub = '') => (w) => `/work/${w.jobs.find((j) => j.ref === ref && j.vendorId === 'v-ravi').id}${sub}`;
const offer = (ref, q = '') => (w) => `/offers/${w.offers.find((o) => o.recipientVendorId === 'v-ravi' && o.ref.includes(ref)).id}${q}`;
const SHOTS = [
  ['01-my-work', 'full', () => '/work'],
  ['02-my-work-history', 'full', () => '/work?view=history'],
  ['03-offers', 'full', () => '/offers'],
  ['04-offers-history', 'full', () => '/offers?view=history'],
  ['05-offer-detail', 'fresh_offer', offer('AV-2041')],
  ['06-offer-waiting', 'full', offer('AV-2044')],
  ['07-job-confirmed', 'assigned', job('AV-2041')],
  ['08-job-in-progress', 'full', job('AV-2038')],
  ['09-job-rework-AV-2035', 'full', job('AV-2035')],
  ['10-evidence-retake', 'full', job('AV-2035', '/evidence')],
  ['11-job-waiting-AV-2032', 'full', job('AV-2032')],
  ['12-job-completed-AV-2029', 'full', job('AV-2029')],
  ['13-blocker-issue', 'blocker', (w) => `/work/${w.jobs[0].id}/issues/${w.jobs[0].issues[0].id}`],
  ['14-handover', 'handover', job('AV-2041', '/handover')],
  ['15-expired-long-office', 'expired', () => '/offers'],
  ['16-notifications', 'full', () => '/notifications'],
  ['17-empty-work', 'fresh_offer', () => '/work'],
  ['18-offline', 'offline', offer('AV-2041')],
];

async function seed(page, scenario) {
  // Load the app once, ask it to build the scenario via the demo store, then read the world back.
  await page.goto(`${base}/work`);
  await page.evaluate(
    async ({ scenario, key }) => {
      const mod = await import('/src/mock/scenarios.ts');
      const w = mod.buildScenario(scenario);
      localStorage.setItem(key, JSON.stringify(w));
    },
    { scenario, key: STORAGE_KEY },
  );
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE_KEY);
}

async function icons(browser) {
  const svg = await readFile(path.join(root, 'public/icons/monogram.svg'), 'utf8');
  for (const size of [192, 512]) {
    const p = await browser.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await p.screenshot({ path: path.join(root, `public/icons/icon-${size}.png`), omitBackground: true });
    await p.close();
  }
}

const browser = await launch();
await mkdir(out, { recursive: true });
if (process.argv.includes('--icons-only')) {
  await icons(browser);
  await browser.close();
  console.log('icons written');
  process.exit(0);
}
await icons(browser);

let count = 0;
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  for (const [file, scenario, to] of SHOTS) {
    const w = await seed(page, scenario);
    await page.goto(`${base}${to(w)}`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(out, `${vp.name}-${file}.png`), fullPage: vp.width < 768 });
    count++;
  }
  // 200% zoom check on the job page at 1280 (equivalent CSS width 640).
  if (vp.name === '1280') {
    const w = await seed(page, 'qc_rework');
    const z = await browser.newContext({ viewport: { width: 640, height: 430 }, deviceScaleFactor: 2 });
    const zp = await z.newPage();
    await zp.addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(w)]);
    await zp.goto(`${base}/work/${w.jobs[0].id}`);
    await zp.waitForTimeout(900);
    await zp.screenshot({ path: path.join(out, `zoom200-job-detail.png`), fullPage: true });
    await z.close();
    count++;
  }
  await ctx.close();
}
await browser.close();
console.log(`${count} screenshots written to ${out}`);
