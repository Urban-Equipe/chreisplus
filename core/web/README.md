# chreisplus web (Block 2.1)

Static Astro app. An instance is a directory of canonical JSON, the same object as `chreisplus run --instance PATH`.

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
npm ci
npm test
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
```

`CHREISPLUS_INSTANCE` is required. There is no default. Relative paths resolve against the current working directory.

The only route is `/de/` (diagnosis counts). Do not point this app at `instance-zuerich` until that instance has pipeline output.
