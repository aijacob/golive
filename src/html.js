// Small, dependency-free HTML helpers. Good enough for audit signals, not a full parser.

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

export function parseAttrs(raw = '') {
  const attrs = {};
  let m;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(raw))) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    if (!(name in attrs)) attrs[name] = decodeEntities(value);
  }
  return attrs;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

// One pass, so "&amp;lt;" correctly becomes "&lt;" and not "<".
export function decodeEntities(s = '') {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      try { return String.fromCodePoint(n); } catch { return m; }
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

// Matches an opening tag even when attribute values contain ">" (content="fast > slow").
const tagRe = (name) => new RegExp(`<${name}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi');

export class Doc {
  constructor(html = '', baseUrl = '') {
    this.html = html;
    this.baseUrl = baseUrl;
    // Strip comments so commented-out tags do not count. Repeat until nothing changes, so a comment
    // rebuilt from the pieces of another is removed too.
    let clean = html;
    for (let prev = null; clean !== prev; ) {
      prev = clean;
      clean = clean.replace(/<!--[\s\S]*?--!?>/g, '');
    }
    this.clean = clean;
    // Markup without script and style bodies, so code like "a<b" never looks like a tag.
    this.markup = this.clean.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\b[^>]*>)/gi, '$1$3');
    this._tags = new Map();
    // Relative links resolve against <base href> when the page sets one.
    const base = this.tags('base').find((b) => b.href);
    if (base && baseUrl) {
      try {
        this.baseUrl = new URL(base.href, baseUrl).toString();
      } catch { /* keep the page URL */ }
    }
  }

  tags(name) {
    const key = name.toLowerCase();
    if (this._tags.has(key)) return this._tags.get(key);
    const re = tagRe(key);
    const out = [];
    let m;
    while ((m = re.exec(this.markup))) out.push(parseAttrs(m[1]));
    this._tags.set(key, out);
    return out;
  }

  count(name) {
    return this.tags(name).length;
  }

  // Forms that collect something about a person. Site search boxes do not count.
  dataForms() {
    const forms = [...this.markup.matchAll(/<form\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(?:<\/form>|$)/gi)];
    return forms.filter(([, open, body]) => {
      const attrs = parseAttrs(open);
      const inputs = [...body.matchAll(tagRe('input'))].map((m) => parseAttrs(m[1])).filter((i) => !/^(hidden|submit|button|reset|image)$/i.test(i.type || ''));
      const personal = inputs.some((i) => /^(email|tel|password|file)$/i.test(i.type || '') || /e-?mail|phone|name|message|company|address/i.test(`${i.name || ''} ${i.id || ''} ${i.autocomplete || ''}`));
      if (personal || /<textarea\b/i.test(body)) return true;
      const search = /search/i.test(`${attrs.role || ''} ${attrs.action || ''} ${attrs.class || ''} ${attrs.id || ''}`) || inputs.some((i) => /^search$/i.test(i.type || '') || /^(q|s|query|search|keyword)$/i.test(i.name || ''));
      if (search) return false;
      return /post/i.test(attrs.method || '') && inputs.length > 0;
    });
  }

  htmlAttrs() {
    return this.tags('html')[0] || {};
  }

  title() {
    const m = this.clean.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
  }

  meta(key) {
    const k = key.toLowerCase();
    const hit = this.tags('meta').find(
      (a) => (a.name && a.name.toLowerCase() === k) || (a.property && a.property.toLowerCase() === k),
    );
    return hit ? (hit.content || '').trim() : null;
  }

  httpEquiv(key) {
    const k = key.toLowerCase();
    const hit = this.tags('meta').find((a) => a['http-equiv'] && a['http-equiv'].toLowerCase() === k);
    return hit ? hit.content || '' : null;
  }

  links(rel) {
    const r = rel.toLowerCase();
    return this.tags('link').filter((a) => (a.rel || '').toLowerCase().split(/\s+/).includes(r));
  }

  anchors() {
    const re = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a>/gi;
    const out = [];
    let m;
    while ((m = re.exec(this.markup))) {
      const attrs = parseAttrs(m[1]);
      out.push({ ...attrs, text: stripTags(m[2]).replace(/\s+/g, ' ').trim() });
    }
    return out;
  }

  scripts() {
    const re = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script\b[^>]*>/gi;
    const out = [];
    let m;
    while ((m = re.exec(this.clean))) out.push({ attrs: parseAttrs(m[1]), inline: m[2] || '' });
    return out;
  }

  jsonLd() {
    return this.scripts()
      .filter((s) => (s.attrs.type || '').toLowerCase() === 'application/ld+json')
      .map((s) => s.inline.trim());
  }

  inlineScriptText() {
    return this.scripts().map((s) => s.inline).join('\n');
  }

  // Visible text, roughly what a non-JS crawler sees.
  text() {
    if (this._text != null) return this._text;
    this._text = stripTags(
      this.clean
        .replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, ' ')
        .replace(/<style\b[\s\S]*?<\/style\b[^>]*>/gi, ' ')
        .replace(/<noscript\b[\s\S]*?<\/noscript\b[^>]*>/gi, ' ')
        .replace(/<template\b[\s\S]*?<\/template\b[^>]*>/gi, ' '),
    )
      .replace(/\s+/g, ' ')
      .trim();
    return this._text;
  }

  resolve(href) {
    try {
      return new URL(href, this.baseUrl).toString();
    } catch {
      return null;
    }
  }
}

export function stripTags(s = '') {
  return decodeEntities(String(s).replace(/<[^>]+>/g, ' '));
}
