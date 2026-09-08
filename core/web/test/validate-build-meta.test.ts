import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_TOLERANCE_MS,
  MAX_TOLERANCE_MS,
  parseCanonicalUtcInstant,
  parseToleranceMs,
  validateBuildMeta,
} from "../src/scripts/validate-build-meta-core.mjs";

const cliPath = fileURLToPath(
  new URL("../src/scripts/validate-build-meta.mjs", import.meta.url),
);

const startedAt = "2026-09-08T10:00:00.000Z";
const startedMs = Date.parse(startedAt);
const freshInstant = "2026-09-08T10:00:05.000Z";
const validJson = JSON.stringify({ buildInstant: freshInstant });

function runCli(
  env: Record<string, string | undefined>,
  rawContent?: string,
): { status: number; stderr: string } {
  const dir = mkdtempSync(join(tmpdir(), "validate-build-meta-"));
  const metaPath = join(dir, "build-meta.json");
  if (rawContent !== undefined) {
    writeFileSync(metaPath, rawContent, "utf8");
  }

  try {
    execFileSync(process.execPath, [cliPath], {
      env: {
        ...process.env,
        BUILD_META_PATH: metaPath,
        BUILD_STARTED_AT: startedAt,
        ...env,
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    return { status: 0, stderr: "" };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & {
      status?: number;
      stderr?: Buffer | string;
    };
    return {
      status: err.status ?? 1,
      stderr: String(err.stderr ?? ""),
    };
  }
}

describe("parseCanonicalUtcInstant", () => {
  it("accepts canonical UTC millisecond instants with roundtrip parity", () => {
    expect(parseCanonicalUtcInstant("2026-09-08T10:00:00.000Z")).toEqual({
      ok: true,
      ms: Date.parse("2026-09-08T10:00:00.000Z"),
    });
    expect(parseCanonicalUtcInstant("2026-01-01T00:00:00.000Z")).toEqual({
      ok: true,
      ms: Date.parse("2026-01-01T00:00:00.000Z"),
    });
  });

  it.each([
    "2026-09-08 10:00:00.000Z",
    "2026-09-08",
    "2026-09-08T10:00:00Z",
    "2026-09-08T10:00:00.000+02:00",
    "2026-02-30T10:00:00.000Z",
    "2026-09-08T25:00:00.000Z",
    "not-a-date",
  ])("rejects non-canonical or impossible instant %s", (value) => {
    expect(parseCanonicalUtcInstant(value)).toEqual({ ok: false });
  });
});

describe("parseToleranceMs", () => {
  it("defaults to DEFAULT_TOLERANCE_MS when unset", () => {
    expect(parseToleranceMs(undefined)).toEqual({
      ok: true,
      value: DEFAULT_TOLERANCE_MS,
    });
    expect(parseToleranceMs("")).toEqual({
      ok: true,
      value: DEFAULT_TOLERANCE_MS,
    });
  });

  it("accepts zero and max finite boundaries", () => {
    expect(parseToleranceMs("0")).toEqual({ ok: true, value: 0 });
    expect(parseToleranceMs(String(MAX_TOLERANCE_MS))).toEqual({
      ok: true,
      value: MAX_TOLERANCE_MS,
    });
  });

  it.each([
    "NaN",
    "Infinity",
    "-1",
    "-0",
    "1.5",
    "1e3",
    "abc",
    String(MAX_TOLERANCE_MS + 1),
  ])("rejects invalid tolerance %s", (raw) => {
    expect(parseToleranceMs(raw)).toEqual({
      ok: false,
      code: "INVALID_TOLERANCE",
    });
  });
});

describe("validateBuildMeta", () => {
  const nowMs = startedMs + 10_000;

  it("accepts valid current metadata within tolerance windows", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/build-meta.json",
        buildStartedAt: startedAt,
        rawContent: validJson,
        nowMs,
      }),
    ).toEqual({ ok: true });
  });

  it("rejects missing path and build start env inputs", () => {
    expect(
      validateBuildMeta({ buildStartedAt: startedAt, rawContent: validJson }),
    ).toEqual({ ok: false, code: "MISSING_META_PATH" });
    expect(
      validateBuildMeta({ metaPath: "/tmp/x", rawContent: validJson }),
    ).toEqual({ ok: false, code: "MISSING_BUILD_STARTED_AT" });
  });

  it("rejects unreadable files", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/does-not-exist-build-meta.json",
        buildStartedAt: startedAt,
        readFile: () => {
          throw new Error("ENOENT");
        },
      }),
    ).toEqual({ ok: false, code: "FILE_READ_ERROR" });
  });

  it("rejects empty and malformed JSON without leaking content", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: "   ",
        nowMs,
      }),
    ).toEqual({ ok: false, code: "EMPTY_FILE" });
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: "{not-json",
        nowMs,
      }),
    ).toEqual({ ok: false, code: "MALFORMED_JSON" });
  });

  it("rejects missing, empty, and non-string buildInstant", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: "{}",
        nowMs,
      }),
    ).toEqual({ ok: false, code: "MISSING_BUILD_INSTANT" });
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: JSON.stringify({ buildInstant: "   " }),
        nowMs,
      }),
    ).toEqual({ ok: false, code: "MISSING_BUILD_INSTANT" });
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: JSON.stringify({ buildInstant: 123 }),
        nowMs,
      }),
    ).toEqual({ ok: false, code: "MISSING_BUILD_INSTANT" });
  });

  it("rejects invalid buildInstant timestamps", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: JSON.stringify({ buildInstant: "not-a-date" }),
        nowMs,
      }),
    ).toEqual({ ok: false, code: "INVALID_BUILD_INSTANT" });
  });

  it.each([
    "2026-09-08 10:00:05.000Z",
    "2026-09-08",
    "2026-09-08T10:00:05Z",
    "2026-09-08T10:00:05.000+02:00",
    "2026-02-30T10:00:05.000Z",
  ])("rejects parseable non-canonical buildInstant %s", (buildInstant) => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        rawContent: JSON.stringify({ buildInstant }),
        nowMs,
      }),
    ).toEqual({ ok: false, code: "INVALID_BUILD_INSTANT" });
  });

  it.each([
    "2026-09-08 10:00:00.000Z",
    "2026-09-08",
    "2026-09-08T10:00:00Z",
    "2026-09-08T10:00:00.000+02:00",
    "2026-02-30T10:00:00.000Z",
  ])(
    "rejects parseable non-canonical BUILD_STARTED_AT %s",
    (buildStartedAt) => {
      expect(
        validateBuildMeta({
          metaPath: "/tmp/x",
          buildStartedAt,
          rawContent: validJson,
          nowMs,
        }),
      ).toEqual({ ok: false, code: "INVALID_BUILD_STARTED_AT" });
    },
  );

  it("rejects stale buildInstant beyond tolerance before build start", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        toleranceMsRaw: "1000",
        rawContent: JSON.stringify({
          buildInstant: "2026-09-08T09:59:58.000Z",
        }),
        nowMs,
      }),
    ).toEqual({ ok: false, code: "STALE_BUILD_INSTANT" });
  });

  it("accepts stale boundary at build start minus tolerance", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        toleranceMsRaw: "1000",
        rawContent: JSON.stringify({
          buildInstant: "2026-09-08T09:59:59.000Z",
        }),
        nowMs,
      }),
    ).toEqual({ ok: true });
  });

  it("rejects future buildInstant beyond validation-time tolerance", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        toleranceMsRaw: "1000",
        rawContent: JSON.stringify({
          buildInstant: "2026-09-08T10:00:12.000Z",
        }),
        nowMs,
      }),
    ).toEqual({ ok: false, code: "FUTURE_BUILD_INSTANT" });
  });

  it("accepts future boundary at validation time plus tolerance", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: startedAt,
        toleranceMsRaw: "1000",
        rawContent: JSON.stringify({
          buildInstant: "2026-09-08T10:00:10.000Z",
        }),
        nowMs,
      }),
    ).toEqual({ ok: true });
  });

  it("rejects invalid build start timestamps", () => {
    expect(
      validateBuildMeta({
        metaPath: "/tmp/x",
        buildStartedAt: "not-a-date",
        rawContent: validJson,
        nowMs,
      }),
    ).toEqual({ ok: false, code: "INVALID_BUILD_STARTED_AT" });
  });
});

describe("validate-build-meta CLI", () => {
  it("exits 0 for valid metadata", () => {
    const result = runCli({}, validJson);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it.each([
    [{ BUILD_META_PATH: "" }, validJson, "MISSING_META_PATH"],
    [{ BUILD_STARTED_AT: "" }, validJson, "MISSING_BUILD_STARTED_AT"],
    [
      { BUILD_STARTED_AT: "2026-09-08T10:00:00Z" },
      validJson,
      "INVALID_BUILD_STARTED_AT",
    ],
    [
      {},
      JSON.stringify({ buildInstant: "2026-09-08T10:00:05Z" }),
      "INVALID_BUILD_INSTANT",
    ],
    [
      {},
      JSON.stringify({ buildInstant: "2026-09-08 10:00:05.000Z" }),
      "INVALID_BUILD_INSTANT",
    ],
    [{}, "   ", "EMPTY_FILE"],
    [{}, "{", "MALFORMED_JSON"],
    [{}, JSON.stringify({}), "MISSING_BUILD_INSTANT"],
    [
      {},
      JSON.stringify({ buildInstant: "2026-09-08T09:59:58.000Z" }),
      "STALE_BUILD_INSTANT",
    ],
    [{ BUILD_META_TOLERANCE_MS: "NaN" }, validJson, "INVALID_TOLERANCE"],
  ] as const)(
    "exits nonzero with stable code for failure cases",
    (env, content, code) => {
      const result = runCli(env, content);
      expect(result.status).not.toBe(0);
      expect(result.stderr.trim()).toBe(`validate-build-meta: ${code}`);
      expect(result.stderr).not.toContain("secret");
      expect(result.stderr).not.toMatch(/\{.*buildInstant/);
    },
  );

  it("exits nonzero when metadata file is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "validate-build-meta-"));
    const missing = join(dir, "missing-build-meta.json");
    try {
      execFileSync(process.execPath, [cliPath], {
        env: {
          ...process.env,
          BUILD_META_PATH: missing,
          BUILD_STARTED_AT: startedAt,
        },
        stdio: ["ignore", "ignore", "pipe"],
      });
      expect.fail("expected CLI failure");
    } catch (error) {
      const err = error as NodeJS.ErrnoException & {
        status?: number;
        stderr?: Buffer | string;
      };
      expect(err.status).not.toBe(0);
      expect(String(err.stderr ?? "").trim()).toBe(
        "validate-build-meta: FILE_READ_ERROR",
      );
    }
  });

  it("exits nonzero for future buildInstant beyond validation-time tolerance", () => {
    const futureInstant = new Date(Date.now() + 60_000).toISOString();
    const result = runCli(
      { BUILD_META_TOLERANCE_MS: "1000" },
      JSON.stringify({ buildInstant: futureInstant }),
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr.trim()).toBe(
      "validate-build-meta: FUTURE_BUILD_INSTANT",
    );
  });
});
