import { defineCheck } from '../model.js';

const PLACEHOLDER = /X{4,}|YOUR|PLACEHOLDER|REPLACE|INSERT|0{6,}|1234567/i;

export default [
  defineCheck({
    id: 'analytics',
    category: 'tracking',
    title: 'Analytics installed',
    severity: 'high',
    stake: 'revenue',
    risk: 'You launch blind: no idea where visitors came from or where they dropped off.',
    fix: 'Add one analytics tool before launch. GA4 if you run Google Ads; Plausible, Fathom or Umami if you want privacy-friendly and cookie-free.',
    async run(ctx, r) {
      const t = await ctx.trackers();
      if (t.analytics.length) return r.pass(t.analytics.map((a) => a.name).join(', '));
      if (t.ads.length) return r.warn(`only ad pixels (${t.ads.map((a) => a.name).join(', ')}), no analytics`);
      // In-house or server-side analytics is invisible from outside, so this is a warning, not a failure.
      return r.warn('no known analytics tool detected. Ignore this if you track in-house or server-side');
    },
  }),

  defineCheck({
    id: 'tracking-ids',
    category: 'tracking',
    title: 'Real tracking IDs (no placeholders)',
    severity: 'high',
    stake: 'ads',
    risk: 'The tag is installed but still has a placeholder ID, so nothing is recorded.',
    fix: 'Replace the placeholder with your real Measurement ID / Pixel ID from GA4 Admin or Meta Events Manager.',
    async run(ctx, r) {
      const t = await ctx.trackers();
      if (!t.tools.length) return r.skip('no trackers found');
      const code = await ctx.allCode();
      const bad = new Set();
      // Only IDs actually used to load or configure a tag. Library bundles often contain
      // example IDs like G-XXXXXXXXXX in error messages, which are not your configuration.
      const used = [
        /googletagmanager\.com\/(?:gtag\/js|gtm\.js|ns\.html)\?id=([^&"'\s]+)/g,
        /gtag\(\s*['"]config['"]\s*,\s*['"]([^'"]+)['"]/g,
        /\(window,\s*document,\s*['"]script['"],\s*['"]dataLayer['"],\s*['"]([^'"]+)['"]\)/g,
      ];
      for (const re of used) {
        let m;
        while ((m = re.exec(code))) if (PLACEHOLDER.test(m[1])) bad.add(m[1]);
      }
      for (const id of t.ids.meta) if (!/^\d{10,20}$/.test(id)) bad.add(`Meta Pixel "${id}"`);
      if (/gtag\(\s*['"]config['"]\s*,\s*['"]['"]/.test(code)) bad.add('empty gtag config ID');
      return bad.size ? r.fail(`placeholder IDs: ${[...bad].join(', ')}`) : r.pass('IDs look real');
    },
  }),

  defineCheck({
    id: 'retired-ua',
    category: 'tracking',
    title: 'No retired Universal Analytics',
    severity: 'medium',
    stake: 'revenue',
    risk: 'Universal Analytics stopped processing data in 2023. That tag records nothing.',
    fix: 'Remove the UA-xxxx snippet and use a GA4 Measurement ID (G-xxxx).',
    async run(ctx, r) {
      const t = await ctx.trackers();
      if (!t.ids.ua.length && !t.tools.some((x) => x.key === 'ua')) return r.pass('none');
      return r.warn(`still loading ${t.ids.ua.join(', ') || 'analytics.js'}`);
    },
  }),

  defineCheck({
    id: 'duplicate-tags',
    category: 'tracking',
    title: 'No double-counting tags',
    severity: 'high',
    stake: 'ads',
    risk: 'Every visit and conversion is counted twice, so ad platforms optimise on fake numbers.',
    fix: 'Load each tag once. If GTM fires GA4, remove the hard-coded gtag snippet (or the reverse).',
    async run(ctx, r) {
      const t = await ctx.trackers();
      if (!t.tools.length) return r.skip('no trackers found');
      // Only tags that actually run: <script src> plus inline snippets in the page. Preload hints and
      // loader URLs inside bundles are not second copies.
      const scripts = ctx.doc.scripts();
      const srcs = scripts.map((s) => s.attrs.src || '').join('\n');
      const inline = scripts.filter((s) => !s.attrs.src).map((s) => s.inline).join('\n');
      const loaders = srcs + '\n' + inline;
      const issues = [];
      const dupes = (re, text) => {
        const seen = {};
        let m;
        while ((m = re.exec(text))) seen[m[1]] = (seen[m[1]] || 0) + 1;
        return Object.entries(seen).filter(([, n]) => n > 1);
      };
      for (const [id, n] of dupes(/googletagmanager\.com\/gtag\/js\?id=([A-Za-z0-9-]+)/g, loaders)) issues.push(`gtag.js for ${id} loaded ${n}x`);
      for (const [id, n] of dupes(/googletagmanager\.com\/gtm\.js\?id=([A-Za-z0-9-]+)/g, loaders)) issues.push(`GTM ${id} loaded ${n}x`);
      for (const [id, n] of dupes(/gtag\(\s*['"]config['"]\s*,\s*['"]([A-Za-z0-9-]+)['"]/g, inline)) issues.push(`gtag config for ${id} runs ${n}x`);
      for (const [id, n] of dupes(/fbq\(\s*['"]init['"]\s*,\s*['"]([^'"]+)['"]/g, inline)) issues.push(`Meta Pixel ${id} initialised ${n}x`);
      const fbLoaders = (loaders.match(/connect\.facebook\.net\/[^"'\s]*fbevents\.js/g) || []).length;
      if (fbLoaders > 1) issues.push(`fbevents.js loaded ${fbLoaders}x`);
      return issues.length ? r.fail(issues.join('; ')) : r.pass('each tag loads once');
    },
  }),

  defineCheck({
    id: 'conversion-events',
    category: 'tracking',
    title: 'Conversions are tracked',
    severity: 'medium',
    stake: 'ads',
    risk: 'The pixel only sees page views, so Meta and Google cannot optimise for leads or sales.',
    fix: 'Fire a conversion event on success: `fbq(\'track\', \'Lead\')`, `gtag(\'event\', \'generate_lead\')` or the matching ecommerce event.',
    async run(ctx, r) {
      const t = await ctx.trackers();
      if (!t.ads.length) return r.skip('no ad pixels found');
      const code = await ctx.allCode();
      const events = new Set();
      let m;
      const fbq = /fbq\(\s*['"](?:track|trackCustom)['"]\s*,\s*['"]([^'"]+)['"]/g;
      while ((m = fbq.exec(code))) if (m[1] !== 'PageView') events.add(`Meta:${m[1]}`);
      const gtag = /gtag\(\s*['"]event['"]\s*,\s*['"]([^'"]+)['"]/g;
      while ((m = gtag.exec(code))) if (m[1] !== 'page_view') events.add(`GA4:${m[1]}`);
      const dl = /dataLayer\.push\(\s*\{[^}]*?event\s*:\s*['"]([^'"]+)['"]/g;
      while ((m = dl.exec(code))) if (!/^gtm\./.test(m[1])) events.add(`dataLayer:${m[1]}`);
      if (/ttq\.track\(/.test(code)) events.add('TikTok:track');
      const others = [
        [/pintrk\(\s*['"]track['"]\s*,\s*['"]([^'"]+)['"]/g, 'Pinterest', 'pagevisit'],
        [/snaptr\(\s*['"]track['"]\s*,\s*['"]([^'"]+)['"]/g, 'Snap', 'PAGE_VIEW'],
        [/twq\(\s*['"](?:event|track)['"]\s*,\s*['"]([^'"]+)['"]/g, 'X', 'PageView'],
        [/lintrk\(\s*['"]track['"]\s*,\s*\{[^}]*conversion_id/g, 'LinkedIn', null],
      ];
      for (const [re, name, pageView] of others) {
        while ((m = re.exec(code))) if (!pageView || m[1].toLowerCase() !== pageView.toLowerCase()) events.add(`${name}:${m[1] || 'conversion'}`);
      }
      if (events.size) return r.pass([...events].slice(0, 5).join(', '));
      if (t.tools.some((x) => x.key === 'gtm')) return r.warn('no events in the page code; they may live inside GTM, so verify in Tag Assistant');
      return r.fail('ad pixels only see page views');
    },
  }),

  defineCheck({
    id: 'utm-survival',
    category: 'tracking',
    title: 'UTM parameters survive redirects',
    severity: 'high',
    stake: 'ads',
    risk: 'A redirect strips ?utm_source=, so paid traffic shows up as "direct" and you cannot tell which ads work.',
    fix: 'Make every redirect keep the query string. Hosting redirects usually do; check custom server rules, middleware, and www or trailing-slash redirects (nginx: `return 301 https://$host$request_uri;`).',
    async run(ctx, r) {
      const u = new URL(ctx.target);
      u.searchParams.set('utm_source', 'golive');
      u.searchParams.set('utm_medium', 'check');
      u.searchParams.set('utm_campaign', 'launch');
      const res = await ctx.fetch.get(u.toString());
      if (!res.redirects.length) return r.pass('no redirects on the landing URL');
      const final = new URL(res.finalUrl);
      const kept = final.searchParams.get('utm_source') === 'golive' && final.searchParams.get('utm_campaign') === 'launch';
      const chain = res.redirects.map((x) => x.status).join(' → ');
      return kept ? r.pass(`kept through ${res.redirects.length} redirect(s)`) : r.fail(`lost after redirect chain ${chain} to ${final.pathname}`);
    },
  }),
];
