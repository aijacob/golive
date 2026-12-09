// Tracker and consent-platform detection from page HTML plus inspected script bodies.

const TOOLS = [
  // analytics
  { key: 'ga4', name: 'Google Analytics 4', kind: 'analytics', re: /googletagmanager\.com\/gtag\/js|gtag\(\s*['"]config['"]\s*,\s*['"]G-/ },
  { key: 'gtm', name: 'Google Tag Manager', kind: 'analytics', re: /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/ },
  { key: 'ua', name: 'Universal Analytics (retired)', kind: 'analytics', re: /google-analytics\.com\/(analytics|ga)\.js|['"]UA-\d{4,}-\d+['"]/ },
  { key: 'plausible', name: 'Plausible', kind: 'analytics', re: /plausible\.io\/js|data-domain=["'][^"']+["'][^>]*plausible/ },
  { key: 'fathom', name: 'Fathom', kind: 'analytics', re: /cdn\.usefathom\.com/ },
  { key: 'umami', name: 'Umami', kind: 'analytics', re: /umami\.(is|js)|data-website-id=/ },
  { key: 'posthog', name: 'PostHog', kind: 'analytics', re: /posthog\.(com|init)|us\.i\.posthog/ },
  { key: 'mixpanel', name: 'Mixpanel', kind: 'analytics', re: /cdn\.mxpnl\.com|mixpanel\.init/ },
  { key: 'segment', name: 'Segment', kind: 'analytics', re: /cdn\.segment\.com|analytics\.load\(/ },
  { key: 'matomo', name: 'Matomo', kind: 'analytics', re: /matomo\.js|piwik\.js|_paq\.push/ },
  { key: 'cfwa', name: 'Cloudflare Web Analytics', kind: 'analytics', re: /static\.cloudflareinsights\.com/ },
  { key: 'vercel', name: 'Vercel Analytics', kind: 'analytics', re: /\/_vercel\/insights|@vercel\/analytics/ },
  { key: 'clarity', name: 'Microsoft Clarity', kind: 'analytics', re: /clarity\.ms\/tag/ },
  { key: 'hotjar', name: 'Hotjar', kind: 'analytics', re: /static\.hotjar\.com|hjid\s*:/ },
  // ad pixels
  { key: 'meta', name: 'Meta Pixel', kind: 'ads', re: /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*['"]init['"]/ },
  { key: 'tiktok', name: 'TikTok Pixel', kind: 'ads', re: /analytics\.tiktok\.com|ttq\.load\(/ },
  { key: 'linkedin', name: 'LinkedIn Insight', kind: 'ads', re: /snap\.licdn\.com|_linkedin_partner_id/ },
  { key: 'gads', name: 'Google Ads', kind: 'ads', re: /['"]AW-\d{6,}['"]|googleadservices\.com/ },
  { key: 'xads', name: 'X Ads', kind: 'ads', re: /static\.ads-twitter\.com|twq\(\s*['"]config/ },
  { key: 'snap', name: 'Snap Pixel', kind: 'ads', re: /sc-static\.net\/scevent|snaptr\(/ },
  { key: 'pinterest', name: 'Pinterest Tag', kind: 'ads', re: /s\.pinimg\.com\/ct\/core\.js|pintrk\(/ },
];

const CMPS = [
  ['Cookiebot', /consent\.cookiebot\.com|Cookiebot/],
  ['OneTrust', /cdn\.cookielaw\.org|otSDKStub|OneTrust/],
  ['CookieYes', /cdn-cookieyes\.com|cookieyes/i],
  ['iubenda', /iubenda\.com/],
  ['Termly', /app\.termly\.io/],
  ['Complianz', /complianz/i],
  ['Usercentrics', /usercentrics/i],
  ['Osano', /osano\.com/],
  ['Klaro', /klaro(\.js|\.min\.js|Config)/],
  ['Didomi', /didomi/i],
  ['Quantcast Choice', /quantcast\.mgr\.consensu\.org|__tcfapi/],
  ['cookieconsent', /cookieconsent|cookie-consent|CookieConsent/],
  ['Google Consent Mode', /gtag\(\s*['"]consent['"]\s*,\s*['"]default['"]/],
];

export function detectTrackers(code) {
  const tools = TOOLS.filter((t) => t.re.test(code)).map(({ key, name, kind }) => ({ key, name, kind }));
  const ids = {
    ga4: uniqAll(code, /\bG-[A-Z0-9]{6,12}\b/g),
    gtm: uniqAll(code, /\bGTM-[A-Z0-9]{4,10}\b/g),
    meta: uniqAll(code, /fbq\(\s*['"]init['"]\s*,\s*['"]([^'"]+)['"]/g, 1),
    ua: uniqAll(code, /\bUA-\d{4,}-\d+\b/g),
  };
  const counts = {
    gtagLoaders: (code.match(/googletagmanager\.com\/gtag\/js/g) || []).length,
    gtmLoaders: (code.match(/googletagmanager\.com\/gtm\.js/g) || []).length,
    fbqInits: (code.match(/fbq\(\s*['"]init['"]/g) || []).length,
    fbLoaders: (code.match(/fbevents\.js/g) || []).length,
  };
  const cmp = CMPS.filter(([, re]) => re.test(code)).map(([n]) => n);
  // A hand-rolled banner still counts if the page clearly talks about cookie consent.
  const textBanner = /(accept|allow|reject|decline)[^<]{0,60}cookies?|cookies?[^<]{0,80}(accept|consent|preferences)/i.test(code);
  return {
    tools,
    analytics: tools.filter((t) => t.kind === 'analytics'),
    ads: tools.filter((t) => t.kind === 'ads'),
    ids,
    counts,
    cmp,
    hasConsent: cmp.length > 0 || textBanner,
  };
}

function uniqAll(s, re, group = 0) {
  const out = new Set();
  let m;
  while ((m = re.exec(s))) out.add(m[group]);
  return [...out];
}

// Bot protection pages (Cloudflare, Vercel, Akamai, Imperva, DataDome, PerimeterX) instead of the real site.
const WALL_BODY = /<title>\s*Just a moment\.\.\.|cf-browser-verification|challenges\.cloudflare\.com\/turnstile|Attention Required! \| Cloudflare|_Incapsula_Resource|Request unsuccessful\. Incapsula|captcha-delivery\.com|px-captcha|Vercel Security Checkpoint|<title>Access Denied<\/title>/i;

export function detectBotWall(res) {
  const h = res.headers || {};
  if (/challenge/i.test(h['cf-mitigated'] || '') || /challenge/i.test(h['x-vercel-mitigated'] || '')) return providerName(h, res.body);
  if ([401, 403, 429, 503].includes(res.status) && WALL_BODY.test((res.body || '').slice(0, 20000))) return providerName(h, res.body);
  return null;
}

function providerName(h, body = '') {
  if (h['cf-ray'] || /cloudflare/i.test(body)) return 'Cloudflare';
  if (h['x-vercel-id'] || /Vercel/.test(body)) return 'Vercel';
  if (/Incapsula/i.test(body)) return 'Imperva';
  if (/captcha-delivery|datadome/i.test(body)) return 'DataDome';
  if (/px-captcha|perimeterx/i.test(body)) return 'HUMAN (PerimeterX)';
  return 'a bot-protection service';
}
