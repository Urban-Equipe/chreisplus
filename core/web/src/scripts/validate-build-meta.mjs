#!/usr/bin/env node
import { readFileSync } from "node:fs";

const metaPath = process.env.BUILD_META_PATH?.trim();
const startedRaw = process.env.BUILD_STARTED_AT?.trim();
const toleranceMs = Number(process.env.BUILD_META_TOLERANCE_MS ?? "1000");

if (!metaPath || !startedRaw) {
  process.exit(1);
}

const startedAt = Date.parse(startedRaw);
if (Number.isNaN(startedAt)) {
  process.exit(1);
}

let raw = "";
try {
  raw = readFileSync(metaPath, "utf8");
} catch {
  process.exit(1);
}

if (raw.trim() === "") {
  process.exit(1);
}

let doc;
try {
  doc = JSON.parse(raw);
} catch {
  process.exit(1);
}

const buildInstant = doc?.buildInstant;
if (typeof buildInstant !== "string" || buildInstant.trim() === "") {
  process.exit(1);
}

const instantMs = Date.parse(buildInstant);
if (Number.isNaN(instantMs)) {
  process.exit(1);
}

if (instantMs + toleranceMs < startedAt) {
  process.exit(1);
}

process.exit(0);
