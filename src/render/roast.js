import { c, cmdName } from '../ansi.js';
import { bigNumber } from './bigdigits.js';
import { header, verdictStyle, wrap } from './terminal.js';

// One line per finding. Funny, never cruel about people, always pointing at a real fix.
const LINES = {
  'exposed-files': () => 'Your .env is public. Congrats, your database now has more users than your app.',
  secrets: () => 'You shipped a live API key in the JavaScript. Bots will send a thank-you note within the hour.',
  https: () => 'No HTTPS in this economy? Chrome is literally warning people about you.',
  'https-redirect': () => 'http:// still works and stays on http://. A side door with no lock, nice.',
  'form-action': () => 'Your form posts over plain http. Passwords travelling in a postcard.',
  title: (r) => {
    if (r.meta?.defaultTitle) return `Your page title is "${r.meta.defaultTitle}". Bold branding choice.`;
    if (r.meta?.genericTitle) return `Your page title is "${r.meta.genericTitle}". So is everyone else's.`;
    if (/no <title>/.test(r.detail)) return 'No page title. Even your browser tab is confused.';
    return null;
  },
  'og-image': (r) => (r.status === 'fail' ? 'Share this link and the world sees a grey rectangle. Very mysterious. Very unclickable.' : null),
  'og-tags': (r) => r.status === 'fail' && 'No Open Graph tags. On LinkedIn your launch post is a naked URL.',
  'placeholder-copy': (r) => (r.meta?.found?.includes('lorem ipsum') ? 'Lorem ipsum on launch day. Cicero would be proud; your customers, less so.' : `Placeholder copy found (${r.detail}). The template is showing.`),
  analytics: (r) => (/no known analytics/.test(r.detail) ? "No analytics in sight. You'll launch, refresh, and just... feel the traffic." : null),
  consent: () => 'Tracking pixels and not a cookie banner in sight. GDPR has entered the chat.',
  'privacy-page': (r) => r.status === 'fail' && 'You collect data but have no privacy policy. Bold. Lawyers love bold.',
  noindex: () => 'You told Google not to index you. Mission accomplished: nobody will ever find this.',
  'robots-txt': (r) => (r.status === 'fail' ? 'robots.txt says Disallow: /. You built a website and locked it from the inside.' : null),
  'broken-links': (r) => `${r.meta?.broken?.length || 'Several'} broken links. Your site is an escape room, but the doors are painted on.`,
  'not-found': (r) => r.status === 'fail' && 'Your 404 page returns 200 OK. Even your errors are in denial.',
  favicon: (r) => (r.status === 'fail' ? 'No working favicon. Your browser tab is wearing a blank name tag on launch day.' : null),
  'js-only': (r) => (r.status === 'fail' ? `The raw HTML has ${r.meta?.words ?? 'almost no'} words. To ChatGPT, your site is a haiku about nothing.` : null),
  viewport: () => 'No mobile viewport. Hope your users love pinch-to-zoom.',
  'duplicate-tags': () => 'Every visit is counted twice. Your analytics are giving "gym attendance in January".',
  'tracking-ids': () => "Your tracking ID is literally a placeholder. You're measuring vibes.",
  'utm-survival': () => 'Your redirect eats UTM tags. Every paid click shows up as "direct". Your ads are anonymous donors.',
  'conversion-events': (r) => (r.status === 'fail' ? "Your pixel only tracks page views. You're paying Meta to watch people look." : null),
  'ai-tells': (r) => `Your copy says "${r.meta?.hits?.[0] || 'seamless'}". A thousand landing pages said it first.`,
  'stale-year': (r) => `Footer still says ${r.detail.replace(/^says /, '').split(',')[0]}. Launching from the past is a choice.`,
  'response-time': (r) => `First response in ${r.meta?.ms ?? 'way too many'} ms. Visitors are ageing in real time.`,
  'meta-description': (r) => (r.detail === 'missing' ? 'No meta description, so Google writes one for you. It might quote your cookie banner.' : null),
  'tls-expiry': (r) => `Your SSL certificate expires in ${r.meta?.days ?? 'a few'} days. Set a reminder, or plan the funeral.`,
  contact: () => 'No way to contact you. Mysterious founder energy, low conversion energy.',
  sitemap: (r) => (/none in robots/.test(r.detail) ? 'No sitemap anywhere we looked. Google has to find your pages by vibes.' : null),
  'mixed-content': () => 'HTTPS page loading http:// assets. Half-secure, like a screen door on a submarine.',
  'source-maps': () => 'Public source maps. Your entire codebase, gift-wrapped.',
  'arabic-version': (r) => r.status === 'fail' && 'A GCC launch with no Arabic version. Half the region just scrolled past.',
  'structured-data': (r) => (r.detail === 'no JSON-LD' ? 'No structured data. AI assistants know you about as well as your neighbour does.' : null),
  'ai-crawlers': () => 'You blocked the AI crawlers, then wondered why ChatGPT never recommends you.',
  h1: () => 'No H1. The page has a lot to say and no headline to say it with.',
  lang: () => 'No lang attribute. Screen readers are guessing your accent.',
  'image-alt': () => 'Images without alt text. To a screen reader your hero section is "image, image, image".',
  'retired-ua': () => 'Still running Universal Analytics. It retired in 2023. It is not coming back for you.',
  hsts: (r) => r.status === 'fail' && 'No HSTS header. Coffee-shop Wi-Fi says hi.',
  'pricing-page': () => 'No pricing link. Buyers assume "if you have to ask, you cannot afford it".',
  status: (r) => (/password page/.test(r.detail) ? 'Your store is launching behind a password. Very exclusive. Very empty.' : 'The homepage does not even load. That is one way to keep the servers cool.'),
};

const CLOSERS = [
  [95, 'Honestly? Hard to roast. Ship it before you start tweaking it.'],
  [85, "Close. Fix the top two and you're dangerous."],
  [70, "It's giving soft launch."],
  [55, "This isn't a launch, it's a leak."],
  [0, 'Respectfully: do not post this on Product Hunt yet.'],
];

export function roastLines(report, max = 4) {
  const lines = [];
  for (const p of report.priorities) {
    const fn = LINES[p.id];
    if (!fn) continue;
    let line = null;
    try {
      line = fn(p);
    } catch {
      line = null;
    }
    if (line) lines.push(line);
    if (lines.length >= max) break;
  }
  return lines;
}

export function closer(score) {
  return CLOSERS.find(([min]) => score >= min)[1];
}

export function renderRoast(report) {
  const { color, pill } = verdictStyle(report.verdict);
  const out = [header('roast mode')];
  out.push(`  ${c.bold(c.paper(report.target))}  ${c.muted('is up for roasting')}`);
  out.push('');
  const lines = roastLines(report, 5);
  if (!lines.length) lines.push(report.priorities.length ? 'No disasters, just homework. The full list is one golive away.' : 'We looked. We really looked. Nothing to roast.');
  lines.forEach((l) => {
    const wrapped = wrap(l, 68);
    out.push(`  ${c.red('🔥')} ${c.paper(wrapped[0])}`);
    for (const w of wrapped.slice(1)) out.push(`     ${c.paper(w)}`);
    out.push('');
  });
  const digits = bigNumber(report.score);
  const side = [`${pill(` ${report.verdict} `)}  ${c.muted('grade')} ${c.bold(color(report.grade))}`, c.italic(c.muted(closer(report.score))), ''];
  digits.forEach((d, i) => out.push(`  ${color(d)}    ${side[i]}`));
  out.push('');
  out.push(`  ${c.muted('Now fix it:')} ${c.paper(`${cmdName()} ${report.input}`)}   ${c.muted('Share the pain:')} ${c.paper(`${cmdName()} card ${report.input} --roast`)}`);
  out.push('');
  return out.join('\n');
}
