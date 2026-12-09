// Serve a local build folder (dist/, out/, public/) so golive can scan it before deploy.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export function serveFolder(root) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const candidates = [];
    const target = path.join(base, pathname);
    const rel = path.relative(base, target);
    if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(/[\\/]/).includes('.git')) {
      res.writeHead(403).end();
      return;
    }
    candidates.push(target);
    candidates.push(path.join(target, 'index.html'));
    candidates.push(path.join(target, 'index.htm'));
    candidates.push(target + '.html');
    for (const file of candidates) {
      try {
        const st = fs.statSync(file);
        if (st.isFile()) {
          const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
          res.writeHead(200, { 'content-type': type });
          if (req.method === 'HEAD') return res.end();
          fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
          return;
        }
      } catch { /* try next */ }
    }
    const notFound = path.join(base, '404.html');
    if (fs.existsSync(notFound)) {
      res.writeHead(404, { 'content-type': MIME['.html'] });
      fs.createReadStream(notFound).on('error', () => res.destroy()).pipe(res);
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () =>
          new Promise((r) => {
            server.close(() => r());
            // Node 18 otherwise waits for idle keep-alive sockets before closing.
            server.closeAllConnections?.();
          }),
      });
    });
  });
}
