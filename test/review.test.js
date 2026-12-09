// Regression tests for the independent review findings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scan, parseRobots } from '../src/scan.js';
import { Doc } from '../src/html.js';
import { robotsBlocksGoogle, isPreviewHost } from '../src/checks/discover.js';
import { allChecks } from '../src/checks/index.js';
import { resultFactory } from '../src/model.js';
import { detectTrackers } from '../src/detect.js';
import { normalize } from '../src/plugins.js';
import { notifyText } from '../src/commands/watch.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(here, '..', 'bin', 'golive.js');
const GOOD = path.join(here, '..', 'examples', 'good-site');
const DEMO = path.join(here, '..', 'examples', 'demo-site');

const servers = [];
after(() => Promise.all(servers.map((s) => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }))));
function serve(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler);
    s.listen(0, '127.0.0.1', () => {
      servers.push(s);
      resolve(`http://127.0.0.1:${s.address().port}`);
    });
  });
}
const send = (res, body, status = 200, type = 'text/html; charset=utf-8', headers = {}) => {
  res.writeHead(status, { 'content-type': type, ...headers });
  res.end(body);
};
const page = (body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Review regression test page</title>${head}</head><body><h1>Hi</h1>${body}</body></html>`;
const byId = (r, id) => r.results.find((x) => x.id === id);
const check = (id) => allChecks.find((c) => c.id === id);
const runCheck = (id, ctx) => check(id).run(ctx, resultFactory(check(id)));
const golive = (args, opts = {}) => {
  const env = { ...process.env, NO_COLOR: '1' };
  delete env.FORCE_COLOR;
  return spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env, timeout: 60000, ...opts });
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'golive-review-'));

test('#1 preview deployments get a warning for their deliberate noindex', async () => {
  const ctx = (host, headers) => ({ doc: new Doc('', `https://${host}/`), headers, finalUrl: new URL(`https://${host}/`), isLocal: false });
  assert.equal((await runCheck('noindex', ctx('my-app-git-feature-team.vercel.app', { 'x-robots-tag': 'noindex' }))).status, 'warn');
  assert.equal((await runCheck('noindex', ctx('deploy-preview-12--site.netlify.app', { 'x-robots-tag': 'noindex' }))).status, 'warn');
  assert.equal((await runCheck('noindex', ctx('acme.com', { 'x-robots-tag': 'noindex' }))).status, 'fail');
  assert.ok(isPreviewHost('abc.pages.dev') && !isPreviewHost('acme.com'));
});

test('#2 a build folder that is a git repository is not flagged for .git', async () => {
  const dir = tmp();
  fs.cpSync(GOOD, dir, { recursive: true });
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  fs.writeFileSync(path.join(dir, '.git', 'config'), '[core]\n\trepositoryformatversion = 0\n');
  const r = await scan(dir);
  assert.equal(byId(r, 'exposed-files').status, 'pass');
  assert.equal(r.verdict, 'GO');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#4 robots directives are read as tokens', () => {
  assert.equal(robotsBlocksGoogle('index, follow, max-image-preview:none'), false);
  assert.equal(robotsBlocksGoogle('none'), true);
  assert.equal(robotsBlocksGoogle('NOINDEX'), true);
  assert.equal(robotsBlocksGoogle('bingbot: noindex'), false);
  assert.equal(robotsBlocksGoogle('googlebot: noindex'), true);
  assert.equal(robotsBlocksGoogle('noindex, max-snippet:-1'), true);
  assert.equal(robotsBlocksGoogle('googlebot: index, bingbot: noindex'), false);
});

test('#5 an SPA fallback page mentioning [core] is not an exposed .git/config', async () => {
  const s = await serve((req, res) => send(res, page('<p>Our [core] values</p>')));
  assert.equal(byId(await scan(s), 'exposed-files').status, 'pass');
});

test('#6 a preload hint is not a second copy of the tag', async () => {
  const s = await serve((req, res) =>
    send(res, page('', '<link rel="preload" as="script" href="https://www.googletagmanager.com/gtag/js?id=G-8KX2LQ7Z3M"><script async src="https://www.googletagmanager.com/gtag/js?id=G-8KX2LQ7Z3M"></script><script>gtag("config","G-8KX2LQ7Z3M")</script>')),
  );
  assert.equal(byId(await scan(s), 'duplicate-tags').status, 'pass');
});

test('#7 GTM-only sites get a consent warning, not a failure', async () => {
  const code = '<script>(function(w,d,s,l,i){})(window,document,"script","dataLayer","GTM-ABCD123")</script><script src="https://www.googletagmanager.com/gtm.js?id=GTM-ABCD123"></script>';
  const r = await runCheck('consent', { trackers: async () => detectTrackers(code) });
  assert.equal(r.status, 'warn');
});

test('#8 Pinterest, Snap, X and LinkedIn conversion events count', async () => {
  for (const snippet of ["pintrk('load','1');pintrk('track','signup')", "snaptr('init','x');snaptr('track','SIGN_UP')", "twq('config','abc');twq('event','tw-abc-def',{})", "_linkedin_partner_id='1';lintrk('track',{conversion_id:123})"]) {
    const code = `<script>${snippet}</script><script src="https://s.pinimg.com/ct/core.js"></script><script src="https://sc-static.net/scevent.min.js"></script>`;
    const r = await runCheck('conversion-events', { trackers: async () => detectTrackers(code), allCode: async () => code });
    assert.equal(r.status, 'pass', snippet);
  }
});

test('#9 an unreadable file in a build folder does not crash the scan', { skip: process.platform === 'win32' || process.getuid?.() === 0 ? 'needs a non-root Unix user' : false }, async () => {
  const dir = tmp();
  fs.cpSync(GOOD, dir, { recursive: true });
  fs.chmodSync(path.join(dir, 'og-image.png'), 0o000);
  const r = await scan(dir);
  assert.ok(Number.isFinite(r.score));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#10 a homepage that stalls part-way is an error, not an empty page', async () => {
  const s = await serve((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.write('<!doctype html><html lang="en"><head><title>Half a page</title>');
    setTimeout(() => res.end('</head><body></body></html>'), 2500);
  });
  await assert.rejects(() => scan(s, { timeout: 700 }), /part-way/);
});

test('#11 <base href> is used to resolve links', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/en/' || req.url === '/') return send(res, page('<a href="features">Features</a>', '<base href="/en/">'));
    if (req.url === '/en/features') return send(res, page('features'));
    return send(res, 'missing', 404);
  });
  assert.equal(byId(await scan(s), 'broken-links').status, 'pass');
});

test('#12 #13 kit normalises --domain and refuses to overwrite', () => {
  const dir = tmp();
  assert.equal(golive(['kit', DEMO, '--domain', 'pulsebox.io', '--out', 'out'], { cwd: dir }).status, 0);
  assert.match(fs.readFileSync(path.join(dir, 'out', 'robots.txt'), 'utf8'), /Sitemap: https:\/\/pulsebox\.io\/sitemap\.xml/);
  assert.match(fs.readFileSync(path.join(dir, 'out', '.well-known', 'security.txt'), 'utf8'), /security@pulsebox\.io/);
  const again = golive(['kit', DEMO, '--out', 'out'], { cwd: dir });
  assert.equal(again.status, 64);
  assert.match(again.stderr, /--force/);
  assert.equal(golive(['kit', DEMO, '--out', 'out', '--force'], { cwd: dir }).status, 0);
  fs.writeFileSync(path.join(dir, 'README.md'), 'mine');
  golive(['kit', DEMO, '--out', '.', '--force'], { cwd: dir });
  assert.equal(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), 'mine', 'the project README is never touched');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#14 watch treats an outage as a regression; webhooks time out', async () => {
  const dir = tmp();
  const site = path.join(dir, 'site');
  fs.cpSync(GOOD, site, { recursive: true });
  assert.equal(golive(['watch', './site'], { cwd: dir }).status, 0);
  fs.rmSync(site, { recursive: true, force: true });
  fs.mkdirSync(site);
  const down = golive(['watch', './site', '--max-links', '0', '--only', 'status,title'], { cwd: dir });
  assert.ok([0, 1].includes(down.status));
  // An unreachable URL target after a saved baseline exits 1 and explains why.
  const base = path.join(dir, '.golive');
  fs.writeFileSync(path.join(base, '127.0.0.1-59997.json'), JSON.stringify({ target: '127.0.0.1:59997', score: 90, scannedAt: new Date().toISOString(), results: [] }));
  const out = golive(['watch', 'http://127.0.0.1:59997', '--baseline', path.join(base, '127.0.0.1-59997.json')], { cwd: dir });
  assert.equal(out.status, 1);
  assert.match(out.stderr, /Is the server running/);
  const silent = await serve(() => {});
  const started = Date.now();
  assert.equal(await notifyText(silent, 'hi'), false);
  assert.ok(Date.now() - started < 15000);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#16 merge tags only warn; an on-page contact form counts', async () => {
  const s = await serve((req, res) => send(res, page('<p>Hi <span>{{first_name}}</span>, welcome.</p><form><input type="email" name="email"><button>Ask us</button></form>')));
  const r = await scan(s);
  assert.equal(byId(r, 'placeholder-copy').status, 'warn');
  assert.equal(byId(r, 'contact').status, 'pass');
});

test('#17 #18 #19 CLI: typos in --only/--skip, empty selections, --top 0, watch --json', () => {
  assert.equal(golive([GOOD, '--only', 'analytcs']).status, 64);
  assert.equal(golive([GOOD, '--skip', 'secrts']).status, 64);
  const none = golive([GOOD, '--only', 'hsts']);
  assert.equal(none.status, 64);
  assert.match(none.stderr, /nothing to score/);
  const top0 = golive([DEMO, '--top', '0']);
  assert.doesNotMatch(top0.stdout, /Ship it/);
  assert.match(top0.stdout, /items? to fix/);
  assert.equal(golive([DEMO, '--top', 'abc']).status, 64);
  const dir = tmp();
  fs.cpSync(GOOD, path.join(dir, 'site'), { recursive: true });
  JSON.parse(golive(['watch', './site', '--json'], { cwd: dir }).stdout);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#20 robots.txt: Disallow: /* and repeated groups', () => {
  assert.equal(parseRobots('User-agent: *\nDisallow: /*').blocksAll, true);
  assert.equal(parseRobots('User-agent: *\nAllow: /blog\n\nUser-agent: *\nDisallow: /').blocksAll, true);
  assert.equal(parseRobots('User-agent: *\nDisallow: /admin').blocksAll, false);
});

test('#21 HSTS max-age may be quoted', async () => {
  const r = await runCheck('hsts', { isLocal: false, finalUrl: new URL('https://acme.com/'), headers: { 'strict-transport-security': 'max-age="31536000"' } });
  assert.equal(r.status, 'pass');
});

test('#22 plugins: banners with brackets and odd shapes', async () => {
  assert.equal(normalize({ results: [null] }, 'x', 'security').length, 0);
  assert.equal(normalize({ checks: 'n/a' }, 'x', 'security').length, 0);
  const dir = tmp();
  const file = path.join(dir, 'p.mjs');
  fs.writeFileSync(file, 'console.log("[info] starting {v1}"); console.log(JSON.stringify({ findings: [{ id: "a", title: "A", severity: "high" }] }));');
  const r = await scan(GOOD, { plugins: [{ name: 'p', run: `"${process.execPath}" "${file}"`, category: 'security' }] });
  assert.equal(byId(r, 'p:a').status, 'fail');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('#23 container and IPv6 targets are URLs, not folders', () => {
  const v6 = golive(['[::1]:59996']);
  const web = golive(['web:59995']);
  for (const r of [v6, web]) {
    assert.equal(r.status, 2, r.stderr);
    assert.doesNotMatch(r.stderr, /no folder/);
  }
});

test('#24 gate follows the config and does not wait for stdin to close', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'golive.config.json'), JSON.stringify({ skip: ['security', 'tracking', 'trust', 'discover', 'social', 'copy', 'reliability'] }));
  const all = golive(['gate', DEMO], { cwd: dir, input: '{}' });
  assert.equal(all.stdout, '', 'skipped everything, so nothing can block');
  const started = Date.now();
  await new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, 'gate', 'http://127.0.0.1:59994'], { stdio: ['pipe', 'pipe', 'pipe'] });
    child.on('exit', resolve);
  });
  assert.ok(Date.now() - started < 8000, `took ${Date.now() - started}ms`);
  fs.rmSync(dir, { recursive: true, force: true });
});
