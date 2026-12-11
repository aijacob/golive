# GitHub Action

The action scans a URL or build folder, writes the report to the job summary, comments on the pull request (updating its own comment instead of adding new ones) and can fail the build.

## Scan a preview deployment

```yaml
name: golive
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  golive:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      # ...deploy a preview and expose its URL as steps.deploy.outputs.url
      - uses: aijacob/golive@v0.1.1
        with:
          target: ${{ steps.deploy.outputs.url }}
          profile: saas
          min-score: 80
```

## Scan the build folder (no deploy needed)

```yaml
      - run: npm ci && npm run build
      - uses: aijacob/golive@v0.1.1
        with:
          target: ./dist
          strict: true   # fail on NO-GO
```

Folder scans skip checks that depend on your host (security headers, compression, response time) and tell you to check the live URL for those.

## Daily watch on production

```yaml
on:
  schedule:
    - cron: '17 5 * * *'

jobs:
  watch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version: 24 }
      - run: npx -y github:aijacob/golive watch https://acme.com --webhook "${{ secrets.SLACK_WEBHOOK_URL }}"
```

Commit the `.golive/` folder once (`npx github:aijacob/golive watch https://acme.com` locally) so the scheduled job has something to compare against, or let the first run create it with `actions/cache`.

## Inputs

| Input | Default | Meaning |
|---|---|---|
| `target` | (required) | URL, preview URL or build folder |
| `profile` | from config | `default`, `saas`, `ecommerce`, `portfolio`, `gcc`; empty uses `golive.config.json`, then `default` |
| `min-score` | from config | Fail below this score (0 disables; empty uses `minScore` from `golive.config.json`) |
| `strict` | `false` | Fail on a NO-GO verdict |
| `comment` | `true` | Comment on pull requests |
| `card` | `false` | Upload a Launch Card SVG as an artifact |
| `max-links` | `25` | Internal links to verify |
| `config` | | Path to `golive.config.json` |
| `github-token` | `github.token` | Token for the comment |

## Outputs

`score`, `grade` and `verdict` for later steps, plus `report`, the path to the full JSON report (in the runner's temp folder, never in your checkout):

```yaml
      - uses: aijacob/golive@v0.1.1
        id: golive
        with: { target: https://acme.com }
      - run: echo "Launch score ${{ steps.golive.outputs.score }} (${{ steps.golive.outputs.verdict }})"
```
