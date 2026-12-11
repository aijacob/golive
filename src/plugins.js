// Plugins: any command that prints JSON findings can join the score.
// Config: { "plugins": [{ "name": "preflight", "run": "npx -y github:aijacob/preflight . --format json --fail-on none", "category": "security" }] }
import { exec } from 'node:child_process';
import { CATEGORIES } from './model.js';

const SEV_MAP = {
  critical: 'critical', blocker: 'critical', error: 'high', high: 'high', major: 'high',
  medium: 'medium', moderate: 'medium', warning: 'medium', warn: 'medium',
  low: 'low', minor: 'low', info: 'low', note: 'low', notice: 'low', suggestion: 'low',
};

export async function runPlugins(plugins = [], { url, target, cwd = process.cwd(), onProgress } = {}) {
  const results = [];
  const extraCategories = {};
  for (const p of plugins) {
    if (!p || !p.name || !p.run) continue;
    const category = p.category && CATEGORIES[p.category] ? p.category : `plugin:${p.name}`;
    if (!CATEGORIES[category]) extraCategories[category] = { label: p.label || p.name, weight: p.weight ?? 10 };
    onProgress?.(p.name);
    const cmd = p.run.replaceAll('{url}', shellQuote(url)).replaceAll('{target}', shellQuote(target));
    const { stdout, error } = await sh(cmd, { cwd, timeout: (p.timeout || 120) * 1000, env: { ...process.env, GOLIVE_URL: url, GOLIVE_TARGET: target } });
    let data = null;
    try {
      data = extractJson(stdout);
    } catch {
      results.push({
        id: `${p.name}:run`, category, title: `${p.name} ran`, severity: 'low', stake: 'reach', status: 'skip',
        detail: error ? `failed: ${String(error).slice(0, 160)}` : 'output was not JSON', fix: `Check that \`${p.run}\` prints JSON.`, plugin: p.name,
      });
      continue;
    }
    try {
      results.push(...normalize(data, p.name, category));
    } catch (err) {
      results.push({
        id: `${p.name}:run`, category, title: `${p.name} ran`, severity: 'low', stake: 'reach', status: 'skip',
        detail: `unexpected output shape: ${err.message}`, fix: 'See docs/plugins.md for the accepted shapes.', plugin: p.name,
      });
    }
  }
  return { results, extraCategories };
}

export function normalize(data, name, category) {
  let list = Array.isArray(data) ? data : data && (data.checks || data.findings || data.issues || data.results);
  if (!Array.isArray(list)) list = [];
  const out = list.filter((f) => f && typeof f === 'object').map((f, i) => {
    const sev = SEV_MAP[String(f.severity || f.level || f.priority || f.type || 'medium').toLowerCase()] || 'medium';
    let status = String(f.status || '').toLowerCase();
    if (!['pass', 'warn', 'fail', 'skip'].includes(status)) {
      if (f.passed === true || f.ok === true) status = 'pass';
      else if (sev === 'low') status = 'warn';
      else status = 'fail';
    }
    return {
      id: `${name}:${f.id || f.rule || f.ruleId || f.code || i + 1}`,
      category,
      title: f.title || f.message || f.name || f.rule || 'finding',
      severity: sev,
      stake: f.stake || (category === 'security' ? 'security' : 'reach'),
      status,
      detail: f.detail || f.description || f.location || (f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : ''),
      fix: f.fix || f.remediation || f.suggestion || '',
      risk: f.risk || f.impact || '',
      plugin: name,
    };
  });
  // A plugin that only reports a 0-100 score becomes one synthetic check.
  if (!out.length && data && typeof data.score === 'number') {
    const s = data.score;
    out.push({
      id: `${name}:score`, category, title: `${name} score`, severity: 'high', stake: 'reach',
      status: s >= 85 ? 'pass' : s >= 60 ? 'warn' : 'fail', detail: `${s}/100`, fix: data.fix || `Run ${name} for details.`, risk: '', plugin: name,
    });
  }
  return out;
}

// Accept banners before the JSON (even ones containing [ or {): try each candidate start, then the last line.
function extractJson(s = '') {
  const text = String(s).trim();
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{' && text[i] !== '[') continue;
    if (i > 0 && text[i - 1] !== '\n' && i !== text.search(/[[{]/)) continue;
    try {
      return JSON.parse(text.slice(i));
    } catch { /* try the next start */ }
  }
  const last = text.split('\n').pop();
  return JSON.parse(last);
}

function shellQuote(s = '') {
  if (process.platform === 'win32') {
    // cmd.exe has no way to escape a double quote inside quotes. URLs and Windows paths never contain one, so drop it,
    // and double trailing backslashes so they cannot escape the closing quote.
    const v = String(s).replace(/"/g, '');
    let end = v.length;
    while (end > 0 && v[end - 1] === '\\') end--;
    return `"${v}${v.slice(end)}"`;
  }
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

function sh(cmd, opts) {
  return new Promise((resolve) => {
    exec(cmd, { ...opts, maxBuffer: 20 * 1024 * 1024 }, (error, stdout) => resolve({ stdout: stdout || '', error: error && error.message }));
  });
}
