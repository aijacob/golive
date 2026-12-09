// HTTP layer: redirect-aware fetch with timeouts, size caps and a per-scan cache.

const UA = 'Mozilla/5.0 (compatible; golive/0.1; +https://github.com/aijacob/golive)';
const MAX_BODY = 3 * 1024 * 1024; // 3 MB is plenty for HTML and scripts we inspect

export function createFetcher({ timeout = 10000, userAgent } = {}) {
  userAgent = userAgent || UA;
  const cache = new Map();

  async function request(url, { method = 'GET', follow = true, maxRedirects = 10, headers = {} } = {}) {
    const key = `${method} ${url} ${follow}`;
    if (cache.has(key)) return cache.get(key);
    const p = doRequest(url, { method, follow, maxRedirects, headers });
    cache.set(key, p);
    return p;
  }

  async function doRequest(url, { method, follow, maxRedirects, headers }) {
    const redirects = [];
    let current = url;
    const started = Date.now();
    for (let hop = 0; hop <= maxRedirects; hop++) {
      let res;
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeout);
      try {
        res = await fetch(current, {
          method,
          redirect: 'manual',
          signal: ac.signal,
          headers: {
            'user-agent': userAgent,
            // Ask like a browser does: some sites serve their app only when HTML is accepted.
            accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'accept-language': 'en;q=0.9',
            ...headers,
          },
        });
      } catch (err) {
        clearTimeout(timer);
        return {
          ok: false,
          url,
          finalUrl: current,
          status: 0,
          error: err.name === 'AbortError' ? `timed out after ${timeout}ms` : (err.cause && (err.cause.code || err.cause.message)) || err.message,
          headers: {},
          body: '',
          redirects,
          ms: Date.now() - started,
        };
      }
      const location = res.headers.get('location');
      if (follow && res.status >= 300 && res.status < 400 && location) {
        clearTimeout(timer);
        try { await res.body?.cancel(); } catch { /* ignore */ }
        let next;
        try {
          next = new URL(location, current).toString();
        } catch {
          return { ok: false, url, finalUrl: current, status: 0, error: `invalid redirect to "${location.slice(0, 80)}"`, headers: {}, body: '', redirects, ms: Date.now() - started };
        }
        redirects.push({ from: current, to: next, status: res.status });
        current = next;
        continue;
      }
      const ttfb = Date.now() - started;
      const hdrs = {};
      res.headers.forEach((v, k) => { hdrs[k.toLowerCase()] = v; });
      let body = '';
      let truncated = false;
      let decodeError = false;
      if (method !== 'HEAD') {
        const read = await readCapped(res, MAX_BODY);
        truncated = read.truncated;
        decodeError = read.decodeError || false;
        body = decodeBody(read.buf, hdrs['content-type']);
      } else {
        try { await res.body?.cancel(); } catch { /* ignore */ }
      }
      clearTimeout(timer);
      return {
        ok: res.status >= 200 && res.status < 300,
        url,
        finalUrl: current,
        status: res.status,
        headers: hdrs,
        body,
        truncated,
        decodeError,
        redirects,
        ttfb,
        ms: Date.now() - started,
      };
    }
    return { ok: false, url, finalUrl: current, status: 0, error: 'too many redirects', headers: {}, body: '', redirects, ms: Date.now() - started };
  }

  return { request, get: (u, o) => request(u, { ...o, method: 'GET' }) };
}

async function readCapped(res, cap) {
  if (!res.body) return { buf: Buffer.alloc(0), truncated: false };
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    let step;
    try {
      step = await reader.read();
    } catch (err) {
      // A body that cannot be decompressed is the server's fault, not a slow connection.
      const code = err?.cause?.code || err?.code || '';
      if (/^Z_|ERR_.*(DECOMPRESS|BROTLI|ZLIB)/.test(code)) return { buf: Buffer.alloc(0), truncated: false, decodeError: code };
      // Timed out or the connection dropped mid-body: keep what arrived and say so.
      return { buf: Buffer.concat(chunks.map((u) => Buffer.from(u))), truncated: true };
    }
    const { done, value } = step;
    if (done) break;
    size += value.length;
    if (size > cap) {
      chunks.push(value.slice(0, value.length - (size - cap)));
      try { await reader.cancel(); } catch { /* ignore */ }
      break;
    }
    chunks.push(value);
  }
  return { buf: Buffer.concat(chunks.map((u) => Buffer.from(u))), truncated: false };
}

// Honour the declared charset (header first, then <meta charset>), so older Arabic,
// Cyrillic or Latin-1 sites are read correctly. Falls back to UTF-8.
export function decodeBody(buf, contentType = '') {
  if (!buf || !buf.length) return '';
  let charset = (String(contentType).match(/charset=["']?([\w-]+)/i) || [])[1];
  if (!charset) {
    const head = buf.subarray(0, 2048).toString('latin1');
    charset = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1];
  }
  charset = (charset || 'utf-8').toLowerCase();
  if (charset === 'utf8' || charset === 'utf-8') return buf.toString('utf8').replace(/^\uFEFF/, '');
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return buf.toString('utf8');
  }
}
