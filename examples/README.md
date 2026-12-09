# Example sites

Two tiny static sites used by the tests and the screenshots. Scan them yourself:

```bash
node bin/golive.js examples/demo-site     # Pulsebox: deliberately broken, NO-GO
node bin/golive.js examples/good-site     # Fieldnote: launch-ready, GO
node bin/golive.js vs examples/good-site examples/demo-site
```

`demo-site` contains a fake `.env` file and a made-up API secret in `assets/app.js` on purpose, so golive has something to catch. Neither is a real credential.

`golive.config.example.json` shows a config with plugins.
