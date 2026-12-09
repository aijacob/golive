#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 18 || (major === 18 && minor < 17)) {
  console.error(`golive needs Node.js 18.17 or newer (you have ${process.versions.node}).`);
  process.exit(1);
}

// Some hosts (Webflow, for one) send response headers larger than Node's 16 KB default, and corporate
// networks often need a proxy. Node only reads those settings at startup, so restart once with them.
if (!process.env.GOLIVE_CHILD) {
  const flags = [];
  if (!process.execArgv.some((a) => a.startsWith('--max-http-header-size'))) flags.push('--max-http-header-size=131072');
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  const envProxySupported = major > 24 || (major === 24 && minor >= 5) || (major === 22 && minor >= 21);
  if (proxy && envProxySupported && !process.execArgv.includes('--use-env-proxy')) flags.push('--use-env-proxy', '--disable-warning=UNDICI-EHPA');
  if (flags.length) {
    const r = spawnSync(process.execPath, [...process.execArgv, ...flags, fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: { ...process.env, GOLIVE_CHILD: '1' },
    });
    if (r.error) {
      console.error(`golive could not start: ${r.error.message}`);
      process.exit(2);
    }
    process.exit(r.status ?? (r.signal ? 130 : 2));
  }
}

const { main } = await import('../src/cli.js');
const { c } = await import('../src/ansi.js');

main().then(
  (code) => {
    if (typeof code === 'number') process.exitCode = code;
  },
  (err) => {
    if (process.stderr.isTTY) process.stderr.write('\r\x1b[2K');
    console.error(`\n  ${c.red('✗')} ${err.message}\n`);
    if (err.code === 'USAGE') {
      process.exitCode = 64;
      return;
    }
    if (process.env.GOLIVE_DEBUG) console.error(err.stack);
    process.exitCode = 2;
  },
);
