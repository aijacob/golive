// End-to-end tests of the command-line tool, run exactly as a user would.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeCert } from '../src/checks/security.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(here, '..', 'bin', 'golive.js');
const DEMO = path.join(here, '..', 'examples', 'demo-site');
const GOOD = path.join(here, '..', 'examples', 'good-site');

function golive(args, { cwd, input } = {}) {
  const env = { ...process.env, NO_COLOR: '1' };
  delete env.FORCE_COLOR;
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, input, encoding: 'utf8', env, timeout: 60000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'golive-cli-'));

test('help, version and the check list', () => {
  assert.match(golive([]).out, /Usage/);
  assert.match(golive(['--help']).out, /golive roast/);
  assert.match(golive(['--version']).out.trim(), /^\d+\.\d+\.\d+$/);
  const checks = golive(['checks']).out;
  assert.match(checks, /exposed-files/);
  assert.match(checks, /\[gcc\]/);
});

test('scan prints a report, and --json / --md stay machine-readable', () => {
  const human = golive([GOOD]);
  assert.equal(human.code, 0);
  assert.match(human.out, /GO/);
  assert.match(human.out, /Cleared for launch/);
  const json = golive([DEMO, '--json']);
  const report = JSON.parse(json.out);
  assert.equal(report.verdict, 'NO-GO');
  assert.equal(json.err, '', 'nothing extra on stderr when not a TTY');
  const md = golive([DEMO, '--md']);
  assert.match(md.out, /^<!-- golive-report -->/);
  const all = golive([GOOD, '--all']).out;
  assert.match(all, /PASSED/);
});

test('exit codes: gates, usage mistakes and unreachable sites', () => {
  assert.equal(golive([GOOD, '--min-score', '90']).code, 0);
  assert.equal(golive([GOOD, '--min-score', '99']).code, 1);
  assert.equal(golive([DEMO, '--strict']).code, 1);
  assert.equal(golive([GOOD, '--profle', 'saas']).code, 64);
  assert.equal(golive([GOOD, '--profile']).code, 64);
  assert.equal(golive([GOOD, '--profile', 'nope']).code, 64);
  assert.equal(golive([GOOD, '--min-score', 'abc']).code, 64);
  assert.equal(golive(['./no-such-folder']).code, 64);
  const down = golive(['http://127.0.0.1:59998']);
  assert.equal(down.code, 2);
  assert.match(down.err, /Is the server running/);
  assert.match(golive(['http://127.0.0.1:9']).err, /ports browsers refuse/);
  assert.ok(!/\x1b\[/.test(down.err), 'no stray terminal codes when piped');
});

test('roast and versus', () => {
  const roast = golive(['roast', DEMO]).out;
  assert.match(roast, /roast mode/);
  assert.match(roast, /\.env is public/);
  const vs = golive(['vs', GOOD, DEMO]).out;
  assert.match(vs, /wins by \d+ points/);
  assert.match(vs, /beats/);
  assert.equal(golive(['vs', GOOD]).code, 64);
});

test('card, badge, kit and fix write their files', () => {
  const dir = tmp();
  assert.equal(golive(['card', GOOD], { cwd: dir }).code, 0);
  assert.equal(golive(['card', DEMO, '--roast', '--out', 'roast.svg'], { cwd: dir }).code, 0);
  assert.equal(golive(['card', GOOD, '--vs', DEMO, '--out', 'vs.svg'], { cwd: dir }).code, 0);
  assert.equal(golive(['badge', GOOD], { cwd: dir }).code, 0);
  assert.equal(golive(['badge', GOOD, '--shields'], { cwd: dir }).code, 0);
  assert.equal(golive(['kit', DEMO, '--domain', 'https://pulsebox.io'], { cwd: dir }).code, 0);
  assert.equal(golive(['fix', DEMO], { cwd: dir }).code, 0);
  for (const f of ['golive-card.svg', 'roast.svg', 'vs.svg', 'golive-badge.svg', 'golive-badge.json', 'golive-kit/GOLIVE_KIT.md', 'golive-kit/robots.txt', 'golive-kit/.well-known/security.txt', 'GOLIVE_FIXES.md']) {
    assert.ok(fs.existsSync(path.join(dir, f)), `${f} missing`);
  }
  for (const f of ['golive-card.svg', 'roast.svg', 'vs.svg', 'golive-badge.svg', 'golive-kit/og-image.svg']) {
    assert.match(fs.readFileSync(path.join(dir, f), 'utf8'), /^<svg[\s\S]*<\/svg>\s*$/);
  }
  JSON.parse(fs.readFileSync(path.join(dir, 'golive-kit/site.webmanifest'), 'utf8'));
  assert.match(fs.readFileSync(path.join(dir, 'golive-kit/sitemap.xml'), 'utf8'), /https:\/\/pulsebox\.io\/features/);
  assert.match(fs.readFileSync(path.join(dir, 'GOLIVE_FIXES.md'), 'utf8'), /## 1\./);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('watch saves a baseline per target, then reports regressions with exit 1', () => {
  const dir = tmp();
  const site = path.join(dir, 'site');
  fs.cpSync(GOOD, site, { recursive: true });
  const first = golive(['watch', './site'], { cwd: dir });
  assert.equal(first.code, 0);
  assert.match(first.out, /Baseline saved/);
  assert.equal(fs.readdirSync(path.join(dir, '.golive')).length, 1);
  assert.equal(golive(['watch', './site'], { cwd: dir }).code, 0);
  const html = path.join(site, 'index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('<meta name="theme-color"', '<meta name="robots" content="noindex"><meta name="theme-color"'));
  const after = golive(['watch', './site'], { cwd: dir });
  assert.equal(after.code, 1);
  assert.match(after.out, /regression/);
  assert.match(after.out, /Not blocked from search/);
  assert.equal(golive(['watch', './site', '--no-fail'], { cwd: dir }).code, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('init writes config, workflow and the Claude Code hook once', () => {
  const dir = tmp();
  assert.equal(golive(['init', 'https://acme.com', '--hook', '--profile', 'saas'], { cwd: dir }).code, 0);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'golive.config.json'), 'utf8'));
  assert.equal(cfg.url, 'https://acme.com');
  assert.equal(cfg.profile, 'saas');
  assert.match(fs.readFileSync(path.join(dir, '.github/workflows/golive.yml'), 'utf8'), /aijacob\/golive@v0\.1\.1/);
  const settings = JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'));
  assert.equal(settings.hooks.Stop.length, 1);
  golive(['init', '--hook'], { cwd: dir });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.claude/settings.json'), 'utf8')).hooks.Stop.length, 1, 'hook added only once');
  assert.equal(golive(['init', '--profile', 'nope'], { cwd: tmp() }).code, 64);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('gate speaks the Claude Code Stop hook protocol', () => {
  const blocked = golive(['gate', DEMO], { input: JSON.stringify({ stop_hook_active: false }) });
  assert.equal(blocked.code, 0);
  const decision = JSON.parse(blocked.out);
  assert.equal(decision.decision, 'block');
  assert.match(decision.reason, /NO-GO/);
  assert.equal(golive(['gate', DEMO], { input: JSON.stringify({ stop_hook_active: true }) }).out, '');
  assert.equal(golive(['gate', GOOD], { input: '{}' }).out, '');
  const rel = golive(['gate', './examples/demo-site'], { input: JSON.stringify({ cwd: path.join(here, '..') }), cwd: os.tmpdir() });
  assert.equal(JSON.parse(rel.out).decision, 'block', 'relative targets resolve against the session folder');
});

test('mcp answers over stdio and keeps stdout clean', () => {
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'golive_roast', arguments: { target: DEMO } } },
    { jsonrpc: '2.0', id: 4, method: 'nope' },
  ];
  const r = spawnSync(process.execPath, [BIN, 'mcp'], { input: lines.map((l) => JSON.stringify(l)).join('\n') + '\n', encoding: 'utf8', timeout: 60000 });
  const replies = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(replies.length, 4, 'one reply per request, none for the notification');
  assert.equal(replies.find((x) => x.id === 3).result.content[0].type, 'text');
  assert.equal(replies.find((x) => x.id === 4).error.code, -32601);
});

test('certificate expiry is judged against the certificate lifetime', () => {
  const D = 86400000;
  const now = Date.UTC(2026, 0, 1);
  const cert = (life, left) => judgeCert({ validFrom: now - (life - left) * D, validTo: now + left * D }, now).status;
  assert.equal(cert(398, 30), 'pass');
  assert.equal(cert(398, 15), 'warn');
  assert.equal(cert(90, 25), 'pass');
  assert.equal(cert(90, 15), 'warn');
  assert.equal(cert(90, 5), 'fail');
  assert.equal(cert(47, 20), 'pass');
  assert.equal(cert(6, 3), 'pass');
  assert.equal(cert(6, 0.3), 'fail');
  assert.equal(cert(90, -1), 'fail');
});
