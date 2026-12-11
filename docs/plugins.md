# Plugins

A plugin is any shell command that prints JSON. golive runs it after its own checks, folds the findings into the score and ranks them in "Fix first" next to everything else.

## Configure

Add plugins to `golive.config.json` in the folder you run golive from:

```json
{
  "url": "https://acme.com",
  "plugins": [
    {
      "name": "a11y",
      "run": "npx -y pa11y --reporter json {url}",
      "category": "reliability",
      "timeout": 120
    }
  ]
}
```

| Field | Required | Meaning |
|---|:---:|---|
| `name` | yes | Short id. Finding ids become `name:<id>`. |
| `run` | yes | The command. `{url}` becomes the final scanned URL, `{target}` what you passed to golive (for example `./dist`). Both are shell-quoted. The same values are also in the `GOLIVE_URL` and `GOLIVE_TARGET` environment variables. |
| `category` | no | One of `security`, `discover`, `social`, `tracking`, `trust`, `reliability`, `copy` to merge into that category. Anything else (or nothing) gives the plugin its own category. |
| `label` | no | Display name for the plugin's own category. |
| `weight` | no | Weight of the plugin's own category (default 10). |
| `timeout` | no | Seconds before the command is stopped (default 120). |

Skip all plugins for one run with `--no-plugins`.

## Output contract

golive looks for the first `{` or `[` in stdout and parses from there, so a banner line before the JSON is fine. It accepts:

```jsonc
// 1. A list of findings under checks, findings, issues or results (or a bare array)
{
  "findings": [
    {
      "id": "csp-unsafe-inline",          // or rule, code
      "title": "CSP allows unsafe-inline", // or message, name
      "severity": "high",                 // critical | high | medium | low (also error, warning, info, blocker, minor...)
      "status": "fail",                   // pass | warn | fail | skip (optional, see below)
      "detail": "script-src 'unsafe-inline'", // or description, location, or file + line
      "fix": "Use nonces or hashes instead", // or remediation, suggestion
      "risk": "Injected scripts can run"   // or impact
    }
  ]
}

// 2. Only a score: becomes one high-severity check (85+ pass, 60-84 warn, below 60 fail)
{ "score": 72, "fix": "Run the tool for details" }
```

When `status` is missing, golive treats a finding as a failure, or as a warning if its severity is low. `passed: true` or `ok: true` mark a pass.

If the command fails or does not print JSON, golive records a skipped check with the error and carries on.

## Example: the aijacob launch suite

golive pairs naturally with the other launch tools by the same author. Each one covers one area in depth:

| Tool | Covers | Category |
|---|---|---|
| [preflight](https://github.com/aijacob/preflight) | Pre-launch security audit of the codebase | `security` |
| [citable](https://github.com/aijacob/citable) | How visible you are in AI answers (GEO) | `discover` |
| [unbot](https://github.com/aijacob/unbot) | AI-writing tells in your copy | `copy` |
| [unslop-kit](https://github.com/aijacob/unslop-kit) | AI-looking UI patterns | own category |

Wire each one up with the command that makes it print JSON, for example:

```json
{
  "plugins": [
    { "name": "preflight", "run": "npx -y github:aijacob/preflight . --format json --fail-on none", "category": "security" },
    { "name": "citable", "run": "python3 citable.py audit {url} --format json", "category": "discover" },
    { "name": "unbot", "run": "python3 unbot.py audit ./src --format json", "category": "copy" }
  ]
}
```

citable and unbot are single Python files with no dependencies. Download them once into your project:

```bash
curl -fsSLO https://raw.githubusercontent.com/aijacob/citable/main/skills/citable/scripts/citable.py
curl -fsSLO https://raw.githubusercontent.com/aijacob/unbot/main/skills/unbot/scripts/unbot.py
```

On Windows, write `python` instead of `python3` in the commands.

Each tool's README lists its other options. Anything it reports in one of the shapes above will score.

## Writing a check inside golive instead

If the check only needs the page HTML, headers or a few extra requests, it can live in golive itself. Add it to the right file in `src/checks/` with `defineCheck`:

```js
defineCheck({
  id: 'humans-txt',
  category: 'trust',
  title: 'humans.txt',
  severity: 'low',
  stake: 'trust',
  risk: 'Nobody knows who built the site.',
  fix: 'Publish /humans.txt with the team and stack.',
  async run(ctx, r) {
    const res = await ctx.fetch.get(ctx.origin + '/humans.txt');
    return res.status === 200 ? r.pass('present') : r.warn('missing');
  },
});
```

`ctx` gives you `doc` (title, meta, links, anchors, scripts, text), `headers`, `page`, `fetch`, `origin`, `robots()`, `trackers()`, `scriptBodies()`, `internalLinks()`, `isLocal` and `isFolder`. Then run `npm test` and `node scripts/gen-checks-doc.mjs`.
