import { defineCheck } from '../model.js';

// Titles that framework starters ship with.
const FRAMEWORK_TITLES = [
  // Only unmistakable starter titles. Real products are named Astro, Remix or Expo, so bare brand names are not listed.
  'vite + react', 'vite + react + ts', 'vite + vue', 'vite + vue + ts', 'vite + svelte', 'vite + svelte + ts', 'vite + preact',
  'vite + lit', 'vite app', 'react app', 'create next app', 'astro basics', 'svelte app', 'vue app', 'myapp', 'my-app',
  'ionic app', 'welcome to remix', 'new remix app', 'gatsby default starter', 'nuxt starter', 'sveltekit app',
];
// Titles that say nothing about the product.
const GENERIC_TITLES = ['document', 'untitled', 'untitled document', 'home', 'homepage', 'my website', 'welcome', 'my app', 'new page', 'index', 'localhost', 'website', 'page', 'title'];

// Reads robots directives as tokens, so "max-image-preview:none" is not mistaken for "none".
// X-Robots-Tag rules can be scoped to one crawler ("bingbot: noindex"); only bare and googlebot rules count.
export function robotsBlocksGoogle(value = '') {
  const VALUE_DIRECTIVES = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after|indexifembedded)$/i;
  let bot = null;
  for (const raw of String(value).split(',')) {
    let token = raw.trim();
    const m = token.match(/^([a-z0-9_-]+)\s*:\s*(.*)$/i);
    if (m && !VALUE_DIRECTIVES.test(m[1])) {
      bot = m[1].toLowerCase();
      token = m[2].trim();
    }
    if ((bot === null || bot === 'googlebot') && /^(noindex|none)$/i.test(token)) return true;
  }
  return false;
}

const PREVIEW_HOSTS = [/\.vercel\.app$/i, /\.netlify\.app$/i, /\.pages\.dev$/i, /--[\w-]+\.web\.app$/i, /\.onrender\.com$/i, /\.fly\.dev$/i, /\.up\.railway\.app$/i, /\.hostingersite\.com$/i];
export function isPreviewHost(host = '') {
  return PREVIEW_HOSTS.some((re) => re.test(host)) || /^(preview|staging|stage|dev|test|qa|uat)[.-]/i.test(host);
}

const AI_BOTS = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-Web', 'anthropic-ai', 'PerplexityBot', 'Google-Extended', 'CCBot', 'Applebot-Extended'];

export default [
  defineCheck({
    id: 'title',
    category: 'discover',
    title: 'Real page title',
    severity: 'high',
    stake: 'reach',
    risk: 'The title is the headline of your search result and the label on the browser tab. It should say what you do.',
    fix: 'Write a 30 to 60 character title: what it is, for whom, and the brand.',
    run(ctx, r) {
      const t = ctx.doc.title();
      if (!t) return r.fail('no <title>');
      const lower = t.toLowerCase();
      if (FRAMEWORK_TITLES.includes(lower)) return r.fail(`still the starter template title: "${t}"`, { meta: { defaultTitle: t } });
      if (GENERIC_TITLES.includes(lower)) return r.fail(`generic title: "${t}"`, { meta: { genericTitle: t } });
      if (t.length < 10) return r.warn(`too short (${t.length} chars): "${t}"`);
      if (t.length > 65) return r.warn(`will be cut off in search (${t.length} chars)`);
      return r.pass(`"${t}"`);
    },
  }),

  defineCheck({
    id: 'meta-description',
    category: 'discover',
    title: 'Meta description',
    severity: 'medium',
    stake: 'reach',
    risk: 'This is the line under your search result. Missing or badly sized, Google writes its own, sometimes from your cookie banner.',
    fix: 'Add `<meta name="description">` with 120 to 160 characters that make someone want to click.',
    run(ctx, r) {
      const d = ctx.doc.meta('description');
      if (!d) return r.fail('missing');
      if (d.length < 50) return r.warn(`short (${d.length} chars)`);
      if (d.length > 170) return r.warn(`long (${d.length} chars), will be truncated`);
      return r.pass(`${d.length} chars`);
    },
  }),

  defineCheck({
    id: 'h1',
    category: 'discover',
    title: 'Main headline (H1)',
    severity: 'medium',
    stake: 'reach',
    risk: 'Without an H1, screen readers and search engines have no main headline to go on.',
    fix: 'Add one <h1> that states the main promise of the page.',
    run(ctx, r) {
      const n = ctx.doc.count('h1');
      if (n === 0) return r.fail('no <h1>');
      if (n > 1) return r.pass(`${n} <h1> tags (allowed; one clear headline usually reads better)`);
      return r.pass('one <h1>');
    },
  }),

  defineCheck({
    id: 'viewport',
    category: 'discover',
    title: 'Mobile viewport',
    severity: 'high',
    stake: 'revenue',
    risk: 'On phones the page renders zoomed out and unreadable. Most of your traffic is phones.',
    fix: 'Add `<meta name="viewport" content="width=device-width, initial-scale=1">`.',
    run(ctx, r) {
      const v = ctx.doc.meta('viewport');
      return v && /width=device-width/i.test(v) ? r.pass(v) : r.fail(v ? `unusual viewport: ${v}` : 'missing');
    },
  }),

  defineCheck({
    id: 'lang',
    category: 'discover',
    title: 'Page language declared',
    severity: 'medium',
    stake: 'reach',
    risk: 'Screen readers mispronounce everything and translation prompts misfire.',
    fix: 'Add `lang="en"` (or your language) to the <html> tag.',
    run(ctx, r) {
      const lang = ctx.doc.htmlAttrs().lang;
      return lang ? r.pass(`lang="${lang}"`) : r.fail('<html> has no lang attribute');
    },
  }),

  defineCheck({
    id: 'canonical',
    category: 'discover',
    title: 'Canonical URL',
    severity: 'low',
    stake: 'reach',
    risk: 'Duplicate URLs (with and without www, with tracking params) split your ranking.',
    fix: 'Add `<link rel="canonical" href="https://yourdomain.com/page">` with an absolute URL.',
    run(ctx, r) {
      const link = ctx.doc.links('canonical')[0];
      if (!link || !link.href) return r.warn('no canonical link');
      if (!/^https?:\/\//i.test(link.href)) return r.warn(`relative canonical: ${link.href}`);
      if (/localhost|127\.0\.0\.1/.test(link.href) && !ctx.isLocal) return r.fail(`canonical points at ${link.href}`);
      const bare = (h) => h.replace(/^www\./, '');
      const canonHost = (() => { try { return new URL(link.href).host; } catch { return ''; } })();
      // A canonical on another domain (often a staging URL) tells Google to rank that domain instead.
      if (!ctx.isLocal && canonHost && bare(canonHost) !== bare(ctx.finalUrl.host)) return r.warn(`points to another domain: ${link.href}`);
      return r.pass(link.href);
    },
  }),

  defineCheck({
    id: 'noindex',
    category: 'discover',
    title: 'Not blocked from search',
    severity: 'critical',
    stake: 'reach',
    risk: 'You told Google not to index the site. Nobody will find it.',
    fix: 'Remove the `noindex` robots meta tag or X-Robots-Tag header (staging settings often leak into production).',
    run(ctx, r) {
      let found = null;
      for (const name of ['robots', 'googlebot']) {
        const v = ctx.doc.meta(name) || '';
        if (robotsBlocksGoogle(v)) found = `<meta name="${name}" content="${v}">`;
      }
      const header = ctx.headers['x-robots-tag'] || '';
      if (!found && robotsBlocksGoogle(header)) found = `X-Robots-Tag: ${header}`;
      if (!found) return r.pass('indexable');
      // Preview and staging deployments add noindex on purpose (Vercel, Netlify, Cloudflare Pages and others).
      if (isPreviewHost(ctx.finalUrl.hostname)) return r.warn(`${found}. Expected on a preview deployment; check that production is indexable`);
      return r.fail(found);
    },
  }),

  defineCheck({
    id: 'robots-txt',
    category: 'discover',
    title: 'robots.txt',
    severity: 'medium',
    stake: 'reach',
    risk: 'Crawlers guess, and a leftover `Disallow: /` hides the whole site.',
    fix: 'Serve /robots.txt that allows crawling and points to your sitemap. `golive kit` generates one.',
    async run(ctx, r) {
      const robots = await ctx.robots();
      if (!robots) return r.warn('no /robots.txt');
      if (robots.blocksAll) return r.fail('`User-agent: *` is blocked with `Disallow: /`');
      return r.pass('present and allows crawling');
    },
  }),

  defineCheck({
    id: 'sitemap',
    category: 'discover',
    title: 'XML sitemap',
    severity: 'medium',
    stake: 'reach',
    risk: 'Search engines find and refresh your pages more slowly without one.',
    fix: 'Publish /sitemap.xml and list it in robots.txt (`Sitemap: https://yourdomain.com/sitemap.xml`). `golive kit` generates one from your links.',
    async run(ctx, r) {
      const robots = await ctx.robots();
      const listed = (robots?.sitemaps || []).map((u) => { try { return new URL(u, ctx.origin).toString(); } catch { return null; } }).filter(Boolean);
      // Defaults of common generators: most frameworks, Yoast and Astro (sitemap-index.xml), WordPress core (wp-sitemap.xml).
      const common = ['/sitemap.xml', '/sitemap_index.xml', '/sitemap-index.xml', '/wp-sitemap.xml'].map((p) => ctx.origin + p);
      const candidates = [...new Set([...listed, ...common])];
      for (const u of candidates) {
        const res = await ctx.fetch.get(u);
        if (res.status !== 200) continue;
        if (/<(urlset|sitemapindex)\b/i.test(res.body)) return r.pass(new URL(u).pathname);
        // Gzipped sitemaps (.xml.gz) are valid; we only confirm they are served.
        if (/\.gz$/i.test(new URL(u).pathname) && /gzip|octet-stream|x-gzip/i.test(res.headers['content-type'] || '')) return r.pass(`${new URL(u).pathname} (gzipped)`);
      }
      // A sitemap submitted only in Search Console is invisible from outside, so this warns rather than fails.
      return r.warn('none in robots.txt or at the usual addresses');
    },
  }),

  defineCheck({
    id: 'ai-crawlers',
    category: 'discover',
    title: 'AI assistants can read the site',
    severity: 'medium',
    stake: 'reach',
    risk: 'ChatGPT, Claude and Perplexity cannot cite you, so you are missing from AI answers.',
    fix: 'Allow GPTBot, ClaudeBot, PerplexityBot and Google-Extended in robots.txt unless you have a reason to block them. Run citable for a full AI visibility audit.',
    async run(ctx, r) {
      const robots = await ctx.robots();
      if (!robots) return r.pass('no robots.txt, nothing blocked');
      const blocked = AI_BOTS.filter((b) => robots.blocks(b));
      if (blocked.length) return r.warn(`blocked: ${blocked.join(', ')}`, { meta: { blocked } });
      return r.pass('no AI crawler is blocked');
    },
  }),

  defineCheck({
    id: 'llms-txt',
    category: 'discover',
    title: 'llms.txt',
    severity: 'low',
    stake: 'reach',
    risk: 'A proposed standard that tells AI agents which pages matter. Low effort, low risk to skip.',
    fix: 'Publish /llms.txt with a one-line summary and links to your key pages. `golive kit` drafts it.',
    async run(ctx, r) {
      const res = await ctx.fetch.get(ctx.origin + '/llms.txt');
      const ok = res.status === 200 && !/<html/i.test(res.body.slice(0, 500)) && res.body.trim().length > 20;
      return ok ? r.pass('present') : r.warn('missing');
    },
  }),

  defineCheck({
    id: 'structured-data',
    category: 'discover',
    title: 'Structured data (JSON-LD)',
    severity: 'medium',
    stake: 'reach',
    risk: 'No rich results in Google, and AI answers know less about who you are.',
    fix: 'Add an Organization (or Product / SoftwareApplication) JSON-LD block with name, url, logo and sameAs links.',
    run(ctx, r) {
      const blocks = ctx.doc.jsonLd();
      if (!blocks.length) return r.warn('no JSON-LD');
      const types = [];
      for (const b of blocks) {
        try {
          const data = JSON.parse(b);
          const items = Array.isArray(data) ? data : data['@graph'] || [data];
          for (const i of items) if (i && i['@type']) types.push([].concat(i['@type']).join('/'));
        } catch {
          return r.fail('a JSON-LD block does not parse');
        }
      }
      return r.pass(types.length ? types.join(', ') : 'present');
    },
  }),

  defineCheck({
    id: 'js-only',
    category: 'discover',
    title: 'Content visible without JavaScript',
    severity: 'high',
    stake: 'reach',
    risk: 'AI crawlers and link previews see an empty page because everything renders client-side.',
    fix: 'Pre-render or server-render key pages (Next.js/Nuxt/Astro SSG, or a prerender step for Vite apps).',
    run(ctx, r) {
      const words = ctx.doc.text().split(/\s+/).filter(Boolean).length;
      const html = ctx.doc.clean;
      // An empty mount node (React, Vue, Angular, Svelte, Next/Nuxt shells) or a "please enable JavaScript" notice.
      const emptyShell =
        /<(div|main|section)\b[^>]*\bid=["'](root|app|__next|__nuxt|svelte|main|application)["'][^>]*>\s*<\/\1>/i.test(html) ||
        /<app-root\b[^>]*>\s*<\/app-root>/i.test(html) ||
        /<noscript\b[^>]*>[^<]*(enable|turn on|requires?)\s+javascript/i.test(html);
      if (words < 40 && emptyShell) return r.fail(`only ${words} words in the raw HTML; the page is an empty app shell`, { meta: { words } });
      if (words < 40) return r.warn(`only ${words} words in the raw HTML`, { meta: { words } });
      return r.pass(`${words} words in the raw HTML`, { meta: { words } });
    },
  }),
];
