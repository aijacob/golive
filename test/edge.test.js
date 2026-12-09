// Edge cases found by deep-testing the published package.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scan } from '../src/scan.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(here, '..', 'bin', 'golive.js');
const GOOD = path.join(here, '..', 'examples', 'good-site');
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
const page = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Edge case page title</title></head><body><h1>Edge</h1>${body}</body></html>`;
const cli = (args, opts = {}) => {
  const env = { ...process.env, NO_COLOR: '1' };
  delete env.GOLIVE_CHILD;
  return spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env, timeout: 60000, ...opts });
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'golive-edge-'));

test('a PDF or JSON address is refused as "not a web page" instead of being scored', async () => {
  const s = await serve((req, res) => {
    res.writeHead(200, { 'content-type': req.url === '/pdf' ? 'application/pdf' : 'application/json' });
    res.end(req.url === '/pdf' ? '%PDF-1.4' : '{"ok":true}');
  });
  await assert.rejects(scan(`${s}/pdf`), /is not a web page \(it answered with application\/pdf\)/);
  await assert.rejects(scan(`${s}/api`), /application\/json/);
});

test('HTML served with the wrong content type is still scanned', async () => {
  const s = await serve((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(page('<p>hi</p>')); });
  assert.ok((await scan(s)).score >= 0);
});

test('a redirect to an invalid address is explained, not "Invalid URL"', async () => {
  const s = await serve((req, res) => { res.writeHead(301, { location: 'http://[::1' }); res.end(); });
  await assert.rejects(scan(s), /redirects to an address that is not valid/);
});

test('a body that cannot be decompressed is reported as a server problem', async () => {
  const s = await serve((req, res) => { res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }); res.end('not gzip'); });
  await assert.rejects(scan(s), /could not be decompressed \(Content-Encoding: gzip\)/);
  const ok = await serve((req, res) => { res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }); res.end(zlib.gzipSync(page(''))); });
  assert.ok((await scan(ok)).score > 0);
});

test('error pages carry a note so the findings are not read as a review of the real page', async () => {
  const s = await serve((req, res) => {
    const code = Number(req.url.slice(1)) || 404;
    res.writeHead(code, { 'content-type': 'text/html' });
    res.end(page(''));
  });
  assert.match((await scan(`${s}/401`)).notes.join(' '), /asks for a password \(401\)/);
  assert.match((await scan(`${s}/500`)).notes.join(' '), /answered 500/);
});

test('a folder without index.html points to the build folder inside it', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.copyFileSync(path.join(GOOD, 'index.html'), path.join(dir, 'dist', 'index.html'));
  await assert.rejects(scan(dir), (err) => err.code === 'NO_INDEX' && /has no index\.html/.test(err.message) && /dist/.test(err.message));
  const empty = tmp();
  await assert.rejects(scan(empty), /Build your site first/);
});

test('index.htm, a single HTML file and file:// URLs all scan', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'index.htm'), page('<a href="/about.html">About</a>'));
  fs.writeFileSync(path.join(dir, 'about.html'), page('<p>About us</p>'));
  assert.notEqual((await scan(dir)).results.find((r) => r.id === 'status').status, 'fail');
  const about = await scan(path.join(dir, 'about.html'));
  assert.match(about.target, /about\.html$/);
  assert.equal(about.results.find((r) => r.id === 'status').status, 'pass');
  assert.ok((await scan(pathToFileURL(dir).href)).score > 0);
  await assert.rejects(scan('ftp://example.com'), (err) => err.code === 'USAGE' && /not ftp:\/\//.test(err.message));
});

test('category names people type work in --only, and checks lists the keys', () => {
  const r = cli([GOOD, '--only', 'search', '--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout).results.every((x) => x.category === 'discover'));
  assert.match(cli(['checks']).stdout, /Search & AI \(discover\)/);
  const bad = cli([GOOD, '--skip', 'nope']);
  assert.equal(bad.status, 64);
  assert.match(bad.stderr, /Categories: security, discover/);
});

test('--min-score above 100 is a usage error', () => {
  const r = cli([GOOD, '--min-score', '200']);
  assert.equal(r.status, 64);
  assert.match(r.stderr, /out of 100/);
});

test('fix --claude does not open Claude Code without an interactive terminal', () => {
  const dir = tmp();
  const r = cli(['fix', GOOD, '--claude', '--out', path.join(dir, 'FIXES.md')], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Not an interactive terminal/);
});

test('card --png works with only a system Chrome or Edge (no Playwright)', async (t) => {
  const { findBrowser } = await import('../src/render/png.js');
  if (!findBrowser()) return t.skip('no Chrome, Edge or Chromium on this machine');
  const dir = tmp();
  const env = { ...process.env, NO_COLOR: '1', NODE_PATH: '' };
  delete env.GOLIVE_CHILD;
  const r = spawnSync(process.execPath, [BIN, 'card', GOOD, '--png', '--out', 'card.png'], { cwd: dir, env, encoding: 'utf8', timeout: 90000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const png = fs.readFileSync(path.join(dir, 'card.png'));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 2400);
});
