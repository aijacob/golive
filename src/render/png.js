// Optional PNG export. Uses Playwright if it is installed, otherwise the Chrome or Edge already
// on the machine in headless mode; golive itself stays dependency-free.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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
    if (headlessScreenshot(svg, file, { width, height, scale })) return file;
    const err = new Error('PNG export needs Chrome or Edge on this machine (or Playwright: npm i -D playwright && npx playwright install chromium)');
    err.code = 'NO_PLAYWRIGHT';
    throw err;
  }
  let browser;
  try {
    browser = await launchAny(chromium);
  } catch (err) {
    if (headlessScreenshot(svg, file, { width, height, scale })) return file;
    throw err;
  }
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

// Chrome, Edge or Chromium, wherever they usually live. CHROME_PATH or GOLIVE_CHROME wins.
export function findBrowser() {
  const env = process.env.GOLIVE_CHROME || process.env.CHROME_PATH;
  if (env && fs.existsSync(env)) return env;
  const candidates = [];
  if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)) {
      candidates.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) candidates.push(path.join(dir, name));
    }
  }
  return candidates.find((p) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  });
}

// Headless --screenshot: no Playwright, no download. A throwaway profile keeps it away from a running browser.
function headlessScreenshot(svg, file, { width, height, scale }) {
  const browser = findBrowser();
  if (!browser) return false;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'golive-png-'));
  try {
    const html = path.join(tmp, 'card.html');
    fs.writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#0E1110}svg{display:block;width:${width}px;height:${height}px}</style></head><body>${svg}</body></html>`);
    const out = path.resolve(file);
    try { fs.unlinkSync(out); } catch { /* not there yet */ }
    spawnSync(
      browser,
      ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${path.join(tmp, 'profile')}`, `--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`, `--screenshot=${out}`, pathToFileURL(html).href],
      { stdio: 'ignore', timeout: 45000 },
    );
    return fs.existsSync(out) && fs.statSync(out).size > 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
