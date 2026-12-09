// Edge cases against real local HTTP servers: redirects, bot walls, SPA fallbacks, broken servers.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { scan } from '../src/scan.js';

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

const page = (body, head = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Test page for golive edge cases</title>${head}</head><body>${body}</body></html>`;
const html = (res, body, status = 200, headers = {}) => {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers });
  res.end(body);
};
const byId = (r, id) => r.results.find((x) => x.id === id);

test('UTM parameters lost in a redirect are caught, kept ones pass', async () => {
  const strip = await serve((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/') return html(res, '', 301, { location: '/landing' });
    return html(res, page('<h1>Landing</h1>'));
  });
  const keep = await serve((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/') return html(res, '', 301, { location: '/landing' + u.search });
    return html(res, page('<h1>Landing</h1>'));
  });
  assert.equal(byId(await scan(strip), 'utm-survival').status, 'fail');
  assert.equal(byId(await scan(keep), 'utm-survival').status, 'pass');
});

test('a bot-protection page stops the scan with a clear message instead of a fake score', async () => {
  const wall = await serve((req, res) =>
    html(res, '<!DOCTYPE html><html><head><title>Just a moment...</title><meta name="robots" content="noindex"></head><body></body></html>', 403, { 'cf-mitigated': 'challenge', 'cf-ray': 'abc' }),
  );
  await assert.rejects(() => scan(wall), (err) => err.code === 'BLOCKED' && /Cloudflare/.test(err.message));
});

test('an SPA that answers every path with index.html is not mistaken for real files', async () => {
  const spa = await serve((req, res) =>
    html(res, page('<div id="root"></div><script type="module" src="/assets/index.js"></script>', '<meta name="viewport" content="width=device-width, initial-scale=1">')),
  );
  const r = await scan(spa);
  assert.equal(byId(r, 'exposed-files').status, 'pass');
  assert.equal(byId(r, 'source-maps').status, 'pass');
  assert.equal(byId(r, 'robots-txt').status, 'warn');
  assert.equal(byId(r, 'llms-txt').status, 'warn');
  assert.equal(byId(r, 'sitemap').status, 'warn');
  assert.equal(byId(r, 'favicon').status, 'fail');
  assert.match(byId(r, 'favicon').detail, /HTML page/);
  assert.equal(byId(r, 'not-found').status, 'fail');
  assert.equal(byId(r, 'js-only').status, 'fail');
  assert.equal(byId(r, 'secrets').status, 'pass');
});

test('a short but real page is a warning, not an empty-shell failure', async () => {
  const short = await serve((req, res) => html(res, page('<h1>Hello</h1><p>Short and sweet.</p><script src="https://plausible.io/js/script.js"></script>')));
  assert.equal(byId(await scan(short), 'js-only').status, 'warn');
});

test('X-Robots-Tag noindex is a critical NO-GO', async () => {
  const s = await serve((req, res) => html(res, page('<h1>Hi</h1>'), 200, { 'x-robots-tag': 'noindex' }));
  const r = await scan(s);
  assert.equal(byId(r, 'noindex').status, 'fail');
  assert.equal(r.verdict, 'NO-GO');
});

test('a homepage returning 500 is reported, not crashed on', async () => {
  const s = await serve((req, res) => html(res, '<h1>Internal error</h1>', 500));
  const r = await scan(s);
  assert.equal(byId(r, 'status').status, 'fail');
  assert.equal(r.verdict, 'NO-GO');
});

test('timeouts and redirect loops give readable errors', async () => {
  const slow = await serve((req, res) => setTimeout(() => html(res, page('late')), 3000));
  await assert.rejects(() => scan(slow, { timeout: 500 }), /did not respond in time/);
  const loop = await serve((req, res) => html(res, '', 302, { location: req.url === '/a' ? '/b' : '/a' }));
  await assert.rejects(() => scan(loop), /too many redirects/);
});

test('non-HTML responses and huge pages do not crash', async () => {
  const json = await serve((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
  const r = await scan(json);
  assert.equal(byId(r, 'title').status, 'fail');
  const big = 'x'.repeat(4 * 1024 * 1024);
  const huge = await serve((req, res) => html(res, page(`<h1>Big</h1><p>${big}</p>`)));
  const h = await scan(huge);
  assert.equal(byId(h, 'page-weight').status, 'fail');
});

test('rate-limited links are unverified, real 404s are broken', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return html(res, page('<h1>Home</h1><a href="/ok">ok</a><a href="/limited">l</a><a href="/gone">g</a>'));
    if (req.url === '/limited') return html(res, 'slow down', 429);
    if (req.url === '/gone') return html(res, 'nope', 404);
    return html(res, page('<h1>OK</h1>'));
  });
  const link = byId(await scan(s), 'broken-links');
  assert.equal(link.status, 'fail');
  assert.match(link.detail, /\/gone/);
  assert.doesNotMatch(link.detail, /\/limited \(/);
  assert.match(link.detail, /1 could not be verified/);
});

test('tag loaders are counted per ID in the page, not in bundles', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/app.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      return res.end('const u = "https://www.googletagmanager.com/gtag/js?id=G-ABCDEF1234";');
    }
    return html(
      res,
      page(
        '<h1>Hi</h1><script src="/app.js"></script>',
        '<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABCDEF1234"></script><script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789"></script>',
      ),
    );
  });
  assert.equal(byId(await scan(s), 'duplicate-tags').status, 'pass');
});

test('documentation example keys and tutorials are not flagged as leaks', async () => {
  const s = await serve((req, res) =>
    html(
      res,
      page(
        '<h1>Docs</h1><p>Set AWS_ACCESS_KEY_ID to your key, for example AKIAIOSFODNN7EXAMPLE.</p><pre><code>-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----</code></pre><p>Undefined behaviour in C is undefined.</p><p>Grow your company with a clear plan. Your company name goes on the invoice.</p>',
      ),
    ),
  );
  const r = await scan(s);
  assert.equal(byId(r, 'secrets').status, 'pass');
  assert.equal(byId(r, 'placeholder-copy').status, 'pass');
});

test('an unsafe Referrer-Policy warns, an unset one passes', async () => {
  const unsafe = await serve((req, res) => html(res, page('<h1>Hi</h1>'), 200, { 'referrer-policy': 'unsafe-url' }));
  const unset = await serve((req, res) => html(res, page('<h1>Hi</h1>')));
  assert.equal(byId(await scan(unsafe), 'referrer-policy').status, 'warn');
  assert.equal(byId(await scan(unset), 'referrer-policy').status, 'pass');
});
