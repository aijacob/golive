// golive gate: a Claude Code Stop hook. If the local site is NO-GO, Claude is told to keep working.
import { scan } from '../scan.js';

export async function readStdinJson() {
  if (process.stdin.isTTY) return {};
  const chunks = [];
  const timeout = new Promise((r) => setTimeout(r, 1500, null));
  const read = (async () => {
    for await (const chunk of process.stdin) chunks.push(chunk);
    return true;
  })();
  await Promise.race([read, timeout]);
  // Do not keep the process alive waiting for a stdin that never closes.
  process.stdin.destroy();
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

/**
 * Returns { block: boolean, reason?: string, report? }.
 * Never blocks when the target is unreachable (dev server not running) or when
 * Claude is already continuing because of this hook, so it cannot loop forever.
 */
export async function gate(target, { minScore = 0, profile = 'default', scanOptions = {}, payload = {} } = {}) {
  if (payload.stop_hook_active) return { block: false, note: 'stop hook already active' };
  let report;
  try {
    report = await scan(target, { profile, timeout: 6000, ...scanOptions, maxLinks: Math.min(10, scanOptions.maxLinks ?? 10) });
  } catch (err) {
    return { block: false, note: `golive gate skipped: ${err.message}` };
  }
  const failsGate = report.verdict === 'NO-GO' || report.score < minScore;
  if (!failsGate) return { block: false, report };
  const top = report.priorities.slice(0, 5).map((p, i) => `${i + 1}. ${p.title}: ${p.detail}. Fix: ${p.fix}`).join('\n');
  const reason = `golive says ${report.target} is ${report.verdict} (score ${report.score}/100${minScore ? `, gate is ${minScore}` : ''}). Before you finish, fix these, then stop again so golive can re-check:\n${top}`;
  return { block: true, reason, report };
}
