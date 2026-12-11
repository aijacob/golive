<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img alt="golive" src="assets/logo-light.svg" height="72">
  </picture>
</p>

<h3 align="center">Don't launch. golive.</h3>

<p align="center">
  One command that scores your site for launch day: security, search and AI visibility, share cards, tracking, trust and copy.<br>
  Go or no-go, ranked by what each problem costs you, with the fix written out.
</p>

<p align="center">
  <a href="https://github.com/aijacob/golive/releases"><img alt="latest release" src="https://img.shields.io/github/v/release/aijacob/golive?color=C6F135&labelColor=0E1110"></a>
  <a href="https://github.com/aijacob/golive/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/aijacob/golive/ci.yml?label=tests&labelColor=0E1110"></a>
  <img alt="zero dependencies" src="https://img.shields.io/badge/dependencies-0-C6F135?labelColor=0E1110">
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A518.17-C6F135?labelColor=0E1110">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-C6F135?labelColor=0E1110"></a>
</p>

```bash
npx github:aijacob/golive yoursite.com
```

<p align="center">
  <img src="assets/screenshots/hero.png" alt="golive scanning a build folder: NO-GO with three critical issues, the most expensive fixes listed first" width="760">
</p>

## Why golive

Launch day is when everything you forgot becomes public. A `.env` file still being served. A share card that shows a grey box on LinkedIn. A Meta Pixel with `YOUR_PIXEL_ID` in it. A footer that says © 2024. `noindex` left over from staging.

Lighthouse tells you how fast the page is. golive tells you whether you should ship it.

- **60 checks across 7 categories** (53 in every scan, 7 more in the profiles), from exposed secrets to broken UTM tracking.
- **Ranked by what it costs you**: breach risk, wasted ad spend, lost revenue, lost reach, lost trust. Not alphabetical, not by tool.
- **Every finding comes with a fix**, written for a human or a coding agent.
- **Zero dependencies.** Node 18+, nothing to install, runs on a URL or straight on your build folder before you deploy.

## Quick start

```bash
npx github:aijacob/golive acme.com                 # a live site
npx github:aijacob/golive ./dist                   # your build folder, before deploy
npx github:aijacob/golive localhost:3000           # your dev server
npx github:aijacob/golive acme.com --profile saas  # score against a launch profile
```

Prefer a short command? `npm i -g github:aijacob/golive` installs it as `golive`, so every example below also works as `golive acme.com`.

| Verdict | Means |
|---|---|
| 🟢 **GO** | 85 or higher and no critical issues. Ship it. |
| 🟡 **CAUTION** | 65 to 84. Launchable, fix the top of the list first. |
| 🔴 **NO-GO** | Below 65, or any critical issue (exposed secrets, site not indexable, homepage down). A critical issue caps the score at 59. |

## What it checks

| Category | Weight | Examples |
|---|---:|---|
| **Security** | 25 | HTTPS and redirect, exposed `.env` / `.git`, secret keys in bundles, public source maps, HSTS, CSP, clickjacking, mixed content, forms posting over http, TLS expiry |
| **Search & AI** | 20 | Starter titles like "Vite + React", meta description, missing H1, viewport, `noindex` left on, robots.txt, sitemap, AI crawlers blocked, `llms.txt`, JSON-LD, content invisible without JavaScript |
| **Social & Brand** | 15 | `og:image` that actually loads, Open Graph tags, X card, favicon, touch icon, manifest and theme color |
| **Tracking** | 15 | Analytics installed, placeholder IDs, retired Universal Analytics, tags loading twice, conversion events, UTM parameters lost in redirects |
| **Trust & Legal** | 10 | Privacy policy when you collect data, cookie consent when you run pixels, terms, a way to contact you |
| **Reliability** | 10 | 200 OK, first response time, compression, broken internal links, soft 404s, alt text |
| **Copy** | 5 | Lorem ipsum, TODO, `{{unrendered}}` templates, `undefined`, stale copyright year, stock AI phrases |

Full list: [`docs/checks.md`](docs/checks.md) or `npx github:aijacob/golive checks`.

## Roast mode

The same scan, delivered with heat. Every line points at a real finding.

```bash
npx github:aijacob/golive roast acme.com
```

<p align="center"><img src="assets/screenshots/roast.png" alt="golive roast output" width="760"></p>

## Versus

Point it at your competitor. See who is more launch-ready, category by category, and what they have that you are missing.

```bash
npx github:aijacob/golive vs yours.com theirs.com
```

<p align="center"><img src="assets/screenshots/versus.png" alt="golive versus output" width="760"></p>

## Launch Card

A 1200x630 card made for posting when you ship. Score, verdict and category bars, or the roast, or a head-to-head.

```bash
npx github:aijacob/golive card acme.com            # SVG
npx github:aijacob/golive card acme.com --png      # PNG, rendered with the Chrome or Edge you already have
npx github:aijacob/golive card acme.com --roast
npx github:aijacob/golive card acme.com --vs competitor.com
```

<p align="center">
  <img src="assets/screenshots/card.png" alt="Launch Card with score 97 and GO verdict" width="49%">
  <img src="assets/screenshots/card-roast.png" alt="Roast Launch Card" width="49%">
</p>
<p align="center"><img src="assets/screenshots/card-versus.png" alt="Versus Launch Card" width="70%"></p>

Cards embed their fonts (Space Grotesk and JetBrains Mono, both under the SIL Open Font License), so they look the same on every machine. See [src/render/fonts](src/render/fonts/README.md).

## Fix it

### `golive kit`: generate what is missing

robots.txt, sitemap.xml, llms.txt, security.txt, a web manifest, a 1200x630 OG image, a `<head>` snippet with every tag, a real 404 page, a privacy policy draft that names the trackers it actually found, and starter launch copy for Product Hunt, X, LinkedIn and Show HN.

```bash
npx github:aijacob/golive kit acme.com --out launch-kit
```

It never overwrites existing files unless you add `--force`, and `GOLIVE_KIT.md` inside says where each file goes.

<p align="center"><img src="assets/screenshots/kit.png" alt="golive kit output" width="760"></p>

### `golive fix`: hand it to your coding agent

Writes `GOLIVE_FIXES.md`, most expensive problem first, with instructions written for an agent: smallest change, no invented legal text, and a "needs a human" list for things outside the repo (DNS, hosting, rotating keys).

```bash
npx github:aijacob/golive fix ./dist             # writes GOLIVE_FIXES.md
npx github:aijacob/golive fix ./dist --claude    # opens Claude Code with the plan; you approve every edit
```

## Keep it fixed

### GitHub Action

Comments the go / no-go on every pull request and can fail the build below a score.

```yaml
- uses: aijacob/golive@v0.1.1
  with:
    target: ${{ steps.deploy.outputs.preview-url }}   # or https://yourdomain.com, or ./dist
    profile: saas
    min-score: 80
```

Run `npx github:aijacob/golive init` to write a ready workflow (pull requests, pushes to main and a daily scheduled scan) plus a `golive.config.json`. More in [`docs/github-action.md`](docs/github-action.md).

### Watch for regressions

The first run saves a baseline. Every run after that shows what broke and what got fixed, exits 1 on a regression, and can post to Slack or Discord.

```bash
npx github:aijacob/golive watch acme.com --webhook "$SLACK_WEBHOOK_URL"
```

<p align="center"><img src="assets/screenshots/watch.png" alt="golive watch catching three regressions" width="760"></p>

### Stop coding agents from saying "done" too early

`golive gate` is a [Claude Code Stop hook](docs/claude-code.md). While your local site is NO-GO, Claude gets the list and keeps working instead of announcing it is finished. It never loops and never blocks when the dev server is not running.

```bash
npx github:aijacob/golive init --hook   # adds the hook to .claude/settings.json
```

### MCP server

Let Claude Code, Claude Desktop, Cursor or any MCP client check launch readiness while it builds. Tools: `golive_scan`, `golive_fix_plan`, `golive_compare`, `golive_roast`.

```bash
claude mcp add golive -- npx -y github:aijacob/golive mcp
```

## Badge

```bash
npx github:aijacob/golive badge acme.com            # golive-badge.svg
npx github:aijacob/golive badge acme.com --shields  # shields.io endpoint JSON
```

<img src="https://img.shields.io/badge/golive-97%20A%2B-C6F135?labelColor=0E1110" alt="golive 97 A+">

## Profiles

| Profile | Changes |
|---|---|
| `default` | Balanced weights |
| `saas` | Pricing link one click away, conversion events weigh more |
| `ecommerce` | Tracking and trust weigh more, Product JSON-LD, UTM loss is critical |
| `portfolio` | Share cards weigh more, tracking weighs less |
| `gcc` | Arabic version and hreflang, `dir="rtl"` on Arabic pages, UAE PDPL in the privacy policy, AED pricing, WhatsApp contact |

## Plugins: bring your own checkers

Any command that prints JSON findings joins the score. Point golive at your security scanner, your accessibility linter, or your own scripts:

```json
{
  "url": "https://acme.com",
  "profile": "saas",
  "plugins": [
    { "name": "preflight", "run": "npx -y github:aijacob/preflight . --format json --fail-on none", "category": "security" },
    { "name": "citable",   "run": "python3 citable.py audit {url} --format json",                    "category": "discover" },
    { "name": "unbot",     "run": "python3 unbot.py audit ./src --format json",                      "category": "copy" }
  ]
}
```

preflight runs straight from GitHub. citable and unbot are single Python files: download [`citable.py`](https://raw.githubusercontent.com/aijacob/citable/main/skills/citable/scripts/citable.py) and [`unbot.py`](https://raw.githubusercontent.com/aijacob/unbot/main/skills/unbot/scripts/unbot.py) into your project first.

golive understands `{ "findings": [...] }`, `{ "checks": [...] }`, `{ "issues": [...] }`, plain arrays and `{ "score": 0-100 }`. The contract and examples are in [`docs/plugins.md`](docs/plugins.md).

## Commands

| Command | What it does |
|---|---|
| `golive <target>` | Scan and score. `--all` lists every check, `--json` / `--md` for machines |
| `golive roast <target>` | Roast mode |
| `golive vs <a> <b>` | Head-to-head |
| `golive card <target>` | Launch Card (`--roast`, `--vs`, `--png`, `--out`) |
| `golive badge <target>` | README badge (`--shields`) |
| `golive kit <target>` | Generate missing launch files (`--out`, `--domain`, `--png`) |
| `golive fix <target>` | Fix plan for a coding agent (`--claude`) |
| `golive watch <target>` | Regression check against a baseline (`--webhook`, `--update`) |
| `golive gate [target]` | Claude Code Stop hook |
| `golive mcp` | MCP server over stdio |
| `golive init [url]` | Config and GitHub workflow (`--hook`) |
| `golive checks` | List all checks |

Useful options: `--profile`, `--min-score <n>` (exit 1 below), `--strict` (exit 1 on NO-GO), `--only` / `--skip` (check ids or categories), `--max-links`, `--timeout`, `--user-agent`, `--quiet`, `--no-color`.

Exit codes: `0` scanned, `1` below `--min-score`, NO-GO with `--strict`, or a `watch` regression, `2` the site could not be scanned, `64` a mistake in the command.

## Use it from code

```bash
npm i github:aijacob/golive
```

```js
import { scan } from 'golive-cli';

const report = await scan('https://acme.com', { profile: 'saas' });
console.log(report.score, report.verdict);
for (const item of report.priorities.slice(0, 3)) console.log(item.title, item.fix);
```

## How it works, and what it does not do

- golive reads the raw HTML, headers, robots.txt, sitemaps and same-origin scripts, the way search and AI crawlers see your site. It does not run a browser, so it is fast and works in CI, and it catches pages that are empty without JavaScript.
- It only sends requests to the site you point it at: usually 20 to 60 per scan (more with `--max-links`), about 10 at a time at most, using HEAD for links. No telemetry, no account, no API key.
- It probes a few well-known paths (`/.env`, `/.env.local`, `/.env.production`, `/.git/HEAD`, source maps) to check they are not public. Only scan sites you own or have permission to test.
- Before deploy, absolute links to your production domain (for example an `og:image` on `https://yourdomain.com`) are checked against your build folder, so a site that is not live yet is not marked down for it.
- Pages in older encodings (windows-1256 Arabic, Latin-1 and others) are decoded using their declared charset.
- Anything golive cannot judge from outside (in-house analytics, writing style) is a warning, never a failure.
- It follows redirects, including `<meta http-equiv="refresh">` language and splash pages, and says so in a note above the results. Pages that only redirect with JavaScript are noted too, so you know to scan the real address.
- Footer links rendered with JavaScript are not missed: privacy, terms and contact pages are also looked for at their usual addresses, unless the site answers every address with a page.
- Response time is the time to the first byte, measured from where you run golive. Run it close to your users for a fair number.
- It is a launch checklist, not a penetration test and not legal advice. The privacy policy draft is a starting point for your lawyer.

## FAQ

**How is this different from Lighthouse?** Lighthouse measures page performance and some SEO and accessibility basics. golive covers what Lighthouse does not: exposed secrets, tracking that is silently broken, missing privacy and consent, share cards, AI crawler access, placeholder copy. Use both.

**It says I have no analytics, but I do.** golive recognises around twenty analytics and ad tools. In-house or server-side tracking cannot be seen from outside, which is why this is a warning and not a failure. Skip it with `--skip analytics` or `"skip": ["analytics"]` in the config.

**It says my site answered with a bot check.** Cloudflare, Vercel and similar services sometimes challenge automated requests. golive stops instead of scoring a challenge page. Scan your build folder or a preview URL, or allow the `golive` user agent in your firewall (set your own with `--user-agent`).

**Will it flag my docs or tutorials?** Code samples inside `<pre>` and `<code>` are ignored by the copy checks, and documentation example keys such as `AKIAIOSFODNN7EXAMPLE` are not reported as leaks. If you hit a false positive, please [open an issue](https://github.com/aijacob/golive/issues/new?template=bug_report.yml) with the check id.

**Why is my preview URL not marked NO-GO for `noindex`?** Vercel, Netlify, Cloudflare Pages and similar hosts add `noindex` to preview deployments on purpose, so on those hosts golive warns and reminds you to check production instead.

**I am behind a corporate proxy.** golive uses `HTTPS_PROXY` and `HTTP_PROXY` automatically on Node 22.21+ and 24.5+. On older Node versions, scan your build folder instead.

**Can I scan a page behind a login?** Scan your build folder or your local dev server instead: `golive ./dist` or `golive localhost:3000`.

## Roadmap

- Ship Wall: a public daily ranking of new launches
- Optional headless-browser mode for client-rendered apps
- Lighthouse performance scores as a plugin
- More profiles: mobile app landing page, newsletter, documentation site

Ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Author

Built by [Athul Iyju Jacob](https://athuliyjujacob.com).

## License

[MIT](LICENSE)
