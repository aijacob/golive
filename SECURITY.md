# Security policy

## Reporting a vulnerability in golive

Please do not open a public issue. Email **aijacob@oldport.ae** with:

- what you found and how to reproduce it,
- the golive version (`npx github:aijacob/golive --version`) and your Node version,
- whether you would like to be credited.

You will get a reply within 5 working days. Fixes are released as a patch version and credited in the changelog unless you prefer otherwise.

## What golive does on the network

golive only sends requests to the target you give it (plus anything that site redirects to). It reads public pages and probes a few well-known paths such as `/.env`, `/.env.local`, `/.env.production`, `/.git/HEAD` and source maps to confirm they are **not** public. It never sends results anywhere, except to a webhook you configure yourself with `golive watch --webhook`.

Only scan sites you own or have permission to test.

When you scan a build folder, golive serves it on a temporary port bound to `127.0.0.1` only, refuses any path outside the folder, and shuts the server down when the scan ends.

## If golive finds a secret on your site

Treat the secret as compromised. Remove it from the site, then rotate it at the provider (create a new key and revoke the old one). Removing the file alone is not enough, because bots may already have copied it.
