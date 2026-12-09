// golive mcp: a zero-dependency MCP server over stdio (newline-delimited JSON-RPC 2.0).
// Lets Claude Code, Claude Desktop, Cursor and other MCP clients call golive while they build.
import readline from 'node:readline';
import { scan } from '../scan.js';
import { VERSION } from '../version.js';
import { roastLines, closer } from '../render/roast.js';
import { compare } from '../render/versus.js';
import { fixPlan } from './fix.js';

const TOOLS = [
  {
    name: 'golive_scan',
    description: 'Scan a website URL or a local build folder for launch readiness. Returns a 0-100 score, a GO / CAUTION / NO-GO verdict, category scores, and findings ranked by what they cost, each with a concrete fix.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'URL (https://example.com), bare domain, localhost URL, or path to a folder with index.html' },
        profile: { type: 'string', enum: ['default', 'saas', 'ecommerce', 'portfolio', 'gcc'], description: 'Which launch profile to score against' },
        all: { type: 'boolean', description: 'Include passing and skipped checks too' },
      },
      required: ['target'],
    },
  },
  {
    name: 'golive_fix_plan',
    description: 'Scan a target and return a step-by-step fix plan (markdown) ordered by impact, written for a coding agent to work through.',
    inputSchema: {
      type: 'object',
      properties: { target: { type: 'string' }, profile: { type: 'string' } },
      required: ['target'],
    },
  },
  {
    name: 'golive_compare',
    description: 'Compare two sites (for example yours vs a competitor) category by category and list what one has that the other is missing.',
    inputSchema: {
      type: 'object',
      properties: { a: { type: 'string' }, b: { type: 'string' }, profile: { type: 'string' } },
      required: ['a', 'b'],
    },
  },
  {
    name: 'golive_roast',
    description: 'Return a short, funny but accurate roast of a site based on its worst launch problems.',
    inputSchema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
  },
];

function summarize(report, all = false) {
  return {
    target: report.target,
    url: report.url,
    score: report.score,
    grade: report.grade,
    verdict: report.verdict,
    categories: Object.fromEntries(report.categories.map((c) => [c.label, c.score])),
    detected: report.detected,
    fixFirst: report.priorities.map((p) => ({ id: p.id, title: p.title, status: p.status, severity: p.severity, found: p.detail, why: p.risk, fix: p.fix })),
    ...(all ? { passed: report.results.filter((r) => r.status === 'pass').map((r) => ({ id: r.id, title: r.title, detail: r.detail })) } : {}),
  };
}

let DEFAULTS = {};

async function callTool(name, args = {}) {
  const opts = { ...DEFAULTS, profile: args.profile || DEFAULTS.profile || 'default' };
  const profile = opts.profile;
  if (name === 'golive_scan') return summarize(await scan(args.target, opts), args.all);
  if (name === 'golive_fix_plan') return fixPlan(await scan(args.target, opts));
  if (name === 'golive_roast') {
    const r = await scan(args.target, opts);
    return { score: r.score, verdict: r.verdict, roast: roastLines(r, 5), closer: closer(r.score) };
  }
  if (name === 'golive_compare') {
    const [a, b] = await Promise.all([scan(args.a, opts), scan(args.b, { ...opts, profile })]);
    const cmp = compare(a, b);
    return {
      a: { target: a.target, score: a.score, verdict: a.verdict },
      b: { target: b.target, score: b.score, verdict: b.verdict },
      winner: cmp.winner ? (cmp.winner === 'a' ? a.target : b.target) : 'tie',
      categories: cmp.rows,
      aHasBMissing: cmp.aOnly.map((x) => x.title),
      bHasAMissing: cmp.bOnly.map((x) => x.title),
    };
  }
  throw Object.assign(new Error(`unknown tool ${name}`), { code: -32602 });
}

export function startMcp({ input = process.stdin, output = process.stdout, defaults = {} } = {}) {
  DEFAULTS = Object.fromEntries(Object.entries(defaults).filter(([, v]) => v !== undefined));
  const send = (msg) => output.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send({ id: null, error: { code: -32700, message: 'parse error' } });
      return;
    }
    const { id, method, params = {} } = msg;
    if (id === undefined) return; // notifications (initialized, cancelled) need no reply
    try {
      if (method === 'initialize') {
        send({
          id,
          result: {
            protocolVersion: params.protocolVersion || '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'golive', version: VERSION },
            instructions: 'Use golive_scan before telling the user a site is ready to launch. Fix items in fixFirst order.',
          },
        });
      } else if (method === 'ping') {
        send({ id, result: {} });
      } else if (method === 'tools/list') {
        send({ id, result: { tools: TOOLS } });
      } else if (method === 'tools/call') {
        try {
          const data = await callTool(params.name, params.arguments);
          send({ id, result: { content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] } });
        } catch (err) {
          if (err.code === -32602) throw err;
          send({ id, result: { isError: true, content: [{ type: 'text', text: `golive failed: ${err.message}` }] } });
        }
      } else {
        send({ id, error: { code: -32601, message: `method not found: ${method}` } });
      }
    } catch (err) {
      send({ id, error: { code: err.code || -32603, message: err.message } });
    }
  });
  return rl;
}
