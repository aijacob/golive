// golive watch: compare a fresh scan against a saved baseline and flag what broke.
import fs from 'node:fs';
import path from 'node:path';
import { c } from '../ansi.js';
import { header } from '../render/terminal.js';

const RANK = { pass: 2, warn: 1, fail: 0 };

export function loadBaseline(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function saveBaseline(file, report) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const slim = {
    target: report.target,
    url: report.url,
    profile: report.profile,
    scannedAt: report.scannedAt,
    score: report.score,
    grade: report.grade,
    verdict: report.verdict,
    results: report.results.map(({ id, title, status, severity, detail }) => ({ id, title, status, severity, detail })),
  };
  fs.writeFileSync(file, JSON.stringify(slim, null, 2) + '\n');
}

export function diff(prev, next) {
  const before = new Map(prev.results.map((r) => [r.id, r]));
  const regressions = [];
  const fixed = [];
  for (const r of next.results) {
    const b = before.get(r.id);
    if (!b || r.status === 'skip' || b.status === 'skip') continue;
    if (RANK[r.status] < RANK[b.status]) regressions.push({ ...r, was: b.status });
    else if (RANK[r.status] > RANK[b.status]) fixed.push({ ...r, was: b.status });
  }
  return { delta: next.score - prev.score, regressions, fixed };
}

export function renderWatch(prev, next, d) {
  const out = [header('watch')];
  const arrow = d.delta > 0 ? c.lime(`▲ ${d.delta}`) : d.delta < 0 ? c.red(`▼ ${Math.abs(d.delta)}`) : c.muted('no change');
  out.push(`  ${c.bold(c.paper(next.target))}  ${c.muted(`${prev.score} →`)} ${c.bold(c.paper(String(next.score)))}  ${arrow}  ${c.muted(`since ${new Date(prev.scannedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`)}`);
  out.push('');
  if (d.regressions.length) {
    out.push(`  ${c.red(c.bold(`${d.regressions.length} regression${d.regressions.length > 1 ? 's' : ''}`))}`);
    for (const r of d.regressions) out.push(`  ${c.red('✗')} ${c.paper(r.title)} ${c.muted(`(${r.was} → ${r.status})`)}  ${c.muted(r.detail || '')}`);
    out.push('');
  }
  if (d.fixed.length) {
    out.push(`  ${c.lime(c.bold(`${d.fixed.length} fixed`))}`);
    for (const r of d.fixed) out.push(`  ${c.lime('✓')} ${c.paper(r.title)} ${c.muted(`(${r.was} → ${r.status})`)}`);
    out.push('');
  }
  if (!d.regressions.length && !d.fixed.length) {
    out.push(`  ${c.lime('Nothing changed. Still holding.')}`);
    out.push('');
  }
  return out.join('\n');
}

export function baselinePath(target) {
  const slug = String(target).replace(/^\.\//, '').replace(/[^a-z0-9.-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'site';
  return path.join('.golive', `${slug}.json`);
}

export function webhookPayload(webhook, text) {
  // Discord wants `content`; Slack, Microsoft Teams workflows and most others accept `text`.
  return /discord(app)?\.com\/api\/webhooks/i.test(webhook) ? { content: text } : { text };
}

export async function notify(webhook, prev, next, d) {
  const lines = [`golive: ${next.target} ${prev.score} → ${next.score} (${next.verdict})`];
  for (const r of d.regressions.slice(0, 8)) lines.push(`✗ ${r.title}: ${r.detail || r.status}`);
  return notifyText(webhook, lines.join('\n'));
}

export async function notifyText(webhook, text) {
  try {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(webhookPayload(webhook, text)),
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
