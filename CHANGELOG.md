# Changelog

All notable changes to golive are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [Unreleased]

- The license is now Apache 2.0 instead of MIT, with a NOTICE file that credits Athul Iyju Jacob. Versions already released stay under MIT.

## [2.0.0] - 2026-12-24

### Added
- `golive full`, or `--full` with any command: runs seven specialist tools next to golive's own checks (pagelift, citable, hoistline, dhad, doesitclick, signalflag, crowsnest) and returns one score and one ranked list. New categories: Conversion, and Arabic & RTL.
- Duplicate findings are merged. A problem several tools noticed appears once, with the tools that confirmed it.
- `golive report`: a self-contained HTML report with screenshots, filters and copy buttons. Loads nothing from the internet, follows light and dark mode, prints.
- `--lang`: reports in 30 languages. Ten are complete; 20 have the interface and check names translated. Arabic, Hebrew, Persian and Urdu reports are laid out right to left.
- Two email checks, SPF and DMARC, for domains that receive mail.
- `golive tools` and `golive langs`, and the options `--with`, `--without` and `--my-site`.
- The GitHub Action accepts `full`, `my-site` and `lang`. The MCP tool `golive_scan` accepts `full` and `lang`.
- `full`, `with`, `without` and `lang` in `golive.config.json`.

### Security
- Specialists run at pinned versions, without a shell and without credentials from the environment. Downloaded scripts are verified against a SHA-256 on every run.
- Tools that probe a server or leave test visits in its analytics only run on a live site with `--my-site`.

### Changed
- Scores can differ slightly from 0.1.1 because of the two new checks.
- Headings and severities in the terminal report are in sentence case.
- Terminal text aligns and wraps correctly for Chinese, Japanese, Korean, Thai and Hindi.

### Fixed

- Every install command now works today: `npx github:aijacob/golive` and `npm i -g github:aijacob/golive` replace the `golive-cli` npm package, which was not published at the time.
- Next-step hints, the Claude Code Stop hook from `golive init --hook` and the fix plan use the same GitHub form when golive runs through npx.
- The Launch Card footer links to github.com/aijacob/golive.
- The plugin examples run real commands: preflight from GitHub, citable and unbot as their single Python files. The old examples named npm packages that do not exist, and `preflight` on npm belongs to an unrelated project.
- Plugin findings keep their rule id when a tool reports it as `ruleId`.

## [0.1.1] - 2026-12-09

Fixes from deep-testing the published package and GitHub Action.

- A PDF, JSON or image address is refused as "not a web page" instead of being scored.
- Pages that answer 401, 403, 404 or 5xx carry a note, so the findings are not read as a review of the real page.
- A folder without index.html points to the build folder inside it (for example ./dist) instead of scoring a 404; index.htm works.
- A single HTML file and file:// URLs can be scanned; ftp:// and other schemes get a clear message.
- Redirects to an invalid address and bodies that cannot be decompressed are explained instead of "Invalid URL" or "stopped sending".
- `--only` / `--skip` accept everyday category names (search, seo, legal, brand), `golive checks` shows the category keys, and `--min-score` above 100 is rejected.
- `golive fix --claude` opens Claude Code only in an interactive terminal, and says why when it does not.
- `--png` (cards and the kit's OG image) works with the Chrome or Edge already on the machine; Playwright is no longer needed.
- The GitHub Action keeps its report files in the runner's temp folder, exposes a `report` output, and annotates scans that could not run.
- The GitHub Action is referenced by its release tag, `aijacob/golive@v0.1.1`, and its Marketplace description renders its apostrophe correctly.

## [0.1.0] - 2026-12-08

First public release.

### Added
- `golive <target>`: 60 checks across Security, Search & AI, Social & Brand, Tracking, Trust & Legal, Reliability and Copy, with a 0-100 score, letter grade and GO / CAUTION / NO-GO verdict.
- "Fix first" ranking by what each problem costs: breach risk, wasted ad spend, lost revenue, lost reach, lost trust.
- Scans live URLs, localhost dev servers and local build folders (served on a temporary local port).
- Profiles: `default`, `saas`, `ecommerce`, `portfolio`, `gcc`.
- `roast`, `vs`, `card` (Launch Card SVG/PNG, roast and versus variants) and `badge` (SVG or shields.io endpoint).
- `kit`: robots.txt, sitemap.xml, llms.txt, security.txt, web manifest, OG image, head snippet, 404 page, privacy policy draft and launch copy.
- `fix`: GOLIVE_FIXES.md plan for coding agents, with `--claude` to open Claude Code.
- `watch`: baseline comparison with regression exit code and Slack/Discord webhooks.
- `gate`: Claude Code Stop hook that blocks "done" while the site is NO-GO.
- `mcp`: zero-dependency MCP server with `golive_scan`, `golive_fix_plan`, `golive_compare` and `golive_roast`.
- `init`: config file, GitHub workflow and optional Claude Code hook.
- Plugin system for any command that prints JSON findings.
- GitHub Action with a single self-updating pull request comment, job summary, outputs and score gate.
- Careful defaults against false positives: bot-protection pages stop the scan with an explanation instead of a fake score, rate-limited links count as unverified, documentation example keys and code samples are ignored, and anything golive cannot judge from outside is a warning, not a failure.
- TLS expiry judged against the certificate's own lifetime, so short-lived certificates are not flagged.
- Clear errors and exit codes: `2` when a site cannot be scanned, `64` for a mistake in the command.
- Pre-deploy accuracy: absolute production URLs for share images and icons are checked against the build folder; private network addresses (10.x, 192.168.x, 172.16-31.x) are treated as local.
- Robust parsing: attribute values containing `>`, single-pass entity decoding, script bodies never read as markup, and declared charsets such as windows-1256 honoured.
- Link checks use HEAD first, so PDFs and images are not downloaded.
- One watch baseline per target in `.golive/`, and webhook payloads shaped for Slack or Discord.
- `watch` reports an unreachable site as a regression and notifies the webhook; webhook calls time out after 10 seconds.
- Preview deployments (Vercel, Netlify, Cloudflare Pages and others) get a warning, not a NO-GO, for their deliberate `noindex`.
- Build folders: `.git` is never served or probed, unreadable files no longer crash the scan, and `<base href>` is honoured for links.
- The GitHub Action always writes its summary and comment before deciding pass or fail, respects `golive.config.json`, and only installs Node when the runner's is too old.
- `kit` refuses to overwrite files without `--force`; `--domain` accepts a bare domain; `--only` and `--skip` reject unknown ids.
- Plugins: banners before the JSON and unexpected shapes no longer break the scan.
- Real-world accuracy, tested against 62 public websites:
  - Sites with very large response headers (Webflow and others) scan normally instead of failing.
  - Language and splash pages that use `<meta http-equiv="refresh">` are followed; JavaScript-only redirects are pointed out.
  - A Shopify store still behind its password page is a critical failure, not a pass.
  - One working favicon is enough; a broken extra icon is a warning.
  - Privacy, terms and contact pages are found at their usual addresses when the footer is rendered with JavaScript; community links (GitHub, Discord and others) count as a way to reach you.
  - Site search boxes and cookie-free analytics (Plausible, Fathom, Cloudflare Web Analytics) no longer demand a privacy policy as a failure; the detail names what triggered the finding.
  - Unknown paths that redirect to a sign-in page warn instead of failing as a soft 404, and redirects to a sign-in page or the home page no longer count as a found page.
  - Response time is measured to the first byte, not the full download.
  - Website builder starter text ("Just another WordPress site" and similar) is caught.
- Uses `HTTPS_PROXY` / `HTTP_PROXY` automatically on Node 22.21+ and 24.5+.
- Next-step hints show `npx golive-cli` when golive was started with npx.
- Launch Cards embed Space Grotesk and JetBrains Mono (SIL Open Font License 1.1).
