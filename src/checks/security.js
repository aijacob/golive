import tls from 'node:tls';
import { defineCheck } from '../model.js';

const SECRET_PATTERNS = [
  { name: 'Stripe live secret key', re: /\b(sk|rk)_live_[0-9a-zA-Z]{20,}\b/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\b(ghp|gho|ghs|ghu)_[0-9A-Za-z]{30,}\b/ },
  { name: 'Slack token', re: /\bxox[bpas]-[0-9A-Za-z-]{20,}\b/ },
  { name: 'Anthropic API key', re: /\bsk-ant-[0-9A-Za-z_-]{20,}\b/ },
  { name: 'OpenAI API key', re: /\bsk-(?:proj-)?(?!ant-)(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Z])[A-Za-z0-9_-]{40,}\b/ },
  { name: 'Private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----\s*(?:\\n|[A-Za-z0-9+/=\s]){200,}/ },
  { name: 'Supabase service role key', re: /service_role[^\n]{0,40}eyJ[A-Za-z0-9_-]{20,}/ },
  { name: 'Hard-coded API secret', re: /\b[\w]*(?:secret[_-]?key|api[_-]?secret|client[_-]?secret|secretKey|apiSecret|clientSecret|private[_-]?key)["']?\s*[:=]\s*["'][A-Za-z0-9_-]{24,}["']/i },
];

// Values that appear in vendor documentation, not real credentials.
const DOC_EXAMPLE = /EXAMPLE|example|xxxxxxxx|XXXXXXXX|your[_-]?(api[_-]?)?key|<[^>]+>|\.\.\.|["'](?:pi|seti)_[A-Za-z0-9]+_secret_/;

export default [
  defineCheck({
    id: 'https',
    category: 'security',
    title: 'Served over HTTPS',
    severity: 'critical',
    stake: 'security',
    risk: 'Browsers mark the site "Not secure" and block form autofill. Visitors leave.',
    fix: 'Put the site behind HTTPS (most hosts give free certificates via Let\'s Encrypt) and redirect all http:// traffic.',
    run(ctx, r) {
      if (ctx.isLocal) return r.skip('local scan');
      return ctx.finalUrl.protocol === 'https:' ? r.pass('final URL is https') : r.fail(`final URL is ${ctx.finalUrl.href}`);
    },
  }),

  defineCheck({
    id: 'https-redirect',
    category: 'security',
    title: 'http:// redirects to https://',
    severity: 'high',
    stake: 'security',
    risk: 'Anyone typing your domain without https lands on an unencrypted page.',
    fix: 'Add a permanent 301 redirect from http:// to https:// at your host or CDN.',
    async run(ctx, r) {
      if (ctx.isLocal) return r.skip('local scan');
      if (ctx.finalUrl.protocol !== 'https:') return r.skip('site is not on https yet');
      const httpUrl = `http://${ctx.finalUrl.host}/`;
      const res = await ctx.fetch.get(httpUrl);
      // Port 80 closed is fine: current browsers try https first when someone types the bare domain.
      if (res.status === 0) return r.pass('plain http is not served at all; browsers go straight to https');
      const final = safeUrl(res.finalUrl);
      return final && final.protocol === 'https:' ? r.pass('redirects to https') : r.fail(`${httpUrl} stays on http`);
    },
  }),

  defineCheck({
    id: 'hsts',
    category: 'security',
    title: 'HSTS header',
    severity: 'medium',
    stake: 'security',
    risk: 'Without HSTS, a first visit can be downgraded to http on hostile Wi-Fi.',
    fix: 'Send `Strict-Transport-Security: max-age=31536000`. Add `includeSubDomains` once every subdomain serves HTTPS.',
    run(ctx, r) {
      if (ctx.isLocal) return r.skip('local scan');
      if (ctx.finalUrl.protocol !== 'https:') return r.skip('not on https');
      const v = ctx.headers['strict-transport-security'];
      if (!v) return r.fail('header missing');
      const age = Number((v.match(/max-age\s*=\s*"?(\d+)/i) || [])[1] || 0);
      return age >= 15552000 ? r.pass(v) : r.warn(`max-age is short (${age}s); aim for one year`);
    },
  }),

  defineCheck({
    id: 'csp',
    category: 'security',
    title: 'Content-Security-Policy',
    severity: 'medium',
    stake: 'security',
    risk: 'One injected script can skim forms or swap your checkout links.',
    fix: 'Start with `Content-Security-Policy-Report-Only`, watch reports for a week, then enforce.',
    run(ctx, r) {
      const header = ctx.headers['content-security-policy'];
      const meta = ctx.doc.httpEquiv('content-security-policy');
      if (header || meta) return r.pass(header ? 'set via header' : 'set via <meta>');
      if (ctx.headers['content-security-policy-report-only']) return r.warn('report-only, not enforced yet');
      if (ctx.isFolder) return r.skip('headers come from your host; add a <meta> CSP or check the live URL');
      return r.warn('no policy set');
    },
  }),

  defineCheck({
    id: 'clickjacking',
    category: 'security',
    title: 'Clickjacking protection',
    severity: 'medium',
    stake: 'security',
    risk: 'Another site can frame yours and trick people into clicking your buttons.',
    fix: 'Send `X-Frame-Options: DENY` or `Content-Security-Policy: frame-ancestors \'self\'`.',
    run(ctx, r) {
      const xfo = ctx.headers['x-frame-options'];
      const csp = ctx.headers['content-security-policy'] || '';
      if (xfo || /frame-ancestors/i.test(csp)) return r.pass(xfo ? `X-Frame-Options: ${xfo}` : 'frame-ancestors set');
      if (ctx.isFolder) return r.skip('set at your host; check the live URL');
      return r.warn('no X-Frame-Options or frame-ancestors');
    },
  }),

  defineCheck({
    id: 'nosniff',
    category: 'security',
    title: 'X-Content-Type-Options',
    severity: 'low',
    stake: 'security',
    risk: 'Browsers may guess file types and run uploads as scripts.',
    fix: 'Send `X-Content-Type-Options: nosniff`.',
    run(ctx, r) {
      if (/nosniff/i.test(ctx.headers['x-content-type-options'] || '')) return r.pass('nosniff');
      return ctx.isFolder ? r.skip('set at your host; check the live URL') : r.warn('header missing');
    },
  }),

  defineCheck({
    id: 'referrer-policy',
    category: 'security',
    title: 'Referrer-Policy',
    severity: 'low',
    stake: 'security',
    risk: 'An unsafe policy sends full URLs, including tokens in query strings, to every site you link to.',
    fix: 'Remove the unsafe value or send `Referrer-Policy: strict-origin-when-cross-origin` (the modern browser default).',
    run(ctx, r) {
      const v = (ctx.headers['referrer-policy'] || ctx.doc.meta('referrer') || '').trim();
      if (!v) return r.pass('not set, so browsers use the safe default (strict-origin-when-cross-origin)');
      if (/unsafe-url|no-referrer-when-downgrade|^always$/i.test(v)) return r.warn(`${v} leaks full URLs to other sites`);
      return r.pass(v);
    },
  }),

  defineCheck({
    id: 'server-leak',
    category: 'security',
    title: 'No stack fingerprint headers',
    severity: 'low',
    stake: 'security',
    risk: 'X-Powered-By tells attackers exactly which exploits to try.',
    fix: 'Remove `X-Powered-By` (Express: `app.disable(\'x-powered-by\')`; PHP: `expose_php = Off`).',
    run(ctx, r) {
      if (ctx.isFolder) return r.skip('set at your host');
      const v = ctx.headers['x-powered-by'];
      return v ? r.warn(`X-Powered-By: ${v}`) : r.pass('no X-Powered-By');
    },
  }),

  defineCheck({
    id: 'tls-expiry',
    category: 'security',
    title: 'TLS certificate not expiring soon',
    severity: 'high',
    stake: 'trust',
    risk: 'An expired certificate shows a full-page browser warning. Traffic drops to near zero.',
    fix: 'Turn on auto-renewal at your host, or renew the certificate now.',
    async run(ctx, r) {
      if (ctx.isLocal) return r.skip('local scan');
      if (ctx.finalUrl.protocol !== 'https:') return r.skip('not on https');
      const info = await certInfo(ctx.finalUrl.hostname, Number(ctx.finalUrl.port) || 443, ctx.timeout);
      // Not the site's fault (often a proxy or firewall on this network), so it should not cost points.
      if (!info) return r.skip('could not read the certificate from this network');
      const v = judgeCert(info);
      return r[v.status](v.detail, { meta: { days: v.days } });
    },
  }),

  defineCheck({
    id: 'mixed-content',
    category: 'security',
    title: 'No mixed content',
    severity: 'medium',
    stake: 'trust',
    risk: 'Browsers block http:// scripts and images on https pages, so parts of the page silently break.',
    fix: 'Change every http:// asset URL to https:// or a relative path.',
    run(ctx, r) {
      if (ctx.finalUrl.protocol !== 'https:') return r.skip('not on https');
      const hits = [];
      for (const tag of ['script', 'img', 'iframe', 'source', 'video', 'audio']) {
        for (const a of ctx.doc.tags(tag)) if (/^http:\/\//i.test(a.src || '')) hits.push(a.src);
      }
      for (const a of ctx.doc.links('stylesheet')) if (/^http:\/\//i.test(a.href || '')) hits.push(a.href);
      return hits.length ? r.fail(`${hits.length} insecure asset(s): ${hits.slice(0, 3).join(', ')}`) : r.pass('all assets load securely');
    },
  }),

  defineCheck({
    id: 'form-action',
    category: 'security',
    title: 'Forms submit over HTTPS',
    severity: 'critical',
    stake: 'security',
    risk: 'Form data, including emails and passwords, travels in plain text.',
    fix: 'Point every form `action` at an https:// endpoint.',
    run(ctx, r) {
      const forms = ctx.doc.tags('form');
      if (!forms.length) return r.skip('no forms on the page');
      const bad = forms.filter((f) => /^http:\/\//i.test(f.action || '') && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(f.action));
      return bad.length ? r.fail(`${bad.length} form(s) post to http://`) : r.pass(`${forms.length} form(s) checked`);
    },
  }),

  defineCheck({
    id: 'exposed-files',
    category: 'security',
    title: 'No exposed .env or .git',
    severity: 'critical',
    stake: 'security',
    risk: 'Your database passwords and API keys are one download away.',
    fix: 'Move the files out of the web root, block dotfiles at the server except /.well-known (nginx: `location ~ /\\.(?!well-known) { deny all; }`), and rotate every key that was exposed.',
    async run(ctx, r) {
      const notHtml = (b) => !/<html|<!doctype|<head|<body/i.test(b.slice(0, 2000));
      const env = (b) => notHtml(b) && /^[A-Z][A-Z0-9_]+=.+/m.test(b);
      const probes = [
        { path: '/.env', looks: env },
        { path: '/.env.local', looks: env },
        { path: '/.env.production', looks: env },
      ];
      // A build folder that contains .git is your repository, not what your host publishes, so skip it there.
      if (!ctx.isFolder) {
        probes.push(
          { path: '/.git/HEAD', looks: (b) => notHtml(b) && /^ref: refs\/|^[0-9a-f]{40}\s*$/m.test(b.trim()) },
          { path: '/.git/config', looks: (b) => notHtml(b) && /^\[core\]/m.test(b) && /repositoryformatversion/.test(b) },
        );
      }
      const found = [];
      for (const p of probes) {
        const res = await ctx.fetch.get(ctx.origin + p.path, { follow: false });
        if (res.status === 200 && p.looks(res.body)) found.push(p.path);
      }
      if (!found.length) return r.pass('dotfiles are not served');
      if (ctx.isFolder) return r.fail(`${found.join(', ')} is inside the folder you are about to deploy; if it is published as-is, it is public`);
      return r.fail(`publicly readable: ${found.join(', ')}`);
    },
  }),

  defineCheck({
    id: 'secrets',
    category: 'security',
    title: 'No secret keys in page or bundles',
    severity: 'critical',
    stake: 'security',
    risk: 'Anything in client code is public. Anyone can open DevTools and copy the key, and scrapers search for them.',
    fix: 'Move the key to a server-side environment variable, call the API from your backend, and rotate the leaked key today.',
    async run(ctx, r) {
      const sources = [{ name: 'page HTML', body: ctx.page.body }, ...(await ctx.scriptBodies())];
      const hits = [];
      for (const s of sources) {
        for (const p of SECRET_PATTERNS) {
          const m = s.body.match(p.re);
          if (m && !DOC_EXAMPLE.test(m[0])) hits.push(`${p.name} in ${s.name}`);
        }
      }
      if (hits.length) return r.fail(hits.slice(0, 4).join('; '));
      return r.pass(`${sources.length} source(s) scanned`);
    },
  }),

  defineCheck({
    id: 'source-maps',
    category: 'security',
    title: 'Source maps not public',
    severity: 'medium',
    stake: 'security',
    risk: 'Public source maps hand out your original source code, comments and internal API routes.',
    fix: 'Disable production source maps (Vite: `build.sourcemap: false`; Next.js: `productionBrowserSourceMaps: false`) or upload them privately to your error tracker.',
    async run(ctx, r) {
      const scripts = ctx.sameOriginScriptUrls().slice(0, 4);
      if (!scripts.length) return r.skip('no same-origin scripts');
      const bodies = await ctx.scriptBodies();
      const exposed = [];
      for (const s of scripts) {
        // Follow the bundle's own sourceMappingURL comment when it has one, otherwise try <bundle>.map.
        const body = (bodies.find((b) => b.name === new URL(s).pathname) || {}).body || '';
        const ref = (body.match(/[#@]\s*sourceMappingURL=(\S+)\s*$/m) || [])[1];
        if (ref && ref.startsWith('data:')) continue;
        let mapUrl = s + '.map';
        if (ref) { try { mapUrl = new URL(ref, s).toString(); } catch { /* keep default */ } }
        const res = await ctx.fetch.get(mapUrl, { follow: false });
        if (res.status === 200 && /"sources"\s*:/.test(res.body)) exposed.push(new URL(mapUrl).pathname);
      }
      return exposed.length ? r.warn(`public: ${exposed.join(', ')}`) : r.pass(`${scripts.length} bundle(s) checked`);
    },
  }),
];

// Judged against the certificate's own lifetime: 6-day, 47-day, 90-day and 1-year certificates renew at different points.
export function judgeCert({ validFrom, validTo }, now = Date.now()) {
  const day = 86400000;
  const msLeft = validTo - now;
  const days = Math.floor(msLeft / day);
  const lifetime = Math.max(1, validTo - validFrom);
  const share = msLeft / lifetime;
  const when = days >= 1 ? `in ${days} day${days === 1 ? '' : 's'}` : `in ${Math.max(0, Math.floor(msLeft / 3600000))} hours`;
  const detail = `expires ${when} (${new Date(validTo).toISOString().slice(0, 10)})`;
  if (msLeft <= 0) return { status: 'fail', detail: 'certificate has expired', days };
  const shortLived = lifetime <= 10 * day;
  if ((shortLived && share < 0.08) || (!shortLived && days < 7)) return { status: 'fail', detail: `${detail}; renewal looks stuck`, days };
  if (days < 21 && share < 0.25) return { status: 'warn', detail: `${detail}; check that auto-renewal is working`, days };
  return { status: 'pass', detail, days };
}

function safeUrl(u) {
  try { return new URL(u); } catch { return null; }
}

function certInfo(host, port, timeout = 8000) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      if (!cert || !cert.valid_to) return resolve(null);
      resolve({ validTo: new Date(cert.valid_to), validFrom: new Date(cert.valid_from), issuer: cert.issuer && cert.issuer.O });
    });
    socket.on('error', () => resolve(null));
    socket.on('timeout', () => { socket.destroy(); resolve(null); });
  });
}
