import { defineCheck } from '../model.js';
import { decodeEntities } from '../html.js';

const PLACEHOLDERS = [
  [/lorem ipsum|dolor sit amet/i, 'lorem ipsum'],
  [/\b(?:TODO|FIXME)\b\s*[:(-]/, 'TODO/FIXME note'],
  [/\[(?:insert|your|placeholder|company name|lorem)[^\]]{0,30}\]/i, '[placeholder]'],
  [/\{\{\s*[\w.]+\s*\}\}/, 'unrendered {{template}}'],
  // Case-sensitive on purpose: template text is Title Case, real prose ("add your company name") is not.
  [/\b(?:Your Company Name|Your Brand Name|Company Name Inc|Acme (?:Inc|Corp)|John Doe|Jane Doe)\b/, 'sample company or person name'],
  [/\b(?:example@example\.com|email@example\.com|you@example\.com|test@test\.com|name@domain\.com)\b/i, 'example email'],
  [/\(?\b555\)?[-. ]555[-. ]\d{4}\b|\b555-01\d\d\b/, 'fictional 555 phone number'],
  [/\[object Object\]|\bundefined undefined\b|\$NaN\b|\bNaN ?%/, 'leaked JS value ([object Object], undefined, NaN)'],
  // Builder and CMS starter text that ships more often than anyone admits.
  [/Just another WordPress site|This is some text inside of a div block|Heading goes here|This is your website title/i, 'website builder starter text'],
];

// Elements whose whole text is a leaked JS value, e.g. <span>undefined</span>.
const LEAKED_ELEMENT = />\s*(?:undefined|NaN|null)\s*</;

// Visible text without code samples, so tutorials and docs do not trip the checks.
function proseText(ctx) {
  const html = ctx.doc.clean
    .replace(/<(pre|code|kbd|samp|script|style|noscript|template|textarea)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(html).replace(/\s+/g, ' ');
}

const AI_TELLS = [
  /\bunlock(ing)? the (full )?(power|potential)\b/i,
  /\bin today'?s (fast-paced|digital|ever-changing)\b/i,
  /\belevate your\b/i,
  /\bseamless(ly)?\b/i,
  /\bcutting[- ]edge\b/i,
  /\bgame[- ]chang(er|ing)\b/i,
  /\bdelve\b/i,
  /\bwhether you'?re a\b/i,
  /\brevolutioni[sz]e\b/i,
  /\bharness(ing)? the\b/i,
  /\bembark on\b/i,
  /\btake (it|your [\w ]{1,20}) to the next level\b/i,
  /\bnavigate the (complex|ever)\b/i,
  /\bunparalleled\b/i,
  /\bempower(s|ing)? you\b/i,
];

export default [
  defineCheck({
    id: 'placeholder-copy',
    category: 'copy',
    title: 'No placeholder text',
    severity: 'high',
    stake: 'trust',
    risk: 'Lorem ipsum on launch day gets screenshotted and shared, for the wrong reasons.',
    fix: 'Search the codebase for each placeholder listed and replace it with real copy.',
    run(ctx, r) {
      const text = proseText(ctx);
      const found = PLACEHOLDERS.filter(([re]) => re.test(text)).map(([, name]) => name);
      const body = ctx.doc.clean.replace(/<(pre|code|script|style|template|textarea)\b[\s\S]*?<\/\1>/gi, ' ');
      if (LEAKED_ELEMENT.test(body) && !found.some((f) => f.startsWith('leaked'))) found.push('leaked JS value (an element shows "undefined", "NaN" or "null")');
      if (!found.length) return r.pass('none found');
      // {{merge_tags}} can be deliberate (email and template products show them), so on their own they only warn.
      const onlyTemplates = found.every((f) => f.startsWith('unrendered'));
      return onlyTemplates ? r.warn(`${found[0]}; ignore this if you show merge tags on purpose`, { meta: { found } }) : r.fail(found.join(', '), { meta: { found } });
    },
  }),

  defineCheck({
    id: 'stale-year',
    category: 'copy',
    title: 'Copyright year is current',
    severity: 'low',
    stake: 'trust',
    risk: '"© 2022" in the footer makes a brand-new product look abandoned.',
    fix: 'Render the year dynamically, or update it.',
    run(ctx, r) {
      const year = new Date().getFullYear();
      const m = proseText(ctx).match(/(?:©|&copy;|\(c\)|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/i);
      if (!m) return r.skip('no copyright line');
      const y = Number(m[1]);
      return y >= year ? r.pass(String(y)) : r.warn(`says ${y}, it is ${year}`);
    },
  }),

  defineCheck({
    id: 'ai-tells',
    category: 'copy',
    title: 'Copy sounds like you',
    severity: 'low',
    stake: 'trust',
    risk: 'Stock AI phrases ("unlock the power", "seamless", "elevate your") make readers skim and trust you less.',
    fix: 'Rewrite those lines in plain, specific language. Run unbot for a full pass.',
    run(ctx, r) {
      const text = proseText(ctx);
      const hits = AI_TELLS.map((re) => (text.match(re) || [])[0]).filter(Boolean);
      // Style is a judgement call, so this check only ever warns.
      if (hits.length >= 3) return r.warn(`${hits.length} stock phrases: ${hits.slice(0, 4).map((h) => `"${h}"`).join(', ')}`, { meta: { hits } });
      return r.pass(hits.length ? `${hits.length} stock phrase${hits.length === 1 ? '' : 's'} ("${hits.join('", "')}"), fine in moderation` : 'no stock phrases');
    },
  }),
];
