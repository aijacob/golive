// golive fix: turn findings into a prompt file a coding agent can work through in order.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { cmdName } from '../ansi.js';

export function fixPlan(report) {
  const items = report.priorities;
  const out = [];
  out.push(`# golive fix plan for ${report.target}`);
  out.push('');
  out.push(`Score ${report.score}/100 (${report.verdict}, grade ${report.grade}). ${items.length} item(s), most expensive first.`);
  out.push('');
  out.push('## Instructions for the coding agent');
  out.push('');
  out.push('Work through the items below in order. For each one:');
  out.push('1. Find where it lives in this codebase (templates, layout, framework config, server or host config).');
  out.push('2. Make the smallest change that fixes it. Do not refactor unrelated code.');
  out.push('3. If the fix belongs outside the repo (DNS, hosting dashboard, rotating a leaked key), do not guess: list it under "Needs a human" at the end.');
  out.push('4. Never invent legal text, prices or claims. Leave [brackets] for the owner to fill.');
  out.push(`5. When done, run \`${cmdName({ yes: true })} ${report.input}\` again and report the new score.`);
  out.push('');
  items.forEach((p, i) => {
    out.push(`## ${i + 1}. ${p.title} (${p.severity}, ${p.status})`);
    out.push('');
    if (p.detail) out.push(`- **Found:** ${p.detail}`);
    if (p.risk) out.push(`- **Why it matters:** ${p.risk}`);
    if (p.fix) out.push(`- **Fix:** ${p.fix}`);
    out.push(`- **Check id:** \`${p.id}\``);
    out.push('');
  });
  out.push('## Needs a human');
  out.push('');
  out.push('- [agent: list anything you could not fix from the codebase here]');
  out.push('');
  return out.join('\n');
}

export function writeFixPlan(report, file = 'GOLIVE_FIXES.md') {
  fs.writeFileSync(file, fixPlan(report));
  return file;
}

// Opens an interactive Claude Code session seeded with the plan, so every edit is still approved by you.
export function launchClaude(file) {
  const prompt = `Read ${file} and fix the issues it lists, in order. Follow the instructions at the top of the file.`;
  const win = process.platform === 'win32';
  // Interactive sessions only: in CI or a pipe there is nobody to approve the edits.
  if (!process.stdin.isTTY || !process.stdout.isTTY) return Promise.resolve('no-tty');
  const found = spawnSync(win ? 'where' : 'sh', win ? ['claude'] : ['-c', 'command -v claude'], { stdio: 'ignore' });
  if (found.status !== 0) return Promise.resolve('missing');
  return new Promise((resolve) => {
    const child = spawn('claude', [win ? `"${prompt.replace(/"/g, '')}"` : prompt], { stdio: 'inherit', shell: win });
    child.on('error', () => resolve('missing'));
    child.on('exit', () => resolve(true));
  });
}
