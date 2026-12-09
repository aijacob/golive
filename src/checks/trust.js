import { defineCheck } from '../model.js';

const PRIVACY = /privacy|datenschutz|confidentialit|privacidad|politique-de-confidentialite|الخصوصية|\bpolicies\b|\/policies\b|\blegal\b/i;
const TERMS = /terms|conditions|\btos\b|legal|agb|\bpolicies\b|الشروط/i;
const CONTACT = /contact|support|help|get in touch|community|forum|تواصل|اتصل/i;
// Community and social profiles are a real way to reach a product, especially open-source ones.
const COMMUNITY = /^https?:\/\/([a-z0-9-]+\.)*(github\.com|gitlab\.com|discord\.(gg|com)|x\.com|twitter\.com|linkedin\.com|instagram\.com|facebook\.com|t\.me|wa\.me|api\.whatsapp\.com|bsky\.app|mastodon\.social|fosstodon\.org|youtube\.com|reddit\.com|slack\.com|join\.slack\.com)\//i;
// Analytics that set no cookies and collect no personal data.
const COOKIE_FREE = ['plausible', 'fathom', 'umami', 'cfwa', 'vercel'];
const PRIVACY_PATHS = ['/privacy', '/privacy-policy', '/privacy-policy/', '/legal/privacy', '/legal/privacy-policy', '/policies/privacy-policy', '/legal'];
const TERMS_PATHS = ['/terms', '/terms-of-service', '/terms-and-conditions', '/legal/terms', '/policies/terms-of-service', '/tos'];
const CONTACT_PATHS = ['/contact', '/contact-us', '/support'];

export function findLink(ctx, re) {
  return ctx.doc.anchors().find((a) => re.test(a.href || '') || re.test(a.text || ''));
}

export default [
  defineCheck({
    id: 'privacy-page',
    category: 'trust',
    title: 'Privacy policy linked',
    severity: 'high',
    stake: 'trust',
    risk: 'Collecting emails or running pixels without a privacy policy can breach GDPR and similar laws such as the UAE PDPL. App stores and ad platforms also ask for one.',
    fix: 'Publish a privacy policy that names the tools you actually use and link it in the footer. `golive kit` drafts one from what it detected.',
    async run(ctx, r) {
      const link = findLink(ctx, PRIVACY);
      if (link) return r.pass(link.href || link.text);
      // Footers are often rendered with JavaScript, so look for the page itself before calling it missing.
      const page = ctx.findPage ? await ctx.findPage(PRIVACY_PATHS) : null;
      if (page) return r.pass(`${page} exists (not linked in the page HTML; make sure the footer links it)`);
      const t = await ctx.trackers();
      const forms = ctx.doc.dataForms().length;
      const tracking = t.tools.filter((x) => !COOKIE_FREE.includes(x.key));
      const why = [tracking.length ? `runs ${tracking.map((x) => x.name).join(', ')}` : '', forms ? `has ${forms === 1 ? 'a form' : `${forms} forms`} that collect${forms === 1 ? 's' : ''} personal details` : ''].filter(Boolean).join(' and ');
      if (!why) return r.warn(t.tools.length ? `no privacy policy link (${t.tools.map((x) => x.name).join(', ')} is cookie-free, but a short policy is still expected)` : 'no privacy policy link');
      if (ctx.soft404 && (await ctx.soft404())) return r.warn(`${why}, and no privacy policy link in the page HTML; the site answers every address, so golive cannot tell if one exists`);
      return r.fail(`${why}, but no privacy policy is linked or at the usual addresses`);
    },
  }),

  defineCheck({
    id: 'consent',
    category: 'trust',
    title: 'Cookie consent for trackers',
    severity: 'high',
    stake: 'trust',
    risk: 'No consent banner was found, so these tools likely set cookies without asking. EU and UK law require consent first.',
    fix: 'Add a consent banner (CookieYes, Cookiebot, Klaro) and Google Consent Mode v2, or switch to a cookie-free analytics tool.',
    async run(ctx, r) {
      const t = await ctx.trackers();
      const cookieTools = t.tools.filter((x) => !COOKIE_FREE.includes(x.key));
      if (!cookieTools.length) return r.skip(t.tools.length ? 'only cookie-free analytics' : 'no trackers');
      if (t.hasConsent) return r.pass(t.cmp.length ? t.cmp.join(', ') : 'consent banner text found');
      // Consent banners are often loaded as a Tag Manager tag, which cannot be seen from outside.
      if (t.tools.some((x) => x.key === 'gtm')) return r.warn('no consent banner in the page code; if it loads through Google Tag Manager, check it fires before other tags');
      return r.fail(`${cookieTools.map((x) => x.name).join(', ')} with no consent banner`);
    },
  }),

  defineCheck({
    id: 'terms-page',
    category: 'trust',
    title: 'Terms linked',
    severity: 'low',
    stake: 'trust',
    risk: 'Payment providers and app stores often ask for terms of service before approving you.',
    fix: 'Publish terms of service and link them next to the privacy policy.',
    async run(ctx, r) {
      const link = findLink(ctx, TERMS);
      if (link) return r.pass(link.href || link.text);
      const page = ctx.findPage ? await ctx.findPage(TERMS_PATHS) : null;
      return page ? r.pass(`${page} exists (not linked in the page HTML)`) : r.warn('no terms link');
    },
  }),

  defineCheck({
    id: 'contact',
    category: 'trust',
    title: 'A way to reach you',
    severity: 'medium',
    stake: 'revenue',
    risk: 'Interested buyers with one question have nowhere to ask it.',
    fix: 'Add a visible email, contact page, WhatsApp or chat link.',
    async run(ctx, r) {
      const form = ctx.doc.tags('input').some((i) => /email/i.test(`${i.type} ${i.name} ${i.id}`)) && ctx.doc.count('form') > 0;
      if (form || ctx.doc.count('textarea') > 0) return r.pass('contact form on the page');
      const anchors = ctx.doc.anchors();
      const a = anchors.find((x) => /^(mailto:|tel:|https?:\/\/(wa\.me|api\.whatsapp\.com|t\.me|m\.me|calendly\.com|cal\.com))/i.test(x.href || '') || CONTACT.test(x.href || '') || CONTACT.test(x.text || ''));
      if (a) return r.pass(a.href || a.text);
      const community = anchors.find((x) => COMMUNITY.test(x.href || ''));
      if (community) return r.pass(`via ${new URL(community.href).hostname.replace(/^www\./, '')}`);
      const page = ctx.findPage ? await ctx.findPage(CONTACT_PATHS) : null;
      if (page) return r.pass(`${page} exists (not linked in the page HTML)`);
      return r.fail('no email, phone, chat, contact page or community link');
    },
  }),
];
