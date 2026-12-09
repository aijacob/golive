import { c, padEnd, padStart, cmdName } from '../ansi.js';
import { header, scoreColor, verdictStyle, truncate } from './terminal.js';
import { SEVERITY } from '../model.js';

export function compare(a, b) {
  const keys = [...new Set([...a.categories, ...b.categories].map((x) => x.key))];
  const rows = keys.map((key) => {
    const ca = a.categories.find((x) => x.key === key);
    const cb = b.categories.find((x) => x.key === key);
    return { key, label: (ca || cb).label, a: ca ? ca.score : null, b: cb ? cb.score : null };
  });
  const winner = a.score === b.score ? null : a.score > b.score ? 'a' : 'b';
  // What does the loser lack that the winner has?
  const passIds = (r) => new Set(r.results.filter((x) => x.status === 'pass').map((x) => x.id));
  const aPass = passIds(a);
  const bPass = passIds(b);
  const aOnly = a.results.filter((x) => x.status === 'pass' && !bPass.has(x.id) && b.results.some((y) => y.id === x.id && y.status === 'fail'));
  const bOnly = b.results.filter((x) => x.status === 'pass' && !aPass.has(x.id) && a.results.some((y) => y.id === x.id && y.status === 'fail'));
  const bySeverity = (x, y) => (SEVERITY[y.severity] || 0) - (SEVERITY[x.severity] || 0);
  aOnly.sort(bySeverity);
  bOnly.sort(bySeverity);
  return { rows, winner, aOnly, bOnly, margin: Math.abs(a.score - b.score) };
}

export function renderVersus(a, b) {
  const cmp = compare(a, b);
  const out = [header('versus')];
  const nameW = 26;
  const sa = verdictStyle(a.verdict);
  const sb = verdictStyle(b.verdict);
  out.push(`  ${padEnd(c.bold(c.paper(truncate(a.target, nameW))), nameW)}   ${c.muted('vs')}   ${c.bold(c.paper(truncate(b.target, nameW)))}`);
  out.push('');
  out.push(`  ${padEnd(`${sa.color(c.bold(String(a.score)))} ${sa.pill(` ${a.verdict} `)} ${c.muted(a.grade)}`, nameW)}        ${sb.color(c.bold(String(b.score)))} ${sb.pill(` ${b.verdict} `)} ${c.muted(b.grade)}`);
  out.push('');
  const labelW = Math.max(...cmp.rows.map((r) => r.label.length)) + 2;
  for (const r of cmp.rows) {
    const av = r.a == null ? c.faint(' –') : scoreColor(r.a)(padStart(String(r.a), 3));
    const bv = r.b == null ? c.faint(' –') : scoreColor(r.b)(padStart(String(r.b), 3));
    let arrow = c.faint('  =  ');
    if (r.a != null && r.b != null && r.a !== r.b) arrow = r.a > r.b ? c.lime(' ◀━━ ') : c.lime(' ━━▶ ');
    out.push(`  ${padEnd(c.paper(r.label), labelW)} ${av} ${arrow} ${bv}`);
  }
  out.push('');
  if (cmp.winner) {
    const w = cmp.winner === 'a' ? a : b;
    out.push(`  ${c.lime('▲')} ${c.bold(c.paper(w.target))} ${c.muted(`wins by ${cmp.margin} point${cmp.margin === 1 ? '' : 's'}`)}`);
  } else {
    out.push(`  ${c.muted('Dead heat.')}`);
  }
  const showEdge = (who, list, other) => {
    if (!list.length) return;
    out.push('');
    out.push(`  ${c.muted('Where')} ${c.paper(who.target)} ${c.muted('beats')} ${c.paper(other.target)}${c.muted(':')}`);
    for (const x of list.slice(0, 5)) out.push(`    ${c.lime('+')} ${c.paper(x.title)}`);
  };
  showEdge(a, cmp.aOnly, b);
  showEdge(b, cmp.bOnly, a);
  out.push('');
  out.push(`  ${c.muted('Share it:')} ${c.paper(`${cmdName()} card ${a.input} --vs ${b.input}`)}`);
  out.push('');
  return out.join('\n');
}
