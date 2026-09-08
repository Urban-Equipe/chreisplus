import { describe, expect, it, vi } from "vitest";

import { BatchGlobalError } from "../src/lib/abo/batch";
import { runAboBatchCli } from "../src/scripts/abo-batch";

describe("abo batch CLI", () => {
  it("emits env_invalid when dependency construction fails", async () => {
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);

    const code = await runAboBatchCli({
      readEnv: () => {
        throw new Error(
          "Missing required Abo environment variables: SMTP_PASS",
        );
      },
      resolveBuildInstant: vi.fn(),
      resolveInstanceDir: vi.fn(),
      createPb: vi.fn(),
      createMail: vi.fn(),
      pollBounces: vi.fn(),
      loadEntities: vi.fn(),
      loadKategorien: vi.fn(),
      loadQuartiere: vi.fn(),
      runBatch: vi.fn(),
      workerToken: () => "worker",
      now: () => new Date("2026-09-08T10:00:00.000Z"),
      envSource: {},
      cwd: "/tmp",
    });

    expect(code).toBe(1);
    expect(stdout.mock.calls[0]?.[0]).toBe(
      `${JSON.stringify({ ok: false, globalError: "env_invalid" })}\n`,
    );
    expect(JSON.stringify(stdout.mock.calls[0]?.[0])).not.toMatch(/SMTP_PASS/);
    stdout.mockRestore();
  });

  it("runs the batch when dependency construction succeeds", async () => {
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const summary = {
      ok: true,
      buildInstant: "2026-09-08T07:00:00.000Z",
      now: "2026-09-08T10:00:00.000Z",
      buildStale: false,
      pendingDeleted: 0,
      bounces: { fetched: 0, deleted: 0, quarantined: 0, errors: 0 },
      dueScanned: 0,
      noHitAdvanced: 0,
      sent: 0,
      skippedLease: 0,
      atLeastOnceRisk: 0,
      errors: [],
    };

    const code = await runAboBatchCli({
      readEnv: () =>
        ({
          pb: { baseUrl: "http://127.0.0.1:8090", createToken: "token" },
          smtp: {
            host: "mail.example.org",
            port: 587,
            user: "user",
            pass: "pass",
            from: "noreply@example.org",
          },
          publicOrigin: "https://stadt.example.org",
          base: "/",
          rateLimitSalt: "salt",
          keys: {
            current: { id: "k1", secret: "a".repeat(32) },
          },
          bounce: {
            local: "bounce",
            domain: "bounce.example.org",
            address: "bounce@bounce.example.org",
          },
          imap: {
            host: "imap.example.org",
            port: 993,
            user: "imap",
            pass: "pass",
            tls: true,
          },
        }) as never,
      resolveBuildInstant: () => new Date("2026-09-08T07:00:00.000Z"),
      resolveInstanceDir: () => "/tmp/instance",
      createPb: vi.fn(),
      createMail: vi.fn(),
      pollBounces: vi.fn(),
      loadEntities: vi.fn(),
      loadKategorien: vi.fn().mockReturnValue([]),
      loadQuartiere: vi.fn().mockReturnValue([]),
      runBatch: vi.fn().mockResolvedValue(summary),
      workerToken: () => "worker",
      now: () => new Date("2026-09-08T10:00:00.000Z"),
      envSource: {},
      cwd: "/tmp",
    });

    expect(code).toBe(0);
    expect(stdout.mock.calls[0]?.[0]).toBe(`${JSON.stringify(summary)}\n`);
    stdout.mockRestore();
  });

  it("emits partial summary with globalError when dataset load fails after cleanup", async () => {
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    const summary = {
      ok: false,
      globalError: "dataset_load_failed" as const,
      buildInstant: "2026-09-08T07:00:00.000Z",
      now: "2026-09-08T10:00:00.000Z",
      buildStale: false,
      pendingDeleted: 1,
      bounces: { fetched: 2, deleted: 1, quarantined: 0, errors: 0 },
      dueScanned: 0,
      noHitAdvanced: 0,
      sent: 0,
      skippedLease: 0,
      atLeastOnceRisk: 0,
      errors: [],
    };

    const code = await runAboBatchCli({
      readEnv: () =>
        ({
          pb: { baseUrl: "http://127.0.0.1:8090", createToken: "token" },
          smtp: {
            host: "mail.example.org",
            port: 587,
            user: "user",
            pass: "pass",
            from: "noreply@example.org",
          },
          publicOrigin: "https://stadt.example.org",
          base: "/",
          rateLimitSalt: "salt",
          keys: {
            current: { id: "k1", secret: "a".repeat(32) },
          },
          bounce: {
            local: "bounce",
            domain: "bounce.example.org",
            address: "bounce@bounce.example.org",
          },
          imap: {
            host: "imap.example.org",
            port: 993,
            user: "imap",
            pass: "pass",
            tls: true,
          },
        }) as never,
      resolveBuildInstant: () => new Date("2026-09-08T07:00:00.000Z"),
      resolveInstanceDir: () => "/tmp/instance",
      createPb: vi.fn(),
      createMail: vi.fn(),
      pollBounces: vi.fn(),
      loadEntities: vi.fn(),
      loadKategorien: vi.fn(),
      loadQuartiere: vi.fn(),
      runBatch: vi.fn().mockResolvedValue(summary),
      workerToken: () => "worker",
      now: () => new Date("2026-09-08T10:00:00.000Z"),
      envSource: {},
      cwd: "/tmp",
    });

    expect(code).toBe(1);
    expect(stdout.mock.calls[0]?.[0]).toBe(`${JSON.stringify(summary)}\n`);
    stdout.mockRestore();
  });

  it("emits deployment_paths_invalid when deployment validation fails", async () => {
    const stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);

    const code = await runAboBatchCli({
      readEnv: () =>
        ({
          pb: { baseUrl: "http://127.0.0.1:8090", createToken: "token" },
          smtp: {
            host: "mail.example.org",
            port: 587,
            user: "user",
            pass: "pass",
            from: "noreply@example.org",
          },
          publicOrigin: "https://stadt.example.org",
          base: "/",
          rateLimitSalt: "salt",
          keys: {
            current: { id: "k1", secret: "a".repeat(32) },
          },
          bounce: {
            local: "bounce",
            domain: "bounce.example.org",
            address: "bounce@bounce.example.org",
          },
          imap: {
            host: "imap.example.org",
            port: 993,
            user: "imap",
            pass: "pass",
            tls: true,
          },
        }) as never,
      resolveBuildInstant: () => new Date("2026-09-08T07:00:00.000Z"),
      resolveInstanceDir: () => "/tmp/instance",
      createPb: vi.fn(),
      createMail: vi.fn(),
      pollBounces: vi.fn(),
      loadEntities: vi.fn(),
      loadKategorien: vi.fn(),
      loadQuartiere: vi.fn(),
      runBatch: vi
        .fn()
        .mockRejectedValue(new BatchGlobalError("deployment_paths_invalid")),
      workerToken: () => "worker",
      now: () => new Date("2026-09-08T10:00:00.000Z"),
      envSource: {},
      cwd: "/tmp",
    });

    expect(code).toBe(1);
    expect(stdout.mock.calls[0]?.[0]).toBe(
      `${JSON.stringify({ ok: false, globalError: "deployment_paths_invalid" })}\n`,
    );
    stdout.mockRestore();
  });
});
