#!/usr/bin/env node
import { readFileSync } from "node:fs";

import { validateBuildMeta } from "./validate-build-meta-core.mjs";

const result = validateBuildMeta({
  metaPath: process.env.BUILD_META_PATH,
  buildStartedAt: process.env.BUILD_STARTED_AT,
  toleranceMsRaw: process.env.BUILD_META_TOLERANCE_MS,
  readFile: (path) => readFileSync(path, "utf8"),
  nowMs: Date.now(),
});

if (!result.ok) {
  console.error(`validate-build-meta: ${result.code}`);
  process.exit(1);
}

process.exit(0);
