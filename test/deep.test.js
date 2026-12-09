// Regression tests for issues found in the deep audit.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Doc, decodeEntities } from '../src/html.js';
import { decodeBody } from '../src/fetcher.js';
import { scan, normalizeUrl } from '../src/scan.js';
import { serveFolder } from '../src/serve.js';
import { roastLines } from '../src/render/roast.js';
import { webhookPayload, baselinePath } from '../src/commands/watch.js';
import { allChecks } from '../src/checks/index.js';
import { resultFactory } from '../src/model.js';

const servers = [];
after(() => Promise.all(servers.map((s) => new Promise((r) => s.close(r)))));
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
const byId = (r, id) => r.results.find((x) => x.id === id);
const check = (id) => allChecks.find((c) => c.id === id);
const runCheck = (id, ctx) => check(id).run(ctx, resultFactory(check(id)));

test('attribute values containing ">" are read in full', () => {
  const d = new Doc('<meta name="description" content="Fast > slow, always"><a href="/x" title="a > b">Link</a>');
  assert.equal(d.meta('description'), 'Fast > slow, always');
  assert.equal(d.anchors()[0].text, 'Link');
});

test('entities are decoded once, not twice', () => {
  assert.equal(decodeEntities('&amp;lt;b&amp;gt; &copy; &#8212; &#x41;'), '&lt;b&gt; © — A');
});

test('code inside scripts is never read as tags', () => {
  const d = new Doc('<script>if (a<meta.length) x = "<a href=\'/fake\'>"</script><a href="/real">Real</a>');
  assert.equal(d.tags('meta').length, 0);
  assert.deepEqual(d.anchors().map((a) => a.href), ['/real']);
});

test('pages in legacy charsets are decoded correctly', () => {
  const arabic = Buffer.concat([Buffer.from('<meta charset="windows-1256"><title>'), Buffer.from([0xe3, 0xd1, 0xcd, 0xc8, 0xc7]), Buffer.from('</title>')]);
  assert.match(decodeBody(arabic), /مرحبا/);
  assert.equal(decodeBody(Buffer.from([0x63, 0x61, 0x66, 0xe9]), 'text/html; charset=ISO-8859-1'), 'café');
});

test('the build-folder server refuses path traversal', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'golive-trav-'));
  fs.mkdirSync(path.join(root, 'dist'));
  fs.mkdirSync(path.join(root, 'dist-secret'));
  fs.writeFileSync(path.join(root, 'dist', 'index.html'), '<h1>ok</h1>');
  fs.writeFileSync(path.join(root, 'dist-secret', 'key.txt'), 'SECRET');
  const s = await serveFolder(path.join(root, 'dist'));
  const port = new URL(s.url).port;
  for (const p of ['/..%2fdist-secret/key.txt', '/../dist-secret/key.txt', '/%2e%2e/dist-secret/key.txt']) {
    const raw = await new Promise((resolve) => {
      let buf = '';
      const sock = net.connect(port, '127.0.0.1', () => sock.write(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
      sock.on('data', (d) => (buf += d));
      sock.on('end', () => resolve(buf));
    });
    assert.ok(!raw.includes('SECRET'), `leaked via ${p}`);
  }
  await s.close();
  fs.rmSync(root, { recursive: true, force: true });
});

test('private network addresses are treated as local http', () => {
  assert.equal(normalizeUrl('192.168.1.20:3000'), 'http://192.168.1.20:3000/');
  assert.equal(normalizeUrl('10.0.0.5'), 'http://10.0.0.5/');
  assert.equal(normalizeUrl('172.20.1.1:8080'), 'http://172.20.1.1:8080/');
  assert.equal(normalizeUrl('172.40.1.1'), 'https://172.40.1.1/');
});

test('folder scans check absolute production asset URLs against the build itself', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'golive-abs-'));
  const head = (img) => `<meta property="og:image" content="${img}"><link rel="icon" href="https://golive-test.invalid/favicon.svg">`;
  fs.writeFileSync(path.join(root, 'index.html'), `<html lang="en"><head><title>Absolute asset test page</title>${head('https://golive-test.invalid/og.png')}</head><body><h1>x</h1></body></html>`);
  fs.writeFileSync(path.join(root, 'og.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(root, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const r = await scan(root);
  assert.equal(byId(r, 'og-image').status, 'pass');
  assert.equal(byId(r, 'favicon').status, 'pass');
  fs.rmSync(path.join(root, 'og.png'));
  const missing = await scan(root);
  assert.equal(byId(missing, 'og-image').status, 'warn');
  assert.match(byId(missing, 'og-image').detail, /before deploy/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('canonical on another domain warns; googlebot noindex and bot-specific X-Robots-Tag are read correctly', async () => {
  const doc = (html) => new Doc(html, 'https://acme.com/');
  const base = { isLocal: false, finalUrl: new URL('https://acme.com/'), headers: {} };
  assert.equal((await runCheck('canonical', { ...base, doc: doc('<link rel="canonical" href="https://staging.acme-preview.com/">') })).status, 'warn');
  assert.equal((await runCheck('canonical', { ...base, doc: doc('<link rel="canonical" href="https://www.acme.com/">') })).status, 'pass');
  assert.equal((await runCheck('noindex', { ...base, doc: doc('<meta name="googlebot" content="noindex">') })).status, 'fail');
  assert.equal((await runCheck('noindex', { ...base, doc: doc('<meta name="robots" content="none">') })).status, 'fail');
  assert.equal((await runCheck('noindex', { ...base, headers: { 'x-robots-tag': 'bingbot: noindex' }, doc: doc('') })).status, 'pass');
  assert.equal((await runCheck('noindex', { ...base, headers: { 'x-robots-tag': 'noindex, max-snippet:-1' }, doc: doc('') })).status, 'fail');
});

test('source maps are found through sourceMappingURL, and library example IDs are not your config', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, '<html lang="en"><head><title>Source map and tag ID test</title></head><body><h1>x</h1><script src="/static/app.js"></script><script src="https://www.googletagmanager.com/gtag/js?id=G-REALID1234"></script></body></html>');
    if (req.url === '/static/app.js') return send(res, 'throw new Error("Measurement ID must look like G-XXXXXXXXXX");\n//# sourceMappingURL=/maps/app.js.map', 200, 'text/javascript');
    if (req.url === '/maps/app.js.map') return send(res, '{"version":3,"sources":["a.ts"]}', 200, 'application/json');
    return send(res, 'nope', 404);
  });
  const r = await scan(s);
  assert.equal(byId(r, 'source-maps').status, 'warn');
  assert.match(byId(r, 'source-maps').detail, /\/maps\/app\.js\.map/);
  assert.equal(byId(r, 'tracking-ids').status, 'pass');
});

test('links are checked with HEAD, and servers that reject HEAD fall back to GET', async () => {
  let gets = 0;
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, '<html lang="en"><head><title>HEAD fallback test page</title></head><body><h1>x</h1><a href="/doc.pdf">pdf</a><a href="/nohead">n</a></body></html>');
    if (req.method === 'HEAD' && req.url === '/nohead') return send(res, '', 405);
    if (req.method === 'GET' && req.url === '/doc.pdf') gets += 1;
    return send(res, 'ok', 200, req.url.endsWith('.pdf') ? 'application/pdf' : 'text/html');
  });
  const r = await scan(s);
  assert.equal(byId(r, 'broken-links').status, 'pass');
  assert.equal(gets, 0, 'the PDF should not have been downloaded');
});

test('roast lines only describe what was actually found', () => {
  const line = (p) => roastLines({ priorities: [p] });
  assert.deepEqual(line({ id: 'og-image', status: 'warn', detail: 'relative URL' }), []);
  assert.deepEqual(line({ id: 'privacy-page', status: 'warn', detail: 'no privacy policy link' }), []);
  assert.deepEqual(line({ id: 'robots-txt', status: 'warn', detail: 'no /robots.txt' }), []);
  assert.deepEqual(line({ id: 'title', status: 'warn', detail: 'too short' }), []);
  assert.equal(line({ id: 'title', status: 'fail', detail: 'generic title: "Home"', meta: { genericTitle: 'Home' } }).length, 1);
});

test('webhooks get the right payload and baselines are kept per target', () => {
  assert.deepEqual(webhookPayload('https://discord.com/api/webhooks/1/abc', 'hi'), { content: 'hi' });
  assert.deepEqual(webhookPayload('https://hooks.slack.com/services/T/B/X', 'hi'), { text: 'hi' });
  assert.notEqual(baselinePath('acme.com'), baselinePath('./dist'));
  assert.equal(baselinePath('acme.com'), path.join('.golive', 'acme.com.json'));
});
