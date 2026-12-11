// Regression tests for issues found by scanning 62 real websites.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { scan } from '../src/scan.js';
import { launchCard } from '../src/render/card.js';
import { cmdName } from '../src/ansi.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(here, '..', 'bin', 'golive.js');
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
const page = (body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Real world regression page</title>${head}</head><body><h1>Hello</h1>${body}</body></html>`;
const byId = (r, id) => r.results.find((x) => x.id === id);

test('meta refresh redirects are followed, and the report says so', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, '<html><head><noscript><meta http-equiv="refresh" content="0; url=/en/"></noscript></head><body>Redirecting</body></html>');
    if (req.url === '/en/') return send(res, page('<p>Real page</p>', '<meta name="viewport" content="width=device-width, initial-scale=1">'));
    return send(res, 'nope', 404);
  });
  const r = await scan(s);
  assert.match(r.url, /\/en\/$/);
  assert.equal(byId(r, 'viewport').status, 'pass');
  assert.match(r.notes.join(' '), /meta refresh/);
});

test('a JavaScript-only redirect page is flagged in the notes', async () => {
  const s = await serve((req, res) => send(res, '<html><head><title>Go</title><script>window.location.href = "/app/" + navigator.language;</script></head><body></body></html>'));
  assert.match((await scan(s)).notes.join(' '), /redirects with JavaScript/);
});

test('a store still behind its password page is a critical failure', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, '', 302, 'text/html', { location: '/password' });
    return send(res, page('<form><input type="password"></form>').replace('<body>', '<body class="template-password">'));
  });
  const r = await scan(s);
  assert.equal(byId(r, 'status').status, 'fail');
  assert.match(byId(r, 'status').detail, /password page/);
  assert.equal(r.verdict, 'NO-GO');
});

test('one working icon is enough; a broken extra one only warns', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, page('', '<link rel="icon" href="/favicon.ico"><link rel="icon" type="image/png" href="/icon-32.png">'));
    if (req.url === '/icon-32.png') return send(res, 'png', 200, 'image/png');
    return send(res, 'nope', 404);
  });
  const icon = byId(await scan(s), 'favicon');
  assert.equal(icon.status, 'warn');
  assert.match(icon.detail, /icon-32\.png works/);
});

test('community links count as a way to reach you; privacy pages are found even when not linked', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, page('<a href="https://github.com/acme/acme">GitHub</a><form><input type="text" name="q"></form>'));
    if (req.url === '/privacy') return send(res, page('<p>Privacy policy</p>'));
    return send(res, 'nope', 404);
  });
  const r = await scan(s);
  assert.equal(byId(r, 'contact').status, 'pass');
  assert.equal(byId(r, 'privacy-page').status, 'pass');
  assert.match(byId(r, 'privacy-page').detail, /not linked/);
});

test('on sites that answer every address, a missing privacy link is a warning, not a failure', async () => {
  const s = await serve((req, res) => send(res, page('<form><input type="email" name="email"></form>')));
  assert.equal(byId(await scan(s), 'privacy-page').status, 'warn');
});

test('response time is time to first byte, not the full download', async () => {
  const s = await serve((req, res) => {
    if (req.url !== '/') return send(res, 'nope', 404);
    res.writeHead(200, { 'content-type': 'text/html' });
    res.write(page('<p>start</p>').slice(0, 200));
    setTimeout(() => res.end(page('<p>end</p>').slice(200)), 1200);
  });
  const rt = byId(await scan(s, { timeout: 5000 }), 'response-time');
  // Local scans are judged too; the first byte arrived immediately even though the body took over a second.
  assert.equal(rt.status, 'pass', rt.detail);
});

test('website builder starter text is caught', async () => {
  const s = await serve((req, res) => send(res, page('<p>Just another WordPress site</p>')));
  assert.equal(byId(await scan(s), 'placeholder-copy').status, 'fail');
});

test('the CLI copes with response headers larger than Node defaults (Webflow-style)', async () => {
  const big = 'x'.repeat(24000);
  const s = await serve((req, res) => send(res, page('<p>ok</p>'), 200, 'text/html', { 'x-big': big }));
  const out = await new Promise((resolve) => {
    let buf = '';
    const env = { ...process.env, NO_COLOR: '1' };
    delete env.GOLIVE_CHILD;
    const child = spawn(process.execPath, [BIN, s, '--json', '--only', 'status'], { env });
    child.stdout.on('data', (d) => (buf += d));
    child.on('exit', (code) => resolve({ code, buf }));
  });
  assert.equal(out.code, 0);
  assert.equal(JSON.parse(out.buf).results[0].status, 'pass');
});

test('Launch Cards embed their fonts; next-step hints match how golive was started', () => {
  const svg = launchCard({ score: 90, grade: 'A', verdict: 'GO', target: 'acme.com', title: 'Acme', url: 'https://acme.com/', categories: [], results: [], priorities: [] });
  assert.match(svg, /@font-face\{font-family:'Space Grotesk'/);
  const before = process.env.npm_command;
  process.env.npm_command = 'exec';
  assert.equal(cmdName(), 'npx github:aijacob/golive');
  assert.equal(cmdName({ yes: true }), 'npx -y github:aijacob/golive');
  if (before === undefined) delete process.env.npm_command;
  else process.env.npm_command = before;
});

test('unknown paths that bounce to a sign-in page warn; bouncing to the home page fails', async () => {
  const app = await serve((req, res) => {
    if (req.url === '/') return send(res, page('<p>App</p>'));
    if (req.url.startsWith('/login')) return send(res, page('<p>Sign in</p>'));
    return send(res, '', 307, 'text/html', { location: '/login?next=' + encodeURIComponent(req.url) });
  });
  const a = byId(await scan(app), 'not-found');
  assert.equal(a.status, 'warn');
  assert.match(a.detail, /sign-in page/);
  const home = await serve((req, res) => (req.url === '/' ? send(res, page('<p>Home</p>')) : send(res, '', 301, 'text/html', { location: '/' })));
  const h = byId(await scan(home), 'not-found');
  assert.equal(h.status, 'fail');
  assert.match(h.detail, /home page/);
});

test('a privacy page that only redirects to sign-in is not counted as found', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/') return send(res, page('<form method="post"><input type="email" name="email"></form>'));
    if (req.url.startsWith('/login')) return send(res, page('<p>Sign in</p>'));
    if (req.url === '/privacy') return send(res, '', 302, 'text/html', { location: '/login' });
    return send(res, 'nope', 404);
  });
  assert.equal(byId(await scan(s), 'privacy-page').status, 'fail');
});

test('a search box or cookie-free analytics alone do not demand a privacy policy', async () => {
  const s = await serve((req, res) =>
    req.url === '/'
      ? send(res, page('<form action="/search" role="search"><input type="search" name="q"></form><script defer src="https://cdn.usefathom.com/script.js" data-site="ABC"></script>'))
      : send(res, 'nope', 404),
  );
  const p = byId(await scan(s), 'privacy-page');
  assert.equal(p.status, 'warn', p.detail);
  const n = await serve((req, res) => (req.url === '/' ? send(res, page('<form action="/newsletter" method="post"><input type="email" name="email"></form>')) : send(res, 'nope', 404)));
  const q = byId(await scan(n), 'privacy-page');
  assert.equal(q.status, 'fail');
  assert.match(q.detail, /a form that collects personal details/);
});
