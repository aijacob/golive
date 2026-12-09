import { defineCheck } from '../model.js';

export default [
  defineCheck({
    id: 'og-tags',
    category: 'social',
    title: 'Open Graph title and description',
    severity: 'medium',
    stake: 'reach',
    risk: 'Shared links on LinkedIn, WhatsApp and Slack show a bare URL.',
    fix: 'Add `og:title`, `og:description`, `og:url` and `og:type` meta tags.',
    run(ctx, r) {
      const missing = ['og:title', 'og:description'].filter((k) => !ctx.doc.meta(k));
      if (missing.length === 2) return r.fail('no Open Graph tags');
      if (missing.length) return r.warn(`missing ${missing.join(', ')}`);
      return r.pass(`"${ctx.doc.meta('og:title')}"`);
    },
  }),

  defineCheck({
    id: 'og-image',
    category: 'social',
    title: 'Share image works',
    severity: 'high',
    stake: 'reach',
    risk: 'Every share of your launch link shows a blank box instead of a picture, and gets scrolled past.',
    fix: 'Add a 1200x630 `og:image` with an absolute https URL. `golive kit` generates one from your title.',
    async run(ctx, r) {
      const img = ctx.doc.meta('og:image') || ctx.doc.meta('twitter:image');
      if (!img) return r.fail('no og:image');
      const abs = ctx.doc.resolve(img);
      if (!abs) return r.fail(`invalid URL: ${img}`);
      if (/localhost|127\.0\.0\.1/.test(img) && !ctx.isLocal) return r.fail(`points at ${img}`);
      const { res, where } = await ctx.fetchAsset(abs);
      if (where === 'unverifiable') return r.warn(`points to ${new URL(abs).host}, which cannot be checked before deploy; re-run on the live URL`);
      if (res.status !== 200) return r.fail(`${new URL(abs).pathname} returns ${res.status || res.error}`);
      const type = res.headers['content-type'] || '';
      if (!/^image\//i.test(type)) return r.fail(`served as ${type || 'unknown type'}, not an image`);
      if (!/^https?:\/\//i.test(img)) return r.warn(`relative URL (${img}); most scrapers need absolute`);
      return r.pass(new URL(abs).pathname);
    },
  }),

  defineCheck({
    id: 'twitter-card',
    category: 'social',
    title: 'X (Twitter) card',
    severity: 'low',
    stake: 'reach',
    risk: 'Links on X render as a small summary instead of a large image card.',
    fix: 'Add `<meta name="twitter:card" content="summary_large_image">`.',
    run(ctx, r) {
      const v = ctx.doc.meta('twitter:card');
      return v ? r.pass(v) : r.warn('missing');
    },
  }),

  defineCheck({
    id: 'favicon',
    category: 'social',
    title: 'Favicon',
    severity: 'medium',
    stake: 'trust',
    risk: 'A blank tab icon looks unfinished, and bookmarks and Google results show a generic globe.',
    fix: 'Add `<link rel="icon" href="/favicon.svg">` plus a /favicon.ico fallback.',
    async run(ctx, r) {
      const declared = [...ctx.doc.links('icon'), ...ctx.doc.links('shortcut')].map((l) => l.href).filter(Boolean);
      const hrefs = [...new Set(declared.length ? declared : ['/favicon.ico'])].map((h) => ctx.doc.resolve(h)).filter(Boolean).slice(0, 4);
      if (!hrefs.length) return r.fail('invalid icon URL');
      if (hrefs.some((h) => h.startsWith('data:'))) return r.pass('inline data URI');
      const working = [];
      const broken = [];
      let unverifiable = false;
      for (const href of hrefs) {
        const { res, where } = await ctx.fetchAsset(href);
        if (where === 'unverifiable') { unverifiable = true; continue; }
        const isHtml = /text\/html/i.test(res.headers['content-type'] || '');
        if (res.status === 200 && !isHtml) working.push(new URL(href).pathname);
        else broken.push(`${new URL(href).pathname} (${isHtml && res.status === 200 ? 'HTML page' : res.status || res.error})`);
      }
      // Browsers use any icon that works, so one good icon passes; broken extras are worth a warning.
      if (working.length && !broken.length) return r.pass(working.join(', '));
      if (working.length) return r.warn(`${working[0]} works, but ${broken.join(', ')} does not`);
      if (unverifiable) return r.warn('icons point to another host, which cannot be checked before deploy');
      if (declared.length) return r.fail(`declared icon${broken.length > 1 ? 's' : ''} broken: ${broken.join(', ')}`);
      return r.fail(/HTML page/.test(broken[0] || '') ? 'no icon declared and /favicon.ico returns an HTML page' : 'no icon declared and /favicon.ico is missing');
    },
  }),

  defineCheck({
    id: 'touch-icon',
    category: 'social',
    title: 'Apple touch icon',
    severity: 'low',
    stake: 'trust',
    risk: 'Saving to an iPhone home screen gives a blurry screenshot instead of your logo.',
    fix: 'Add a 180x180 PNG: `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`.',
    async run(ctx, r) {
      if (ctx.doc.links('apple-touch-icon').length) return r.pass('declared');
      const res = await ctx.fetch.get(ctx.origin + '/apple-touch-icon.png');
      return res.status === 200 && /^image\//i.test(res.headers['content-type'] || '') ? r.pass('/apple-touch-icon.png') : r.warn('missing');
    },
  }),

  defineCheck({
    id: 'app-meta',
    category: 'social',
    title: 'Theme color and web manifest',
    severity: 'low',
    stake: 'trust',
    risk: 'Mobile browser chrome stays default grey and "Add to home screen" looks generic.',
    fix: 'Add `<meta name="theme-color">` and a `site.webmanifest`. `golive kit` writes the manifest.',
    run(ctx, r) {
      const theme = ctx.doc.meta('theme-color');
      const manifest = ctx.doc.links('manifest').length > 0;
      if (theme && manifest) return r.pass('both present');
      if (theme || manifest) return r.warn(theme ? 'no web manifest' : 'no theme-color');
      return r.warn('neither present');
    },
  }),
];
