// golive init: config file, GitHub workflow and (optionally) the Claude Code Stop hook.
import fs from 'node:fs';
import path from 'node:path';
import { cmdName } from '../ansi.js';

export function workflowYaml({ url, profile, minScore }) {
  return `name: golive

on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: '17 5 * * *' # daily watch: catches expiring certs and broken pixels

permissions:
  contents: read
  pull-requests: write

jobs:
  golive:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      # Scan a preview URL, your production URL, or a build folder (build it first).
      - uses: aijacob/golive@v0.1.1
        with:
          target: ${url || 'https://yourdomain.com'}
          profile: ${profile || 'default'}
          min-score: ${minScore ?? 70}
          comment: true
`;
}

export function hookConfig(target) {
  // Installed golive runs as is; otherwise the hook fetches it from GitHub with npx.
  const run = cmdName({ yes: true });
  const cmd = target ? `${run} gate ${target}` : `${run} gate`;
  return {
    hooks: {
      Stop: [{ hooks: [{ type: 'command', command: cmd, timeout: 120 }] }],
    },
  };
}

export function runInit({ url, profile = 'default', minScore = 70, hook = false, cwd = process.cwd() } = {}) {
  const written = [];
  const skipped = [];

  const cfgPath = path.join(cwd, 'golive.config.json');
  if (fs.existsSync(cfgPath)) skipped.push('golive.config.json');
  else {
    const cfg = {
      $schema: 'https://raw.githubusercontent.com/aijacob/golive/main/docs/config.schema.json',
      url: url || 'http://localhost:3000',
      profile,
      minScore,
      skip: [],
      plugins: [],
    };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
    written.push('golive.config.json');
  }

  const wfPath = path.join(cwd, '.github', 'workflows', 'golive.yml');
  if (fs.existsSync(wfPath)) skipped.push('.github/workflows/golive.yml');
  else {
    fs.mkdirSync(path.dirname(wfPath), { recursive: true });
    fs.writeFileSync(wfPath, workflowYaml({ url: url && !/localhost|127\.0\.0\.1/.test(url) ? url : null, profile, minScore }));
    written.push('.github/workflows/golive.yml');
  }

  if (hook) {
    const settingsPath = path.join(cwd, '.claude', 'settings.json');
    let settings = {};
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch { /* new file */ }
    const add = hookConfig().hooks.Stop[0];
    settings.hooks = settings.hooks || {};
    settings.hooks.Stop = settings.hooks.Stop || [];
    const already = /golive(-cli)?(\.js)?\s+gate/.test(JSON.stringify(settings.hooks.Stop));
    if (already) skipped.push('.claude/settings.json Stop hook');
    else {
      settings.hooks.Stop.push(add);
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
      fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
      written.push('.claude/settings.json (Stop hook)');
    }
  }
  return { written, skipped };
}
