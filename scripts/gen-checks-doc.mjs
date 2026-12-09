// Regenerates docs/checks.md from the check definitions: node scripts/gen-checks-doc.mjs
import fs from 'node:fs';
import { allChecks } from '../src/checks/index.js';
import { CATEGORIES, SEVERITY, STAKES } from '../src/model.js';
import { PROFILES } from '../src/checks/profiles.js';

const esc = (s) => String(s).replace(/\|/g, '\\|');
const out = [];
out.push('# Checks');
out.push('');
out.push(`golive ships ${allChecks.length} checks. This page is generated from the source (\`node scripts/gen-checks-doc.mjs\`), so it is always in sync.`);
out.push('');
out.push('## Scoring');
out.push('');
out.push('- Each check is **pass** (full points), **warn** (half) or **fail** (none). Skipped checks do not count.');
out.push(`- Checks are weighted by severity: ${Object.entries(SEVERITY).map(([k, v]) => `${k} ${v}`).join(', ')}.`);
out.push('- Each category gets a 0-100 score; the overall score is the weighted average of the categories that ran.');
out.push('- Any **critical** failure caps the overall score at 59 (lower with more criticals) and forces a NO-GO.');
out.push('- **GO** is 85+ with no critical failure, **CAUTION** is 65-84, **NO-GO** is below 65.');
out.push(`- "Fix first" ranks problems by severity x stake x status. Stakes: ${Object.entries(STAKES).map(([k, v]) => `${v.label} (${k}, x${v.mult})`).join(', ')}.`);
out.push('');
out.push('Profiles change category weights and some severities:');
out.push('');
out.push('| Profile | Weight changes | Severity changes |');
out.push('|---|---|---|');
for (const [k, p] of Object.entries(PROFILES)) {
  out.push(`| \`${k}\` | ${Object.entries(p.weights).map(([c, w]) => `${CATEGORIES[c].label} ${w}`).join(', ') || '-'} | ${Object.entries(p.severity).map(([id, s]) => `\`${id}\` ${s}`).join(', ') || '-'} |`);
}
out.push('');
for (const [key, cat] of Object.entries(CATEGORIES)) {
  out.push(`## ${cat.label} (weight ${cat.weight})`);
  out.push('');
  out.push('| ID | Check | Severity | Why it matters | Fix |');
  out.push('|---|---|---|---|---|');
  for (const c of allChecks.filter((x) => x.category === key)) {
    const title = c.profiles ? `${c.title} *(profile: ${c.profiles.join(', ')})*` : c.title;
    out.push(`| \`${c.id}\` | ${esc(title)} | ${c.severity} | ${esc(c.risk)} | ${esc(c.fix)} |`);
  }
  out.push('');
}
out.push('Skip any check with `--skip <id>` or `"skip": ["<id>"]` in `golive.config.json`.');
fs.writeFileSync(new URL('../docs/checks.md', import.meta.url), out.join('\n') + '\n');
console.log(`docs/checks.md: ${allChecks.length} checks`);
