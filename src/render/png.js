// Optional PNG export. Uses Playwright if it is installed; golive itself stays dependency-free.
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// golive often runs from the npx cache, so look for Playwright in the user's project first.
async function loadPlaywright() {
  try {
    const req = createRequire(path.join(process.cwd(), 'package.json'));
    return await import(pathToFileURL(req.resolve('playwright')).href);
  } catch {
    return import('playwright');
  }
}

export async function svgToPng(svg, file, { width = 1200, height = 630, scale = 2 } = {}) {
  let chromium;
  try {
    const mod = await loadPlaywright();
    chromium = (mod.chromium ? mod : mod.default).chromium;
    if (!chromium) throw new Error('no chromium export');
  } catch {
    const err = new Error('PNG export needs Playwright in this project: npm i -D playwright && npx playwright install chromium');
    err.code = 'NO_PLAYWRIGHT';
    throw err;
  }
  const browser = await launchAny(chromium);
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}</style></head><body>${svg}</body></html>`);
    await page.locator('svg').first().screenshot({ path: file, omitBackground: true });
  } finally {
    await browser.close();
  }
  return file;
}

// Playwright's own Chromium first, then the Chrome or Edge already on the machine.
async function launchAny(chromium) {
  const attempts = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  for (const opts of attempts) {
    try {
      return await chromium.launch(opts);
    } catch {
      /* try the next browser */
    }
  }
  const err = new Error('Playwright is installed but no browser is available. Run: npx playwright install chromium');
  err.code = 'NO_BROWSER';
  throw err;
}
