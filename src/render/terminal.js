import { c, padEnd, padStart, cmdName } from '../ansi.js';
import { bigNumber } from './bigdigits.js';
import { VERSION } from '../version.js';

const TAGLINE = "Don't launch. golive.";
const W = 76;

export function verdictStyle(verdict) {
  if (verdict === 'GO') return { color: c.lime, pill: c.onLime };
  if (verdict === 'CAUTION') return { color: c.amber, pill: c.onAmber };
  return { color: c.red, pill: c.onRed };
}

export function scoreColor(score) {
  if (score >= 85) return c.lime;
  if (score >= 65) return c.amber;
  return c.red;
}

export function header(sub = '') {
  const left = `${c.lime('●')} ${c.bold(c.paper('golive'))} ${c.faint('v' + VERSION)}`;
  const right = c.muted(sub || TAGLINE);
  const gap = Math.max(2, W - 2 - visible(left) - visible(right));
  return `\n  ${left}${c.faint(' ' + '·'.repeat(gap - 2) + ' ')}${right}\n`;
}

function visible(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, '').length;
}

export function bar(score, width = 22) {
  const filled = Math.round((score / 100) * width);
  return scoreColor(score)('█'.repeat(filled)) + c.faint('░'.repeat(width - filled));
}

const SEV_TAG = {
  critical: (s) => c.red(s),
  high: (s) => c.amber(s),
  medium: (s) => c.paper(s),
  low: (s) => c.muted(s),
};

export function renderReport(report, { all = false, top = 5, hints = true } = {}) {
  const out = [];
  const { color, pill } = verdictStyle(report.verdict);
  out.push(header());
  const checksRun = report.results.filter((r) => r.status !== 'skip').length;
  out.push(`  ${c.bold(c.paper(report.target))}${c.muted(`  ·  ${report.profile} profile  ·  ${checksRun} checks  ·  ${(report.durationMs / 1000).toFixed(1)}s`)}`);
  if (report.title) out.push(`  ${c.muted(truncate(report.title, W - 4))}`);
  out.push('');

  const digits = bigNumber(report.score);
  const verdictLine = [
    `${pill(` ${report.verdict} `)}  ${c.muted('grade')} ${c.bold(color(report.grade))}`,
    verdictSubtitle(report),
    '',
  ];
  digits.forEach((d, i) => out.push(`  ${color(d)}    ${verdictLine[i] || ''}`));
  out.push('');

  const labelW = Math.max(...report.categories.map((cat) => cat.label.length)) + 2;
  for (const cat of report.categories) {
    out.push(`  ${padEnd(c.paper(cat.label), labelW)} ${bar(cat.score)}  ${padStart(scoreColor(cat.score)(String(cat.score)), 3)}${cat.counts.fail ? c.red(`  ${cat.counts.fail} fail`) : ''}`);
  }
  out.push('');

  const items = all ? report.priorities : report.priorities.slice(0, top);
  if (items.length) {
    out.push(`  ${c.bold(c.paper('FIX FIRST'))}  ${c.muted('ranked by what it costs you')}`);
    out.push('');
    items.forEach((p, i) => {
      const mark = p.status === 'fail' ? c.red('✗') : c.amber('!');
      const n = c.muted(padStart(String(i + 1), 2));
      const stake = c.muted(p.stakeLabel);
      const sev = SEV_TAG[p.severity](p.severity.toUpperCase());
      const left = `  ${n}  ${mark}  ${c.bold(c.paper(p.title))}`;
      const right = `${stake}  ${sev}`;
      out.push(`${padEnd(left, W - visible(right))}${right}`);
      if (p.detail) out.push(`        ${c.muted(truncate(p.detail, W - 8))}`);
      if (p.risk) for (const line of wrap(p.risk, W - 8)) out.push(`        ${c.paper(line)}`);
      if (p.fix) {
        const lines = wrap(p.fix, W - 10);
        lines.forEach((line, j) => out.push(`        ${j === 0 ? c.lime('→ ') : '  '}${c.sky(line)}`));
      }
      out.push('');
    });
    if (!all && report.priorities.length > items.length) {
      out.push(`  ${c.muted(`+ ${report.priorities.length - items.length} more. Run with`)} ${c.paper('--all')} ${c.muted('to see everything.')}`);
      out.push('');
    }
  } else if (report.priorities.length) {
    out.push(`  ${c.muted(`${report.priorities.length} item${report.priorities.length === 1 ? '' : 's'} to fix. Run with`)} ${c.paper('--all')} ${c.muted('to list them.')}`);
    out.push('');
  } else {
    out.push(`  ${c.lime('Nothing to fix. Ship it.')}`);
    out.push('');
  }

  if (all) {
    out.push(`  ${c.bold(c.paper('PASSED'))}`);
    for (const r of report.results.filter((x) => x.status === 'pass')) out.push(`  ${c.lime('✓')} ${padEnd(c.paper(r.title), 40)} ${c.muted(truncate(r.detail, 32))}`);
    const skipped = report.results.filter((x) => x.status === 'skip');
    if (skipped.length) {
      out.push('');
      out.push(`  ${c.bold(c.paper('SKIPPED'))}`);
      for (const r of skipped) out.push(`  ${c.faint('–')} ${padEnd(c.muted(r.title), 40)} ${c.faint(truncate(r.detail, 32))}`);
    }
    out.push('');
  }

  const k = report.counts;
  out.push(`  ${c.red(`${k.fail} failed`)} ${c.faint('·')} ${c.amber(`${k.warn} warning${k.warn === 1 ? '' : 's'}`)} ${c.faint('·')} ${c.lime(`${k.pass} passed`)} ${c.faint('·')} ${c.muted(`${k.skip} skipped`)}`);

  if (report.detected.trackers.length) out.push(`  ${c.muted('Detected:')} ${c.paper(report.detected.trackers.join(', '))}`);
  for (const note of report.notes || []) out.push(`  ${c.amber('Note:')} ${c.paper(note)}`);

  if (hints) {
    const t = report.input;
    out.push('');
    const g = cmdName();
    const rows = [[`${g} card ${t}`, 'share your Launch Card'], [`${g} kit ${t}`, 'generate the missing files'], [`${g} fix ${t}`, 'hand the fixes to Claude Code']];
    const w = Math.max(...rows.map(([x]) => x.length)) + 3;
    rows.forEach(([x, why], i) => out.push(`  ${c.muted(i ? '    ' : 'Next')}  ${c.paper(x.padEnd(w))}${c.muted(why)}`));
  }
  out.push('');
  return out.join('\n');
}

export function verdictSubtitle(report) {
  const crit = report.criticalFails.length;
  if (crit) return c.red(`${crit} critical issue${crit > 1 ? 's' : ''} block${crit > 1 ? '' : 's'} launch`);
  if (report.verdict === 'GO') return c.lime('Cleared for launch');
  if (report.verdict === 'CAUTION') return c.amber('Launchable, but fix the top items first');
  return c.red('Not ready. Fix the list below first');
}

export function truncate(s = '', n) {
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function wrap(text = '', width = 70) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > width) {
      if (line) lines.push(line);
      line = w;
    } else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  return lines;
}
