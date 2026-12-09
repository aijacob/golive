import { defineCheck } from '../model.js';
import { detectBotWall } from '../detect.js';

export default [
  defineCheck({
    id: 'status',
    category: 'reliability',
    title: 'Page loads (200 OK)',
    severity: 'critical',
    stake: 'revenue',
    risk: 'The homepage itself errors. Nothing else matters until this is fixed.',
    fix: 'Check your host logs and deploy status; make sure the root URL returns 200.',
    run(ctx, r) {
      // A store or site still behind its pre-launch password page is the classic launch-day miss.
      if (ctx.finalUrl.pathname.replace(/\/$/, '') === '/password' || /\btemplate-password\b/.test(ctx.page.body)) {
        return r.fail('the site is still behind its password page (Shopify: Online Store > Preferences > remove the password)');
      }
      return ctx.page.status === 200 ? r.pass('200 OK') : r.fail(`returns ${ctx.page.status}`);
    },
  }),

  defineCheck({
    id: 'response-time',
    category: 'reliability',
    title: 'Fast first response',
    severity: 'medium',
    stake: 'revenue',
    risk: 'Every extra second before the page appears loses a share of visitors, more on mobile data.',
    fix: 'Put a CDN in front, cache HTML at the edge, and check slow server work on the homepage. Timing is measured from where you run golive.',
    run(ctx, r) {
      if (ctx.isFolder) return r.skip('local build folder; check the live URL');
      // Time to first byte of the final page (after redirects), not the full download, so a large page on a slow link is not blamed on the server.
      const ms = ctx.page.ttfb ?? ctx.page.ms;
      const detail = `first byte after ${ms} ms`;
      if (ms <= 800) return r.pass(detail, { meta: { ms } });
      if (ms <= 1800) return r.warn(detail, { meta: { ms } });
      return r.fail(detail, { meta: { ms } });
    },
  }),

  defineCheck({
    id: 'compression',
    category: 'reliability',
    title: 'HTML is compressed',
    severity: 'low',
    stake: 'revenue',
    risk: 'Pages download several times larger than they need to.',
    fix: 'Turn on gzip or Brotli at your server or CDN.',
    run(ctx, r) {
      if (ctx.isLocal) return r.skip('local scan');
      const enc = ctx.headers['content-encoding'];
      if (enc) return r.pass(enc);
      return ctx.page.body.length < 2000 ? r.pass('page is tiny') : r.warn('no content-encoding header');
    },
  }),

  defineCheck({
    id: 'page-weight',
    category: 'reliability',
    title: 'Lean HTML',
    severity: 'low',
    stake: 'revenue',
    risk: 'Huge HTML (often inlined images or data) delays first paint.',
    fix: 'Move inlined base64 images and large JSON out of the HTML.',
    run(ctx, r) {
      const kb = Math.round(Buffer.byteLength(ctx.page.body) / 1024);
      if (kb > 1024) return r.fail(`${kb} KB of HTML`);
      if (kb > 300) return r.warn(`${kb} KB of HTML`);
      return r.pass(`${kb} KB`);
    },
  }),

  defineCheck({
    id: 'broken-links',
    category: 'reliability',
    title: 'No broken links',
    severity: 'high',
    stake: 'revenue',
    risk: 'Launch visitors click straight into a 404, often on the pricing or signup link.',
    fix: 'Fix or remove each broken link listed.',
    async run(ctx, r) {
      const links = ctx.internalLinks().slice(0, ctx.options.maxLinks);
      if (!links.length) return r.skip('no internal links');
      const broken = [];
      let unverified = 0;
      await mapLimit(links, 6, async (u) => {
        // HEAD first to avoid downloading PDFs and images; some servers mishandle HEAD, so confirm failures with GET.
        let res = await ctx.fetch.request(u, { method: 'HEAD' });
        if (res.status === 0 || res.status >= 400) res = await ctx.fetch.get(u);
        // Rate limits and bot walls are not broken links; we just could not verify them.
        // Rate limits, bot walls and connection-level errors (timeouts, resets) are not broken links; we just could not verify them.
        if (res.status === 0 || [401, 403, 429, 503].includes(res.status) || detectBotWall(res)) unverified += 1;
        else if (res.status >= 400) broken.push(`${new URL(u).pathname} (${res.status})`);
      });
      const note = unverified ? `, ${unverified} could not be verified (login, rate limit or timeout)` : '';
      if (broken.length) return r.fail(`${broken.length} of ${links.length} broken: ${broken.slice(0, 4).join(', ')}${note}`, { meta: { broken } });
      return r.pass(`${links.length - unverified} internal link(s) OK${note}`);
    },
  }),

  defineCheck({
    id: 'not-found',
    category: 'reliability',
    title: 'Real 404 page',
    severity: 'medium',
    stake: 'reach',
    risk: 'Missing pages answer 200 OK ("soft 404"), so search engines index junk URLs.',
    fix: 'Return a 404 status for unknown paths, with a helpful page linking home. `golive kit` includes a 404 page.',
    async run(ctx, r) {
      const res = await ctx.missingProbe();
      if (res.status === 404 || res.status === 410) return r.pass(`${res.status} for unknown paths`);
      if (res.status === 200) {
        const landed = res.finalUrl ? new URL(res.finalUrl).pathname : '';
        if (LOGIN_PATH.test(landed)) return r.warn(`unknown paths redirect to a sign-in page (${landed}); fine for app routes, but public pages should 404`);
        if (landed === '/') return r.fail('unknown paths redirect to the home page, which Google treats as a soft 404');
        return r.fail('unknown paths return 200 (soft 404)');
      }
      return r.warn(`unknown paths return ${res.status || res.error}`);
    },
  }),

  defineCheck({
    id: 'image-alt',
    category: 'reliability',
    title: 'Images have alt text',
    severity: 'low',
    stake: 'reach',
    risk: 'Screen reader users hear only "image", and image search has less to go on.',
    fix: 'Give every meaningful image an alt description; use alt="" for decorative ones.',
    run(ctx, r) {
      const imgs = ctx.doc.tags('img');
      if (!imgs.length) return r.skip('no images');
      const missing = imgs.filter((i) => !('alt' in i)).length;
      if (!missing) return r.pass(`${imgs.length} image(s) OK`);
      return missing / imgs.length > 0.3 ? r.fail(`${missing} of ${imgs.length} images lack alt`) : r.warn(`${missing} of ${imgs.length} images lack alt`);
    },
  }),
];

// Paths that are a sign-in screen rather than the page that was asked for.
export const LOGIN_PATH = /^\/(?:[a-z-]+\/)?(?:log-?in|sign-?in|signin|auth|sso|account\/login|users\/sign_in)(?:[/?]|$)/i;

export async function mapLimit(items, limit, fn) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  });
  await Promise.all(workers);
}
