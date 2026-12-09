import fs from 'node:fs';
import path from 'node:path';
import { scan, normalizeUrl } from './scan.js';
import { VERSION } from './version.js';
import { c, setColor, cmdName } from './ansi.js';
import { renderReport, header } from './render/terminal.js';
import { renderRoast } from './render/roast.js';
import { renderVersus } from './render/versus.js';
import { renderMarkdown } from './render/markdown.js';
import { launchCard, versusCard, badge, shieldsEndpoint } from './render/card.js';
import { svgToPng } from './render/png.js';
import { buildKit, writeKit, existingKitFiles } from './commands/kit.js';
import { writeFixPlan, launchClaude } from './commands/fix.js';
import { loadBaseline, saveBaseline, diff, renderWatch, notify, notifyText, baselinePath } from './commands/watch.js';
import { gate, readStdinJson } from './commands/gate.js';
import { startMcp } from './commands/mcp.js';
import { runInit } from './commands/init.js';
import { allChecks } from './checks/index.js';
import { resolveProfile } from './checks/profiles.js';
import { CATEGORIES } from './model.js';

const VALUE_FLAGS = new Set(['profile', 'out', 'min-score', 'timeout', 'max-links', 'only', 'skip', 'config', 'baseline', 'webhook', 'domain', 'vs', 'top', 'url', 'user-agent']);
const BOOL_FLAGS = new Set(['help', 'version', 'json', 'md', 'all', 'roast', 'strict', 'no-color', 'png', 'update', 'claude', 'quiet', 'hook', 'shields', 'no-fail', 'no-hints', 'no-plugins', 'always-notify', 'force']);
const COMMANDS = new Set(['scan', 'vs', 'roast', 'card', 'badge', 'kit', 'fix', 'watch', 'gate', 'mcp', 'init', 'checks', 'help']);

export function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') flags.help = true;
    else if (a === '-v') flags.version = true;
    else if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split(/=(.*)/s);
      if (!VALUE_FLAGS.has(k) && !BOOL_FLAGS.has(k)) {
        const err = new Error(`unknown option --${k}. Run golive --help to see the options.`);
        err.code = 'USAGE';
        throw err;
      }
      if (inline !== undefined) flags[k] = inline;
      else if (VALUE_FLAGS.has(k)) {
        const v = argv[i + 1];
        if (v === undefined || v.startsWith('--')) {
          const err = new Error(`--${k} needs a value, for example --${k} ${k === 'profile' ? 'saas' : k === 'min-score' ? '80' : '<value>'}`);
          err.code = 'USAGE';
          throw err;
        }
        flags[k] = v;
        i += 1;
      } else flags[k] = true;
    } else pos.push(a);
  }
  let command = 'scan';
  if (pos.length && COMMANDS.has(pos[0])) command = pos.shift();
  return { command, pos, flags };
}

function loadConfig(flags) {
  const file = flags.config || 'golive.config.json';
  if (!fs.existsSync(file)) {
    if (flags.config) throw new Error(`config not found: ${file}`);
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`could not read ${file}: ${err.message}`);
  }
}

function list(v) {
  if (!v) return undefined;
  return Array.isArray(v) ? v : String(v).split(',').map((s) => s.trim()).filter(Boolean);
}

// Category names people type, mapped to golive's category keys.
const CATEGORY_ALIASES = { search: 'discover', 'search-ai': 'discover', seo: 'discover', geo: 'discover', ai: 'discover', 'social-brand': 'social', brand: 'social', legal: 'trust', 'trust-legal': 'trust', performance: 'reliability', perf: 'reliability' };
function idList(v) {
  return list(v)?.map((id) => CATEGORY_ALIASES[id.toLowerCase()] || id);
}

function progress(enabled) {
  if (!enabled || !process.stderr.isTTY) return () => {};
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;
  return (stage, info = {}) => {
    const msg = stage === 'fetch' ? 'fetching page' : stage === 'plugin' ? `running plugin ${info.name}` : `checking ${info.done}/${info.total}  ${info.id}`;
    process.stderr.write(`\r\x1b[2K  ${c.lime(frames[i++ % frames.length])} ${c.muted(msg)}`);
    if (stage === 'check' && info.done === info.total) process.stderr.write('\r\x1b[2K');
  };
}

export async function main(argv = process.argv.slice(2)) {
  const { command, pos, flags } = parseArgs(argv);
  if (flags['no-color']) setColor(false);
  if (flags.version) {
    console.log(VERSION);
    return 0;
  }
  if (flags.help || command === 'help') {
    console.log(helpText());
    return 0;
  }

  const config = loadConfig(flags);
  const machine = flags.json || flags.md;
  const scanOpts = {
    profile: flags.profile || config.profile || 'default',
    timeout: numberFlag(flags.timeout ?? config.timeout ?? 10000, 'timeout'),
    maxLinks: numberFlag(flags['max-links'] ?? config.maxLinks ?? 25, 'max-links'),
    userAgent: flags['user-agent'] || config.userAgent,
    only: idList(flags.only || config.only),
    skip: idList(flags.skip || config.skip),
    plugins: flags['no-plugins'] ? [] : config.plugins || [],
    onProgress: progress(!machine && !flags.quiet),
  };
  const targetOf = (i = 0) => pos[i] || flags.url || config.url;
  const requireTarget = (t) => {
    if (!t) throw Object.assign(new Error('missing target. Try: golive example.com   or   golive ./dist'), { code: 'USAGE' });
    return t;
  };
  if (numberFlag(flags['min-score'] ?? config.minScore ?? 0, 'min-score') > 100) {
    throw Object.assign(new Error(`--min-score is out of 100, got "${flags['min-score'] ?? config.minScore}"`), { code: 'USAGE' });
  }
  const top = flags.top === undefined ? 5 : numberFlag(flags.top, 'top');
  for (const key of ['only', 'skip']) {
    for (const id of list(scanOpts[key]) || []) {
      const known = allChecks.some((ch) => ch.id === id) || id in CATEGORIES;
      if (!known) throw Object.assign(new Error(`--${key}: no check or category called "${id}". Categories: ${Object.keys(CATEGORIES).join(', ')}. Run golive checks to see every check id.`), { code: 'USAGE' });
    }
  }
  if (command === 'scan' && !targetOf()) {
    console.log(helpText());
    return 0;
  }

  switch (command) {
    case 'scan':
    case 'roast': {
      const target = requireTarget(targetOf());
      const report = await scan(target, scanOpts);
      if (flags.json) console.log(JSON.stringify(report, null, 2));
      else if (flags.md) console.log(renderMarkdown(report, { top: flags.top === undefined ? 8 : top }));
      else if (flags.roast || command === 'roast') console.log(renderRoast(report));
      else console.log(renderReport(report, { all: flags.all, top, hints: !flags['no-hints'] }));
      if (flags.out) {
        fs.writeFileSync(flags.out, flags.out.endsWith('.md') ? renderMarkdown(report) : JSON.stringify(report, null, 2));
      }
      return exitCode(report, flags, config);
    }

    case 'vs': {
      const a = requireTarget(pos[0]);
      const b = requireTarget(pos[1]);
      const [ra, rb] = await Promise.all([scan(a, scanOpts), scan(b, { ...scanOpts, onProgress: () => {} })]);
      if (flags.json) console.log(JSON.stringify({ a: ra, b: rb }, null, 2));
      else console.log(renderVersus(ra, rb));
      return 0;
    }

    case 'card': {
      const target = requireTarget(targetOf());
      const report = await scan(target, scanOpts);
      let svg;
      if (flags.vs) {
        const other = await scan(flags.vs, { ...scanOpts, onProgress: () => {} });
        svg = versusCard(report, other);
      } else svg = launchCard(report, { roast: flags.roast });
      const out = flags.out || (flags.png ? 'golive-card.png' : 'golive-card.svg');
      if (out.endsWith('.png') || flags.png) {
        const file = out.endsWith('.png') ? out : out.replace(/\.svg$/, '') + '.png';
        await svgToPng(svg, file);
        console.log(`\n  ${c.lime('✓')} Launch Card saved to ${c.paper(file)}  ${c.muted('post it when you ship')}\n`);
      } else {
        fs.writeFileSync(out, svg);
        console.log(`\n  ${c.lime('✓')} Launch Card saved to ${c.paper(out)}  ${c.muted('add --png for a PNG (uses your Chrome or Edge)')}\n`);
      }
      return 0;
    }

    case 'badge': {
      const target = requireTarget(targetOf());
      const report = await scan(target, scanOpts);
      if (flags.shields) {
        const out = flags.out || 'golive-badge.json';
        fs.writeFileSync(out, JSON.stringify(shieldsEndpoint(report), null, 2) + '\n');
        console.log(`\n  ${c.lime('✓')} shields.io endpoint JSON saved to ${c.paper(out)}\n`);
      } else {
        const out = flags.out || 'golive-badge.svg';
        fs.writeFileSync(out, badge(report));
        console.log(`\n  ${c.lime('✓')} Badge saved to ${c.paper(out)}\n  ${c.muted('Markdown:')} ${c.paper(`[![golive](${out})](https://github.com/aijacob/golive)`)}\n`);
      }
      return 0;
    }

    case 'kit': {
      const target = requireTarget(targetOf());
      const report = await scan(target, scanOpts);
      let domain;
      if (flags.domain) {
        try {
          domain = new URL(normalizeUrl(flags.domain)).origin;
        } catch {
          throw Object.assign(new Error(`--domain "${flags.domain}" is not a valid address`), { code: 'USAGE' });
        }
      }
      const kit = buildKit(report, { domain });
      const outDir = flags.out || 'golive-kit';
      const clashes = existingKitFiles(kit, outDir);
      if (clashes.length && !flags.force) {
        throw Object.assign(new Error(`these files already exist in ${outDir}: ${clashes.slice(0, 5).join(', ')}${clashes.length > 5 ? '…' : ''}. Choose another --out, or add --force to overwrite them.`), { code: 'USAGE' });
      }
      const dir = writeKit(kit, outDir);
      if (flags.png) {
        try {
          const svg = kit.files.find((f) => f.file === 'og-image.svg').content;
          await svgToPng(svg, path.join(dir, 'og-image.png'), { scale: 1 });
        } catch (err) {
          console.error(`  ${c.amber('!')} ${err.message}`);
        }
      }
      console.log(header('launch kit'));
      for (const f of kit.files) console.log(`  ${f.needed ? c.lime('●') : c.faint('○')} ${c.paper(f.file.padEnd(28))} ${c.muted(f.needed ? 'fixes a finding' : 'nice to have')}`);
      console.log(`\n  ${c.lime('✓')} ${kit.files.length} files in ${c.paper(path.relative(process.cwd(), dir) || '.')}  ${c.muted('read GOLIVE_KIT.md inside for where each one goes')}\n`);
      return 0;
    }

    case 'fix': {
      const target = requireTarget(targetOf());
      const report = await scan(target, scanOpts);
      const file = writeFixPlan(report, flags.out || 'GOLIVE_FIXES.md');
      const n = report.priorities.length;
      console.log(`\n  ${c.lime('✓')} ${n} fix${n === 1 ? '' : 'es'} written to ${c.paper(file)}${n > 1 ? ', most expensive first' : ''}`);
      if (flags.claude) {
        console.log(`  ${c.muted('Opening Claude Code with the plan. You approve every edit.')}\n`);
        const ok = await launchClaude(file);
        const run = `claude "Read ${file} and fix the issues in order."`;
        if (ok === 'no-tty') console.log(`  ${c.amber('!')} Not an interactive terminal, so golive did not open Claude Code. Run: ${run}`);
        else if (ok !== true) console.log(`  ${c.amber('!')} Could not start \`claude\`. Install Claude Code, then run: ${run}`);
      } else {
        console.log(`  ${c.muted('Hand it to your agent:')} ${c.paper(`claude "Read ${file} and fix the issues in order."`)}  ${c.muted('or run')} ${c.paper(`${cmdName()} fix ${report.input} --claude`)}\n`);
      }
      return 0;
    }

    case 'watch': {
      const target = requireTarget(targetOf());
      const file = flags.baseline || baselinePath(target);
      const prev = loadBaseline(file);
      let report;
      try {
        report = await scan(target, scanOpts);
      } catch (err) {
        // The site being unreachable is the biggest regression of all: report it and notify.
        if (!prev || err.code === 'USAGE') throw err;
        if (flags.json) console.log(JSON.stringify({ previous: prev.score, current: null, error: err.message }, null, 2));
        else console.error(`\n  ${c.red('✗')} ${err.message}\n`);
        if (flags.webhook) {
          const sent = await notifyText(flags.webhook, `golive: ${prev.target} is down or unreadable (was ${prev.score}/100): ${err.message.split('\n')[0]}`);
          if (!sent) console.error(`  ${c.amber('!')} the webhook did not accept the message; check the URL`);
        }
        return flags['no-fail'] ? 0 : 1;
      }
      if (!prev || flags.update) {
        saveBaseline(file, report);
        if (flags.json) console.log(JSON.stringify({ baselineSaved: file, current: report.score, verdict: report.verdict }, null, 2));
        else console.log(`\n  ${c.lime('✓')} Baseline saved to ${c.paper(file)} at ${report.score}/100. Run ${c.paper(`${cmdName()} watch ${target}`)} again to catch regressions.\n`);
        return 0;
      }
      const d = diff(prev, report);
      if (flags.json) console.log(JSON.stringify({ previous: prev.score, current: report.score, ...d }, null, 2));
      else console.log(renderWatch(prev, report, d));
      if (flags.webhook && (d.regressions.length || flags['always-notify'])) {
        const sent = await notify(flags.webhook, prev, report, d);
        if (!sent) console.error(`  ${c.amber('!')} the webhook did not accept the message; check the URL`);
      }
      if (!d.regressions.length) saveBaseline(file, report);
      return d.regressions.length && !flags['no-fail'] ? 1 : 0;
    }

    case 'gate': {
      const payload = await readStdinJson();
      let target = pos[0] || config.url || 'http://localhost:3000';
      if (payload.cwd && /^\.{1,2}[\\/]/.test(target)) target = path.resolve(payload.cwd, target);
      const res = await gate(target, { minScore: Number(flags['min-score'] || config.minScore || 0), scanOptions: { ...scanOpts, onProgress: undefined }, payload });
      if (res.block) process.stdout.write(JSON.stringify({ decision: 'block', reason: res.reason }) + '\n');
      else if (res.note) process.stderr.write(res.note + '\n');
      return 0;
    }

    case 'mcp': {
      const cfg = loadConfig(flags);
      startMcp({ defaults: { profile: cfg.profile, only: cfg.only, skip: cfg.skip, timeout: cfg.timeout, maxLinks: cfg.maxLinks, userAgent: cfg.userAgent, plugins: cfg.plugins } });
      return new Promise(() => {}); // keep running until the client closes stdin
    }

    case 'init': {
      if (flags.profile) resolveProfile(flags.profile);
      const res = runInit({ url: pos[0] || flags.url, profile: flags.profile, minScore: Number(flags['min-score'] || 70), hook: flags.hook });
      console.log(header('init'));
      for (const w of res.written) console.log(`  ${c.lime('+')} ${c.paper(w)}`);
      for (const s of res.skipped) console.log(`  ${c.faint('=')} ${c.muted(s + ' (already exists)')}`);
      if (!flags.hook) console.log(`\n  ${c.muted('Want Claude Code to stop saying "done" while the site is NO-GO?')} ${c.paper('golive init --hook')}`);
      console.log('');
      return 0;
    }

    case 'checks': {
      console.log(header(`${allChecks.length} checks`));
      for (const [key, cat] of Object.entries(CATEGORIES)) {
        console.log(`  ${c.bold(c.paper(cat.label))} ${c.muted(`(${key}) · weight ${cat.weight}`)}`);
        for (const ch of allChecks.filter((x) => x.category === key)) {
          const prof = ch.profiles ? c.sky(` [${ch.profiles.join(', ')}]`) : '';
          console.log(`    ${c.faint(ch.id.padEnd(20))} ${c.paper(ch.title)} ${c.muted(`· ${ch.severity}`)}${prof}`);
        }
        console.log('');
      }
      return 0;
    }

    default:
      console.log(helpText());
      return 1;
  }
}

function numberFlag(v, name) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error(`--${name} must be a positive number, got "${v}"`), { code: 'USAGE' });
  return n;
}

function exitCode(report, flags, config) {
  const min = numberFlag(flags['min-score'] ?? config.minScore ?? 0, 'min-score');
  if (min && report.score < min) return 1;
  if (flags.strict && report.verdict === 'NO-GO') return 1;
  return 0;
}

export function helpText() {
  const g = cmdName();
  const cmd = (a, b) => `    ${c.paper(a.padEnd(g.length + 32))}${c.muted(b)}`;
  return `${header()}
  ${c.bold(c.paper('Usage'))}  ${g} <url | folder> [options]

  ${c.bold(c.paper('Commands'))}
${cmd(g + ' <target>', 'score a site or build folder, go / no-go')}
${cmd(g + ' roast <target>', 'the same scan, delivered with heat')}
${cmd(g + ' vs <yours> <theirs>', 'head-to-head with a competitor')}
${cmd(g + ' card <target>', 'shareable 1200x630 Launch Card (--roast, --vs, --png)')}
${cmd(g + ' badge <target>', 'README badge SVG (--shields for endpoint JSON)')}
${cmd(g + ' kit <target>', 'generate robots, sitemap, llms.txt, OG image, 404, privacy draft')}
${cmd(g + ' fix <target>', 'write GOLIVE_FIXES.md for a coding agent (--claude to open Claude Code)')}
${cmd(g + ' watch <target>', 'compare against a baseline, flag regressions (--webhook)')}
${cmd(g + ' gate [target]', 'Claude Code Stop hook: block "done" while NO-GO')}
${cmd(g + ' mcp', 'run as an MCP server (stdio)')}
${cmd(g + ' init [url]', 'config + GitHub workflow (--hook adds the Claude Code hook)')}
${cmd(g + ' checks', 'list every check')}

  ${c.bold(c.paper('Options'))}
${cmd('--profile <name>', 'default | saas | ecommerce | portfolio | gcc')}
${cmd('--all', 'show every finding, including passes')}
${cmd('--json / --md', 'machine-readable output')}
${cmd('--min-score <n>', 'exit 1 below this score (CI)')}
${cmd('--strict', 'exit 1 on NO-GO')}
${cmd('--only / --skip <ids>', 'comma-separated check ids or categories')}
${cmd('--max-links <n>', 'internal links to verify (default 25)')}
${cmd('--timeout <ms>', 'per-request timeout (default 10000)')}
${cmd('--user-agent <ua>', 'custom User-Agent (for allow-listing in a firewall)')}
${cmd('--quiet', 'no progress spinner')}
${cmd('--no-color', 'plain output')}

  ${c.bold(c.paper('Examples'))}
    ${g} acme.com
    ${g} ./dist --profile saas --min-score 80
    ${g} vs acme.com competitor.com
    ${g} card acme.com --png
`;
}
