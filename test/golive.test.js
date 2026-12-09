import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

import { scan, normalizeUrl, parseRobots, VERSION } from '../src/scan.js';
import { Doc } from '../src/html.js';
import { detectTrackers } from '../src/detect.js';
import { scoreResults } from '../src/score.js';
import { renderMarkdown } from '../src/render/markdown.js';
import { launchCard, versusCard, badge, shieldsEndpoint } from '../src/render/card.js';
import { roastLines } from '../src/render/roast.js';
import { compare } from '../src/render/versus.js';
import { buildKit } from '../src/commands/kit.js';
import { fixPlan } from '../src/commands/fix.js';
import { diff } from '../src/commands/watch.js';
import { gate } from '../src/commands/gate.js';
import { startMcp } from '../src/commands/mcp.js';
import { normalize } from '../src/plugins.js';
import { parseArgs } from '../src/cli.js';
import { allChecks } from '../src/checks/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEMO = path.join(here, '..', 'examples', 'demo-site');
const GOOD = path.join(here, '..', 'examples', 'good-site');

const demo = await scan(DEMO);
const good = await scan(GOOD);
const byId = (report, id) => report.results.find((r) => r.id === id);

test('every check has a unique id, a title, a risk and a fix', () => {
  const ids = new Set();
  for (const c of allChecks) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.ok(c.title && c.risk && c.fix, `${c.id} is missing copy`);
  }
  assert.ok(allChecks.length >= 50);
});

test('normalizeUrl adds https for domains and http for localhost', () => {
  assert.equal(normalizeUrl('example.com'), 'https://example.com/');
  assert.equal(normalizeUrl('localhost:3000'), 'http://localhost:3000/');
  assert.equal(normalizeUrl('http://a.test/x'), 'http://a.test/x');
  assert.throws(() => normalizeUrl(''));
});

test('parseRobots understands groups, sitemaps and blocks', () => {
  const r = parseRobots('User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: https://x.com/s.xml');
  assert.equal(r.blocks('GPTBot'), true);
  assert.equal(r.blocks('ccbot'), true);
  assert.equal(r.blocks('ClaudeBot'), false);
  assert.equal(r.blocksAll, false);
  assert.deepEqual(r.sitemaps, ['https://x.com/s.xml']);
  assert.equal(parseRobots('User-agent: *\nDisallow: /').blocksAll, true);
});

test('Doc reads titles, meta, links and visible text', () => {
  const d = new Doc('<html lang="en"><head><title> Hi &amp; bye </title><meta property="og:title" content="OG"><link rel="icon shortcut" href="/f.ico"></head><body><!-- <h1>no</h1> --><h1>Yes</h1><script>var x=1</script><a href="/a">A link</a></body></html>', 'https://x.com/');
  assert.equal(d.title(), 'Hi & bye');
  assert.equal(d.meta('og:title'), 'OG');
  assert.equal(d.links('icon').length, 1);
  assert.equal(d.count('h1'), 1);
  assert.equal(d.text(), 'Hi & bye Yes A link');
  assert.equal(d.anchors()[0].text, 'A link');
  assert.equal(d.resolve('/a'), 'https://x.com/a');
});

test('detectTrackers finds tools, ids, duplicates and consent', () => {
  const code = `<script src="https://www.googletagmanager.com/gtag/js?id=G-ABC1234567"></script>
    <script src="https://www.googletagmanager.com/gtag/js?id=G-ABC1234567"></script>
    <script>fbq('init', '123456789012345');</script><script src="https://cdn-cookieyes.com/x.js"></script>`;
  const t = detectTrackers(code);
  assert.deepEqual(t.tools.map((x) => x.key).sort(), ['ga4', 'meta']);
  assert.deepEqual(t.ids.ga4, ['G-ABC1234567']);
  assert.equal(t.counts.gtagLoaders, 2);
  assert.ok(t.hasConsent);
});

test('a critical failure caps the score and forces NO-GO', () => {
  const results = [
    { id: 'a', category: 'security', severity: 'critical', status: 'fail', stake: 'security' },
    ...Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, category: 'discover', severity: 'high', status: 'pass', stake: 'reach' })),
  ];
  const s = scoreResults(results);
  assert.equal(s.verdict, 'NO-GO');
  assert.ok(s.score <= 59);
  assert.deepEqual(s.criticalFails, ['a']);
});

test('the flawed demo site is NO-GO with the expected findings', () => {
  assert.equal(demo.verdict, 'NO-GO');
  assert.ok(demo.score < 50, `score ${demo.score}`);
  for (const id of ['exposed-files', 'secrets', 'form-action', 'tracking-ids', 'duplicate-tags', 'broken-links', 'viewport', 'og-image', 'consent', 'privacy-page', 'placeholder-copy']) {
    assert.equal(byId(demo, id)?.status, 'fail', `${id} should fail`);
  }
  assert.equal(byId(demo, 'source-maps').status, 'warn');
  assert.equal(byId(demo, 'stale-year').status, 'warn');
  assert.equal(demo.priorities[0].severity, 'critical');
});

test('the good site is GO', () => {
  assert.equal(good.verdict, 'GO');
  assert.ok(good.score >= 90, `score ${good.score}`);
  assert.equal(good.criticalFails.length, 0);
  assert.equal(byId(good, 'not-found').status, 'pass');
  assert.equal(byId(good, 'analytics').detail, 'Plausible');
});

test('gcc profile adds region checks', async () => {
  const r = await scan(GOOD, { profile: 'gcc' });
  assert.ok(byId(r, 'arabic-version'));
  assert.ok(byId(r, 'whatsapp'));
  assert.equal(byId(good, 'arabic-version'), undefined);
  await assert.rejects(() => scan(GOOD, { profile: 'nope' }), /unknown profile/);
});

test('roast, versus, markdown, card and badge render', () => {
  assert.ok(roastLines(demo).length >= 3);
  const cmp = compare(good, demo);
  assert.equal(cmp.winner, 'a');
  assert.ok(cmp.aOnly.some((x) => x.id === 'exposed-files'));
  const md = renderMarkdown(demo);
  assert.match(md, /<!-- golive-report -->/);
  assert.match(md, /NO-GO/);
  for (const svg of [launchCard(demo), launchCard(demo, { roast: true }), versusCard(good, demo), badge(good)]) {
    assert.match(svg, /^<svg[\s\S]*<\/svg>\s*$/);
    assert.ok(!svg.includes('undefined'));
  }
  assert.equal(shieldsEndpoint(good).message, `${good.score} ${good.grade}`);
});

test('kit marks which generated files fix findings', () => {
  const kit = buildKit(demo, { domain: 'https://pulsebox.io' });
  const f = Object.fromEntries(kit.files.map((x) => [x.file, x]));
  assert.ok(f['robots.txt'].needed);
  assert.ok(f['privacy-policy-draft.md'].needed);
  assert.match(f['sitemap.xml'].content, /https:\/\/pulsebox\.io\/features/);
  assert.match(f['privacy-policy-draft.md'].content, /Meta Pixel/);
  assert.match(f['robots.txt'].content, /ClaudeBot/);
});

test('fix plan lists items most expensive first', () => {
  const plan = fixPlan(demo);
  assert.match(plan, /## 1\. .*\(critical, fail\)/);
  assert.match(plan, /Needs a human/);
});

test('watch diff finds regressions and fixes', () => {
  const prev = { score: 90, results: [{ id: 'a', status: 'pass' }, { id: 'b', status: 'fail' }] };
  const next = { score: 80, results: [{ id: 'a', status: 'fail', title: 'A' }, { id: 'b', status: 'pass', title: 'B' }] };
  const d = diff(prev, next);
  assert.equal(d.delta, -10);
  assert.deepEqual(d.regressions.map((x) => x.id), ['a']);
  assert.deepEqual(d.fixed.map((x) => x.id), ['b']);
});

test('gate blocks a NO-GO site and never loops', async () => {
  const blocked = await gate(DEMO);
  assert.equal(blocked.block, true);
  assert.match(blocked.reason, /NO-GO/);
  assert.equal((await gate(DEMO, { payload: { stop_hook_active: true } })).block, false);
  assert.equal((await gate(GOOD)).block, false);
  assert.equal((await gate('http://127.0.0.1:9')).block, false);
});

test('plugins normalise common finding shapes', () => {
  const out = normalize({ findings: [{ rule: 'x', message: 'Leaky', severity: 'error', file: 'a.js', line: 3 }] }, 'demo', 'security');
  assert.equal(out[0].id, 'demo:x');
  assert.equal(out[0].severity, 'high');
  assert.equal(out[0].status, 'fail');
  assert.equal(out[0].detail, 'a.js:3');
  assert.equal(normalize({ score: 92 }, 'citable', 'plugin:citable')[0].status, 'pass');
});

test('cli argument parsing', () => {
  assert.deepEqual(parseArgs(['vs', 'a.com', 'b.com', '--profile', 'saas']), { command: 'vs', pos: ['a.com', 'b.com'], flags: { profile: 'saas' } });
  assert.equal(parseArgs(['a.com', '--min-score=80']).flags['min-score'], '80');
  assert.equal(parseArgs(['a.com']).command, 'scan');
});

test('mcp server speaks JSON-RPC', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const replies = [];
  output.on('data', (d) => replies.push(...d.toString().trim().split('\n').map((l) => JSON.parse(l))));
  const rl = startMcp({ input, output });
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');
  input.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'golive_scan', arguments: { target: GOOD } } }) + '\n');
  for (let i = 0; i < 100 && replies.length < 3; i++) await new Promise((r) => setTimeout(r, 50));
  rl.close();
  assert.equal(replies.find((r) => r.id === 1).result.serverInfo.name, 'golive');
  assert.ok(replies.find((r) => r.id === 2).result.tools.length >= 4);
  const scanned = JSON.parse(replies.find((r) => r.id === 3).result.content[0].text);
  assert.equal(scanned.verdict, 'GO');
});

test('plugins run as commands and join the score', async () => {
  // A real plugin file run through the shell, quoted the same way on Windows and Unix.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'golive-plugin-'));
  const ok = path.join(dir, 'ok.mjs');
  const bad = path.join(dir, 'bad.mjs');
  fs.writeFileSync(ok, 'console.log("banner"); console.log(JSON.stringify({ findings: [{ id: "x", title: "Plugin finding", severity: "high", fix: "do it" }] }));');
  fs.writeFileSync(bad, 'process.exit(3);');
  const node = `"${process.execPath}"`;
  const r = await scan(GOOD, { plugins: [{ name: 'demo', run: `${node} "${ok}"`, category: 'security' }, { name: 'broken', run: `${node} "${bad}"` }] });
  const f = byId(r, 'demo:x');
  assert.equal(f.status, 'fail');
  assert.equal(f.category, 'security');
  assert.equal(byId(r, 'broken:run').status, 'skip');
  assert.ok(r.score < good.score);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('package.json and the runtime agree on the version', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.version, VERSION);
  assert.equal(pkg.bin.golive, 'bin/golive.js');
});
