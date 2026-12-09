import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFetcher } from './fetcher.js';
import { Doc } from './html.js';
import { checksFor } from './checks/index.js';
import { resolveProfile } from './checks/profiles.js';
import { resultFactory } from './model.js';
import { detectTrackers, detectBotWall } from './detect.js';
import { scoreResults } from './score.js';
import { serveFolder } from './serve.js';
import { runPlugins } from './plugins.js';
import { mapLimit, LOGIN_PATH } from './checks/reliability.js';

import { VERSION } from './version.js';
export { VERSION };

/**
 * Scan a URL or a local build folder.
 * @param {string} input  URL, bare domain, or path to a folder with index.html
 * @param {object} opts   { profile, timeout, maxLinks, plugins, only, skip, onProgress }
 */
export async function scan(input, opts = {}) {
  const started = Date.now();
  const options = { profile: 'default', timeout: 10000, maxLinks: 25, ...opts };
  const profile = resolveProfile(options.profile);

  let server = null;
  let target;
  let display;
  // file:// URLs are folders on disk; other schemes (ftp://, ssh://) are not something golive can scan.
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(String(input || ''));
  if (scheme && !/^https?$/i.test(scheme[1])) {
    if (scheme[1].toLowerCase() !== 'file') throw usage(`golive scans web pages (http:// or https://) and build folders, not ${scheme[1]}:// addresses.`);
    try { input = fileURLToPath(input); } catch { throw usage(`${input} is not a valid file:// address. Give the folder path instead, like ./dist.`); }
  }
  // An HTML file: scan its folder, starting at that page.
  let entry = '';
  if (/\.html?$/i.test(String(input)) && isFile(input)) {
    entry = path.basename(input);
    input = path.dirname(input);
  }
  if (isFolder(input)) {
    if (!entry && !['index.html', 'index.htm'].some((f) => isFile(path.join(input, f)))) {
      // Not a usage mistake: for golive watch, an index.html that disappeared is an outage.
      const err = new Error(noIndexMessage(input));
      err.code = 'NO_INDEX';
      throw err;
    }
    server = await serveFolder(input);
    const isIndex = !entry || /^index\.html?$/i.test(entry);
    target = server.url + (isIndex ? '' : encodeURIComponent(entry));
    const rel = path.relative(process.cwd(), path.resolve(input)).replace(/\\/g, '/');
    display = (rel && !rel.startsWith('..') ? `./${rel}` : path.basename(path.resolve(input))) + (isIndex ? '' : `/${entry}`);
  } else {
    if (looksLikePath(input)) {
      const err = new Error(`no folder at ${input}. Build your site first, or pass a URL like example.com.`);
      err.code = 'USAGE';
      throw err;
    }
    target = normalizeUrl(input);
    display = new URL(target).host;
  }

  try {
    const fetch = createFetcher({ timeout: options.timeout, userAgent: options.userAgent });
    options.onProgress?.('fetch');
    let page = await fetch.get(target);
    if (page.status === 0) {
      const err = new Error(explainNetworkError(target, page.error));
      err.code = 'UNREACHABLE';
      throw err;
    }
    if (page.decodeError) {
      const err = new Error(
        `${display} sent a page that could not be decompressed (Content-Encoding: ${page.headers['content-encoding'] || 'unknown'}). Browsers show an error here too: check the server's compression settings.`,
      );
      err.code = 'UNREACHABLE';
      throw err;
    }
    if (page.truncated) {
      const err = new Error(`${display} stopped sending the page part-way through (slow or dropped connection). Try again, or raise --timeout.`);
      err.code = 'UNREACHABLE';
      throw err;
    }
    const wall = detectBotWall(page);
    if (wall) {
      const err = new Error(
        `${display} answered with a ${wall} bot check instead of the page, so golive cannot read it.\n` +
          '    This says nothing about your launch readiness. Scan your build folder (golive ./dist), a preview URL,\n' +
          '    or your dev server instead, or allow requests with the "golive" user agent in your firewall rules.',
      );
      err.code = 'BLOCKED';
      throw err;
    }
    // Follow quick <meta http-equiv="refresh"> redirects (language pickers, moved homepages) like a browser would.
    const notes = [];
    for (let hop = 0; hop < 3; hop++) {
      const refresh = new Doc(page.body, page.finalUrl).tags('meta').find((m) => (m['http-equiv'] || '').toLowerCase() === 'refresh');
      const m = refresh && /^\s*(\d+)\s*[;,]\s*url\s*=\s*['"]?([^'"\s]+)/i.exec(refresh.content || '');
      if (!m || Number(m[1]) > 5) break;
      let next;
      try { next = new URL(m[2], page.finalUrl).toString(); } catch { break; }
      if (next === page.finalUrl) break;
      const nextPage = await fetch.get(next);
      if (nextPage.status === 0 || nextPage.truncated) break;
      notes.push(`followed a meta refresh from ${new URL(page.finalUrl).pathname} to ${next}`);
      nextPage.redirects = [...page.redirects, { from: page.finalUrl, to: next, status: 'meta refresh' }, ...nextPage.redirects];
      page = nextPage;
    }
    // A PDF, an API or an image is not a page to score.
    const type = (page.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const sniffsHtml = /^\s*(<!doctype html|<html|<head|<body|<meta|<title|<!--)/i.test(page.body.slice(0, 512));
    if (page.status < 400 && type && !/html/.test(type) && !sniffsHtml) {
      const err = new Error(`${display} is not a web page (it answered with ${type}). Point golive at a page, such as your home page.`);
      err.code = 'UNREACHABLE';
      throw err;
    }
    // When the page itself is an error, say so, so nobody reads the rest as a review of the real page.
    if (page.status === 401) notes.push('the site asks for a password (401), so golive only sees the sign-in response. Scan your build folder or a public preview for a full report');
    else if (page.status === 403) notes.push('the server refused the request (403), so the other findings describe that refusal, not your page');
    else if (page.status >= 400) notes.push(`the page answered ${page.status}, so the other findings describe the error page, not your site`);
    else if (page.status >= 300) notes.push(`the page answered ${page.status} without saying where to go (no Location header)`);
    const finalUrl = new URL(page.finalUrl);
    const ctx = buildContext({ target, page, finalUrl, fetch, options, profile, isFolder: Boolean(server), isLocal: Boolean(server) || isLocalHost(finalUrl.hostname) });

    const defs = checksFor(profile.key, { only: options.only, skip: options.skip }).map((d) =>
      profile.severity[d.id] ? { ...d, severity: profile.severity[d.id] } : d,
    );

    const results = new Array(defs.length);
    let done = 0;
    await mapLimit(defs.map((d, i) => [d, i]), 8, async ([def, i]) => {
      const r = resultFactory(def);
      try {
        results[i] = await def.run(ctx, r);
      } catch (err) {
        results[i] = r.skip(`check errored: ${err.message}`, { error: true });
      }
      done += 1;
      options.onProgress?.('check', { done, total: defs.length, id: def.id });
    });

    if (results.every((x) => x.status === 'skip') && !(options.plugins && options.plugins.length)) {
      const err = new Error('every selected check was skipped for this target (for example, header checks cannot run on a build folder), so there is nothing to score. Widen --only or scan the live URL.');
      err.code = 'USAGE';
      throw err;
    }

    let extraCategories = {};
    if (options.plugins && options.plugins.length) {
      const plug = await runPlugins(options.plugins, { url: finalUrl.href, target: input, onProgress: (n) => options.onProgress?.('plugin', { name: n }) });
      results.push(...plug.results);
      extraCategories = plug.extraCategories;
    }

    const summary = scoreResults(results, { weights: profile.weights, extraCategories });
    // A tiny page whose script sends visitors elsewhere: we scored the redirect page, not the real one.
    const words = ctx.doc.text().split(/\s+/).filter(Boolean).length;
    if (words < 40 && /\b(window\.|document\.)?location(\.href)?\s*=[^=]|location\.(replace|assign)\(/.test(ctx.doc.inlineScriptText())) {
      notes.push('this page redirects with JavaScript, so golive scored the redirect page. Scan the page it sends people to for a full result.');
    }
    const trackers = await ctx.trackers();
    return {
      tool: 'golive',
      version: VERSION,
      input,
      target: display,
      url: finalUrl.href,
      local: ctx.isLocal,
      folder: ctx.isFolder,
      profile: profile.key,
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      title: ctx.doc.title(),
      description: ctx.doc.meta('description') || ctx.doc.meta('og:description') || '',
      ...summary,
      detected: {
        trackers: trackers.tools.map((t) => t.name),
        consent: trackers.cmp,
        forms: ctx.doc.count('form'),
      },
      links: ctx.internalLinks().map((u) => new URL(u).pathname),
      notes,
      results,
    };
  } finally {
    if (server) await server.close();
  }
}

function buildContext({ target, page, finalUrl, fetch, options, profile, isLocal, isFolder }) {
  const doc = new Doc(page.body, finalUrl.href);
  const origin = finalUrl.origin;
  const memo = {};
  const once = (key, fn) => () => (memo[key] ??= fn());

  const sameOriginScriptUrls = () =>
    doc
      .scripts()
      .map((s) => s.attrs.src && doc.resolve(s.attrs.src))
      .filter((u) => u && new URL(u).origin === origin);

  const ctx = {
    target,
    page,
    doc,
    finalUrl,
    origin,
    isLocal,
    isFolder,
    profile,
    options,
    timeout: options.timeout,
    headers: page.headers,
    fetch,
    sameOriginScriptUrls,
    scriptBodies: once('scripts', async () => {
      const out = [];
      for (const u of sameOriginScriptUrls().slice(0, 8)) {
        const res = await fetch.get(u);
        if (res.status === 200) out.push({ name: new URL(u).pathname, body: res.body });
      }
      return out;
    }),
    allCode: once('code', async () => {
      const bodies = await ctx.scriptBodies();
      return [page.body, ...bodies.map((b) => b.body)].join('\n');
    }),
    trackers: once('trackers', async () => detectTrackers(await ctx.allCode())),
    robots: once('robots', async () => {
      const res = await fetch.get(origin + '/robots.txt');
      if (res.status !== 200 || /<html/i.test(res.body.slice(0, 300))) return null;
      return parseRobots(res.body);
    }),
    // Fetch an asset the page points to. Before deploy (folder or localhost scans) the HTML often uses
    // absolute production URLs that do not exist yet, so try the same path on the local server first.
    fetchAsset: async (abs) => {
      const u = new URL(abs);
      if (isLocal && u.origin !== origin) {
        const local = await fetch.get(origin + u.pathname + u.search);
        if (local.status === 200) return { res: local, where: 'local' };
        const remote = await fetch.get(abs);
        return { res: remote, where: remote.status === 200 ? 'remote' : 'unverifiable' };
      }
      return { res: await fetch.get(abs), where: 'remote' };
    },
    // Does the site answer 200 for pages that do not exist? Then a 200 proves nothing.
    missingProbe: once('missingProbe', () => fetch.get(`${origin}/golive-${Math.random().toString(36).slice(2, 8)}-missing`)),
    soft404: once('soft404', async () => (await ctx.missingProbe()).status === 200),
    // First of the given paths that really exists, for pages a footer may render with JavaScript.
    findPage: async (paths) => {
      if (await ctx.soft404()) return null;
      for (const p of paths) {
        const res = await fetch.get(origin + p);
        if (res.status !== 200 || !/text\/html/i.test(res.headers['content-type'] || '')) continue;
        // A redirect to the home page or a sign-in screen means the page is not there.
        const landed = new URL(res.finalUrl || origin + p).pathname;
        if (landed !== p && (landed === '/' || LOGIN_PATH.test(landed))) continue;
        return p;
      }
      return null;
    },
    internalLinks: () => {
      const seen = new Set();
      for (const a of doc.anchors()) {
        if (!a.href || /^(mailto:|tel:|javascript:|#|data:)/i.test(a.href)) continue;
        const abs = doc.resolve(a.href);
        if (!abs) continue;
        const u = new URL(abs);
        if (u.origin !== origin) continue;
        u.hash = '';
        if (u.href === finalUrl.href) continue;
        seen.add(u.href);
      }
      return [...seen];
    },
  };
  return ctx;
}

export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  const sitemaps = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], disallow: [], allow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === 'sitemap') sitemaps.push(value);
    else if (current && key === 'disallow') current.disallow.push(value);
    else if (current && key === 'allow') current.allow.push(value);
  }
  // RFC 9309: every group naming the same agent is merged.
  const groupFor = (agent) => {
    const hits = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
    if (!hits.length) return null;
    return { disallow: hits.flatMap((g) => g.disallow), allow: hits.flatMap((g) => g.allow) };
  };
  const ROOT = ['/', '/*', '/*$'];
  const blocksRoot = (g) => Boolean(g && g.disallow.some((d) => ROOT.includes(d)) && !g.allow.some((a) => ROOT.includes(a)));
  return {
    groups,
    sitemaps,
    blocksAll: blocksRoot(groupFor('*')),
    blocks: (agent) => blocksRoot(groupFor(agent)),
  };
}

export function explainNetworkError(target, code = '') {
  const host = (() => { try { return new URL(target).host; } catch { return target; } })();
  const c = String(code);
  if (/ENOTFOUND|EAI_AGAIN/.test(c)) return `${host} does not resolve. Check the spelling, or give a folder path like ./dist.`;
  if (/ECONNREFUSED/.test(c)) return `nothing is answering at ${host}. Is the server running?`;
  if (/bad port/i.test(c)) return `port ${host.split(':')[1] || ''} is on the list of ports browsers refuse to open. Use a different port for your server.`;
  if (/timed out|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT/.test(c)) return `${host} did not respond in time. Try again, or raise --timeout.`;
  if (/^invalid redirect/.test(c)) return `${host} redirects to an address that is not valid (${c.replace(/^invalid redirect to /, '')}). Fix the Location header on the server.`;
  if (/cancel/i.test(c) && (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy)) {
    return `could not reach ${host} through your proxy (HTTPS_PROXY). Check the address, and that the proxy allows it.`;
  }
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(c)) {
    return `${host} has a TLS certificate problem (${c}). Browsers will show a full-page warning, which is a launch blocker on its own. Fix the certificate, then run golive again.`;
  }
  return `could not reach ${host} (${c || 'network error'}).`;
}

export function normalizeUrl(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('give golive a URL or a build folder, for example: golive example.com');
  if (!/^https?:\/\//i.test(s)) {
    const host = s.startsWith('[') ? s.slice(0, s.indexOf(']') + 1) : s.split(/[/:]/)[0];
    s = (isLocalHost(host) || !host.includes('.') ? 'http://' : 'https://') + s;
  }
  const u = new URL(s);
  if (!u.pathname) u.pathname = '/';
  return u.toString();
}

export function isLocalHost(host = '') {
  return (
    /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?)$/i.test(host) ||
    /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host) ||
    /\.(localhost|local|test|internal|lan)$/i.test(host) ||
    // Single-label names (web, api, app) only exist on local or container networks.
    /^[a-z0-9-]+$/i.test(host)
  );
}

// "./dist", "../out", "C:\\site", "/var/www" or a bare word without a dot ("dist") are paths, not domains.
function looksLikePath(input) {
  const s = String(input);
  if (/^https?:\/\//i.test(s) || s.startsWith('[')) return false;
  if (/^[a-z0-9-]+:\d{1,5}(\/|$)/i.test(s)) return false; // web:3000, api:8080
  if (/^(\.{1,2}[\\/]|[\\/]|[a-zA-Z]:[\\/])/.test(s) || s.includes('\\')) return true;
  const host = s.split(/[/:?#]/)[0];
  return !host.includes('.') && !isLocalHost(host);
}

function usage(message) {
  const err = new Error(message);
  err.code = 'USAGE';
  return err;
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

// A folder without index.html: point at the build output inside it, if there is one.
function noIndexMessage(input) {
  const base = path.resolve(input);
  const shown = (p) => {
    const rel = path.relative(process.cwd(), p).replace(/\\/g, '/');
    return rel && !rel.startsWith('..') ? `./${rel}` : p;
  };
  const queue = [[base, 0]];
  const found = [];
  while (queue.length && found.length < 3) {
    const [dir, depth] = queue.shift();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
      const sub = path.join(dir, e.name);
      if (['index.html', 'index.htm'].some((f) => isFile(path.join(sub, f)))) found.push(sub);
      else if (depth < 2) queue.push([sub, depth + 1]);
    }
  }
  const head = `${shown(base)} has no index.html, so there is no page to scan.`;
  if (!found.length) return `${head} Build your site first, then point golive at the output folder (often dist, build, out or public).`;
  return `${head} Found one in ${found.map(shown).join(', ')}. Try: golive ${shown(found[0])}`;
}

function isFolder(input) {
  try {
    return fs.statSync(input).isDirectory();
  } catch {
    return false;
  }
}
