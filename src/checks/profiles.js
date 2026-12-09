import { defineCheck } from '../model.js';
import { findLink } from './trust.js';

// Checks that only run under a specific --profile.
export const profileChecks = [
  // saas
  defineCheck({
    id: 'pricing-page',
    category: 'copy',
    title: 'Pricing is one click away',
    severity: 'medium',
    stake: 'revenue',
    profiles: ['saas'],
    risk: 'Buyers who cannot find pricing assume it is expensive and leave.',
    fix: 'Link a /pricing page from the main navigation, even if it says "talk to us".',
    run(ctx, r) {
      const link = findLink(ctx, /pricing|plans|price/i);
      return link ? r.pass(link.href || link.text) : r.fail('no pricing link on the homepage');
    },
  }),

  // ecommerce
  defineCheck({
    id: 'product-schema',
    category: 'discover',
    title: 'Product structured data',
    severity: 'medium',
    stake: 'revenue',
    profiles: ['ecommerce'],
    risk: 'No price, stock or rating stars in Google results, so competitors with them win the click.',
    fix: 'Add Product JSON-LD with name, image, offers.price, offers.priceCurrency and availability.',
    run(ctx, r) {
      const has = ctx.doc.jsonLd().some((b) => /"@type"\s*:\s*"(Product|ItemList|Offer)"/.test(b));
      return has ? r.pass('Product data found') : r.warn('no Product JSON-LD on this page');
    },
  }),

  // gcc
  defineCheck({
    id: 'arabic-version',
    category: 'discover',
    title: 'Arabic version available',
    severity: 'medium',
    stake: 'reach',
    profiles: ['gcc'],
    risk: 'Many GCC customers search and browse in Arabic. Without an Arabic version you miss them.',
    fix: 'Publish Arabic pages and link them with `<link rel="alternate" hreflang="ar">` and a language switcher.',
    run(ctx, r) {
      const lang = (ctx.doc.htmlAttrs().lang || '').toLowerCase();
      if (lang.startsWith('ar')) return r.pass('page is in Arabic');
      const hreflang = ctx.doc.links('alternate').some((l) => /^ar/i.test(l.hreflang || ''));
      if (hreflang) return r.pass('hreflang="ar" declared');
      const switcher = ctx.doc.anchors().some((a) => /\/ar(\/|$)|lang=ar|العربية|عربي/i.test(`${a.href} ${a.text}`));
      return switcher ? r.warn('Arabic link found, but no hreflang tag') : r.fail('no Arabic version linked');
    },
  }),

  defineCheck({
    id: 'rtl-dir',
    category: 'discover',
    title: 'Arabic pages set dir="rtl"',
    severity: 'high',
    stake: 'reach',
    profiles: ['gcc'],
    risk: 'Arabic text renders left-to-right: punctuation jumps, numbers flip, layout looks broken.',
    fix: 'Set `<html lang="ar" dir="rtl">` and use CSS logical properties (margin-inline-start, not margin-left).',
    run(ctx, r) {
      const { lang = '', dir = '' } = ctx.doc.htmlAttrs();
      if (!lang.toLowerCase().startsWith('ar')) return r.skip('page is not Arabic');
      return dir.toLowerCase() === 'rtl' ? r.pass('dir="rtl"') : r.fail(`lang="${lang}" but dir="${dir || 'unset'}"`);
    },
  }),

  defineCheck({
    id: 'pdpl',
    category: 'trust',
    title: 'Privacy policy covers UAE PDPL',
    severity: 'medium',
    stake: 'trust',
    profiles: ['gcc'],
    risk: 'Your policy was written for GDPR only and does not mention the UAE Personal Data Protection Law.',
    fix: 'Add a UAE section referencing Federal Decree-Law No. 45 of 2021 (PDPL): lawful basis, data subject rights and cross-border transfers. Have a lawyer review it.',
    async run(ctx, r) {
      const link = findLink(ctx, /privacy|الخصوصية/i);
      if (!link || !link.href) return r.skip('no privacy policy linked');
      const url = ctx.doc.resolve(link.href);
      const res = await ctx.fetch.get(url);
      if (res.status !== 200) return r.warn(`privacy page returns ${res.status}`);
      return /PDPL|Personal Data Protection Law|Decree[- ]Law No\.? ?45|45 of 2021|حماية البيانات الشخصية/i.test(res.body)
        ? r.pass('mentions PDPL')
        : r.warn('no PDPL reference found');
    },
  }),

  defineCheck({
    id: 'aed-pricing',
    category: 'copy',
    title: 'Prices shown in AED',
    severity: 'low',
    stake: 'revenue',
    profiles: ['gcc'],
    risk: 'Dollar-only prices make UAE buyers do conversion maths and wonder about extra fees.',
    fix: 'Show AED (or SAR/QAR for those markets) next to or instead of USD.',
    run(ctx, r) {
      const text = ctx.doc.text();
      const usd = /\$\s?\d/.test(text);
      const local = /\b(AED|Dhs?|SAR|QAR|KWD|BHD|OMR)\b|د\.إ|ر\.س/i.test(text);
      if (!usd && !local) return r.skip('no prices on the page');
      if (local) return r.pass('local currency shown');
      return r.warn('prices in USD only');
    },
  }),

  defineCheck({
    id: 'whatsapp',
    category: 'trust',
    title: 'WhatsApp contact',
    severity: 'low',
    stake: 'revenue',
    profiles: ['gcc'],
    risk: 'WhatsApp is how many GCC customers contact a business. Email-only feels slow.',
    fix: 'Add a wa.me link or WhatsApp button with your business number.',
    run(ctx, r) {
      const has = ctx.doc.anchors().some((a) => /wa\.me|api\.whatsapp\.com|whatsapp:/i.test(a.href || ''));
      return has ? r.pass('WhatsApp link found') : r.warn('no WhatsApp link');
    },
  }),
];

export const PROFILES = {
  default: { label: 'default', weights: {}, severity: {} },
  saas: { label: 'SaaS', weights: { copy: 8 }, severity: { 'conversion-events': 'high' } },
  ecommerce: { label: 'e-commerce', weights: { tracking: 20, trust: 12 }, severity: { 'conversion-events': 'high', 'utm-survival': 'critical' } },
  portfolio: { label: 'portfolio', weights: { tracking: 5, social: 20 }, severity: { analytics: 'medium', 'conversion-events': 'low' } },
  gcc: { label: 'GCC', weights: { trust: 12 }, severity: { consent: 'high' } },
};

export function resolveProfile(name = 'default') {
  const key = String(name).toLowerCase();
  if (!PROFILES[key]) {
    const known = Object.keys(PROFILES).join(', ');
    throw Object.assign(new Error(`unknown profile "${name}". Use one of: ${known}`), { code: 'USAGE' });
  }
  return { key, ...PROFILES[key] };
}
