# chreisplus web (Block 2.2)

Static Astro app. An instance is a directory of canonical JSON, the same object as `chreisplus run --instance PATH`.

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
npm ci
npm test
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
```

`CHREISPLUS_INSTANCE` is required. There is no default. Relative paths resolve against the current working directory.

Routes: `/de/` (diagnosis). After `npm run build`, open `dist/export/` for GeoJSON and ICS (no `/de/` prefix). `npm run dev` does not write those files; use `npm run preview` after a build to click the Diagnose links.

Do not point this app at `instance-zuerich` until that instance has pipeline output.
