# Contributing to golive

Thanks for helping people ship better launches. Bug reports, new checks, roast lines and docs fixes are all welcome.

## Set up

```bash
git clone https://github.com/aijacob/golive.git
cd golive
npm test                     # no install step: golive has zero dependencies
node bin/golive.js examples/demo-site   # a deliberately broken site
node bin/golive.js examples/good-site   # a site that should score GO
```

Node 18.17 or newer. CI runs the suite on Linux, macOS and Windows.

## Adding a check

1. Pick the file in `src/checks/` that matches the category.
2. Add a `defineCheck({...})` with `id`, `category`, `title`, `severity`, `stake`, `risk`, `fix` and `run(ctx, r)`. See [docs/plugins.md](docs/plugins.md#writing-a-check-inside-golive-instead) for what `ctx` offers.
3. Write `risk` as the consequence a founder cares about, and `fix` as something they can do in the next ten minutes.
4. Make the fixtures exercise it: break it in `examples/demo-site`, keep it passing in `examples/good-site`, and assert both in `test/golive.test.js`.
5. Optional: add a roast line for it in `src/render/roast.js`. Funny, never cruel about people, always about the site.
6. Run `npm test` and `node scripts/gen-checks-doc.mjs`, then commit the updated `docs/checks.md`.

### What makes a good check

- It finds something that actually goes wrong on launch day, not a style preference.
- It has few false positives on real sites. When unsure, `warn` instead of `fail`.
- It is cheap: at most a couple of extra requests, and only to the site being scanned.
- It never sends user data anywhere else and never tries to exploit anything it finds.

## Severity guide

| Severity | Use for |
|---|---|
| critical | Launching would leak secrets, expose users, or make the site unreachable or unindexable. Caps the score. |
| high | Clearly costs money, reach or trust on day one. |
| medium | Real cost, but not immediately visible. |
| low | Polish. |

## Pull requests

- Keep golive dependency-free. Optional features (like PNG export) can use a dependency through a dynamic `import()` with a clear message when it is missing.
- One change per pull request, with a line in `CHANGELOG.md` under "Unreleased".
- Write in plain language. No em dashes, no marketing filler.

## Code of conduct

Be kind. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
