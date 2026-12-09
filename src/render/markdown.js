const ICON = { pass: '✅', warn: '⚠️', fail: '❌', skip: '➖' };
const VERDICT = { GO: '🟢 GO', CAUTION: '🟡 CAUTION', 'NO-GO': '🔴 NO-GO' };

export function renderMarkdown(report, { top = 8, previous = null } = {}) {
  const lines = [];
  lines.push('<!-- golive-report -->');
  let delta = '';
  if (previous && typeof previous.score === 'number') {
    const d = report.score - previous.score;
    delta = d === 0 ? ' (no change)' : d > 0 ? ` (▲ ${d})` : ` (▼ ${Math.abs(d)})`;
  }
  lines.push(`### golive: **${report.score}/100** · ${VERDICT[report.verdict]} · grade ${report.grade}${delta}`);
  lines.push('');
  lines.push(`\`${report.target}\` · ${report.profile} profile · ${report.counts.fail} failed, ${report.counts.warn} warning${report.counts.warn === 1 ? '' : 's'}, ${report.counts.pass} passed`);
  lines.push('');
  lines.push('| Category | Score |');
  lines.push('|---|---:|');
  for (const c of report.categories) lines.push(`| ${c.label} | ${c.score} |`);
  lines.push('');
  if (report.priorities.length) {
    lines.push('**Fix first** (ranked by what it costs you)');
    lines.push('');
    report.priorities.slice(0, top).forEach((p, i) => {
      lines.push(`${i + 1}. ${ICON[p.status]} **${p.title}** · ${p.severity} · ${p.stakeLabel}  `);
      if (p.detail) lines.push(`   ${escapeMd(p.detail)}  `);
      if (p.fix) lines.push(`   → ${p.fix}`);
    });
    if (report.priorities.length > top) {
      lines.push('');
      lines.push(`<details><summary>${report.priorities.length - top} more</summary>`);
      lines.push('');
      for (const p of report.priorities.slice(top)) lines.push(`- ${ICON[p.status]} **${p.title}**: ${escapeMd(p.detail)}`);
      lines.push('');
      lines.push('</details>');
    }
  } else {
    lines.push('Nothing to fix. Ship it.');
  }
  for (const note of report.notes || []) lines.push(`> Note: ${escapeMd(note)}`);
  lines.push('');
  lines.push(`<sub>Scanned by [golive](https://github.com/aijacob/golive) v${report.version}. Don't launch. golive.</sub>`);
  return lines.join('\n');
}

function escapeMd(s = '') {
  return String(s).replace(/\|/g, '\\|').replace(/</g, '&lt;');
}
