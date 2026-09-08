import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const HOOK_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_hooks",
  "abos.pb.js",
);

const MIGRATION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_migrations",
  "1788868800_abos.js",
);

const hookSource = readFileSync(HOOK_PATH, "utf8");
const migrationSource = readFileSync(MIGRATION_PATH, "utf8");

describe("abos.pb.js email normalization hooks", () => {
  it("normalizes stored email on create for abos before e.next()", () => {
    const createHook = hookSource.match(
      /onRecordCreate\s*\(\s*\(e\)\s*=>\s*\{[\s\S]*?\}\s*,\s*"abos"\s*\)/,
    )?.[0];
    expect(createHook).toBeDefined();
    expect(createHook).toMatch(/normalizeStoredEmail\(e\.record\)/);
    expect(createHook).toMatch(
      /normalizeStoredEmail\(e\.record\)[\s\S]*e\.next\(\)/,
    );
  });

  it("normalizes stored email on update for abos before e.next()", () => {
    const updateHook = hookSource.match(
      /onRecordUpdate\s*\(\s*\(e\)\s*=>\s*\{[\s\S]*?\}\s*,\s*"abos"\s*\)/,
    )?.[0];
    expect(updateHook).toBeDefined();
    expect(updateHook).toMatch(/normalizeStoredEmail\(e\.record\)/);
    expect(updateHook).toMatch(
      /normalizeStoredEmail\(e\.record\)[\s\S]*e\.next\(\)/,
    );
  });

  it("reads email, trims, lowercases, and sets it before persistence", () => {
    expect(hookSource).toMatch(/function normalizeStoredEmail\(record\)/);
    expect(hookSource).toMatch(/record\.getString\("email"\)/);
    expect(hookSource).toMatch(/email\.trim\(\)\.toLowerCase\(\)/);
    expect(hookSource).toMatch(/record\.set\("email"/);
  });
});

describe("abos.pb.js lease hook source", () => {
  it("registers a superuser-authenticated lease route", () => {
    expect(hookSource).toMatch(
      /routerAdd\(\s*["']POST["'],\s*["']\/api\/chreisplus\/abos\/\{id\}\/lease["']/,
    );
    expect(hookSource).toContain("requireSuperuserAuth");
  });

  it("uses app.runInTransaction for acquire, renew, and release", () => {
    expect(hookSource).toMatch(/runInTransaction\s*\(/);
    expect(hookSource).toMatch(/action\s*===\s*["']acquire["']/);
    expect(hookSource).toMatch(/action\s*===\s*["']renew["']/);
    expect(hookSource).toMatch(/action\s*===\s*["']release["']/);
  });

  it("stores lease response in an outer local because runInTransaction returns void", () => {
    expect(hookSource).toMatch(/let\s+result\s*=/);
    expect(hookSource).toMatch(
      /runInTransaction\s*\([\s\S]*result\s*=\s*\{\s*acquired/,
    );
    expect(hookSource).toMatch(
      /runInTransaction\s*\([\s\S]*result\s*=\s*\{\s*released/,
    );
    expect(hookSource).not.toMatch(
      /runInTransaction\s*\([\s\S]*?return\s+\{\s*acquired/,
    );
    expect(hookSource).toMatch(/return\s+result/);
  });

  it("acquires only when the lease is empty or expired", () => {
    expect(hookSource).toMatch(/versand_lease_token/);
    expect(hookSource).toMatch(/versand_lease_bis/);
    expect(hookSource).toMatch(/leaseExpired|expired|<=|getTime\(/);
  });

  it("treats missing or unparseable lease expiry as safely expired", () => {
    expect(hookSource).toMatch(/Number\.isNaN|isNaN/);
    expect(hookSource).toMatch(/!until|!token/);
  });

  it("releases only when the stored token equals the submitted token", () => {
    expect(hookSource).toMatch(
      /versand_lease_token[\s\S]*===[\s\S]*token|token[\s\S]*===[\s\S]*versand_lease_token/,
    );
  });

  it("returns only acquired, renewed, or released booleans", () => {
    expect(hookSource).toContain("acquired");
    expect(hookSource).toContain("renewed");
    expect(hookSource).toContain("released");
    expect(hookSource).not.toMatch(/PATCH|patch/);
  });

  it("pins lease TTL to five minutes on the server", () => {
    expect(hookSource).toMatch(/LEASE_MS\s*=\s*5\s*\*\s*60\s*\*\s*1000/);
  });
});

describe("abos.pb.js confirm hook source", () => {
  it("registers a superuser-authenticated confirm route", () => {
    expect(hookSource).toMatch(
      /routerAdd\(\s*["']POST["'],\s*["']\/api\/chreisplus\/abos\/\{id\}\/confirm["']/,
    );
    expect(hookSource).toContain("requireSuperuserAuth");
  });

  it("uses app.runInTransaction for first-time confirmation", () => {
    expect(hookSource).toMatch(/handleConfirmAction/);
    expect(hookSource).toMatch(/bestaetigt_am/);
    expect(hookSource).toMatch(/runInTransaction\s*\(/);
  });

  it("sets confirmation fields only while bestaetigt_am is empty", () => {
    expect(hookSource).toMatch(
      /bestaetigt_am[\s\S]*activated:\s*true|activated:\s*true[\s\S]*bestaetigt_am/,
    );
    expect(hookSource).toMatch(/activated:\s*false/);
  });

  it("returns only activation and status fields", () => {
    const confirmHandler = hookSource.match(
      /function handleConfirmAction[\s\S]*?^}/m,
    )?.[0];
    expect(confirmHandler).toBeDefined();
    expect(confirmHandler).toContain("activated");
    expect(confirmHandler).toContain("letzte_pruefung_am");
    expect(confirmHandler).toContain("naechster_lauf_am");
    expect(confirmHandler).toContain("ersetzt_abo_id");
    expect(confirmHandler).toContain("frequenz");
    expect(confirmHandler).not.toContain("email");
  });
});

describe("abos.pb.js bounce hook source", () => {
  it("registers superuser-authenticated bounce and reset routes", () => {
    expect(hookSource).toMatch(
      /routerAdd\(\s*["']POST["'],\s*["']\/api\/chreisplus\/abos\/\{id\}\/bounce["']/,
    );
    expect(hookSource).toMatch(
      /routerAdd\(\s*["']POST["'],\s*["']\/api\/chreisplus\/abos\/\{id\}\/bounce-reset["']/,
    );
    expect(hookSource).toContain("requireSuperuserAuth");
  });

  it("uses app.runInTransaction for bounce apply and grace reset", () => {
    expect(hookSource).toMatch(/function handleBounceAction/);
    expect(hookSource).toMatch(/function handleBounceResetAction/);
    expect(hookSource).toMatch(
      /handleBounceAction[\s\S]*runInTransaction\s*\(/,
    );
    expect(hookSource).toMatch(
      /handleBounceResetAction[\s\S]*runInTransaction\s*\(/,
    );
  });

  it("compares delivery keys and deletes at the third hard bounce", () => {
    expect(hookSource).toMatch(/letzter_versand_schluessel/);
    expect(hookSource).toMatch(/letzter_hard_bounce_schluessel/);
    expect(hookSource).toMatch(/nextCount\s*>=\s*3/);
    expect(hookSource).toMatch(/action:\s*"deleted_abo"/);
    expect(hookSource).toMatch(/action:\s*"duplicate"/);
  });

  it("returns only closed non-PII bounce outcomes", () => {
    const bounceHandler = hookSource.match(
      /function handleBounceAction[\s\S]*?^}/m,
    )?.[0];
    expect(bounceHandler).toBeDefined();
    expect(bounceHandler).toContain("incremented");
    expect(bounceHandler).toContain("rejected");
    expect(bounceHandler).not.toContain("email");
    expect(bounceHandler).not.toMatch(/return e\.json[\s\S]*delivery_key/);
  });

  it("rechecks grace boundary fields before resetting streak", () => {
    const resetHandler = hookSource.match(
      /function handleBounceResetAction[\s\S]*?^}/m,
    )?.[0];
    expect(resetHandler).toBeDefined();
    expect(resetHandler).toContain("letzter_versand_am");
    expect(resetHandler).toContain("BOUNCE_GRACE_MS");
    expect(resetHandler).toContain("hard_bounces");
  });
});

describe("1788868800_abos.js migration source", () => {
  it("creates admin-only abos with normalized exact indexes", () => {
    expect(migrationSource).toContain('name: "abos"');
    expect(migrationSource).toContain("listRule: null");
    expect(migrationSource).toContain("viewRule: null");
    expect(migrationSource).toContain("createRule: null");
    expect(migrationSource).toContain("updateRule: null");
    expect(migrationSource).toContain("deleteRule: null");
    expect(migrationSource).toContain(
      "CREATE UNIQUE INDEX idx_abos_exact ON abos (lower(email), filter_version, filter_pfad, frequenz)",
    );
    expect(migrationSource).toContain(
      "CREATE INDEX idx_abos_pending ON abos (bestaetigt_am, created)",
    );
    expect(migrationSource).toContain(
      "CREATE INDEX idx_abos_due ON abos (bestaetigt_am, naechster_lauf_am)",
    );
  });

  it("locks filter_version to integer 1", () => {
    expect(migrationSource).toMatch(/filter_version[\s\S]*onlyInt:\s*true/);
    expect(migrationSource).toMatch(/filter_version[\s\S]*min:\s*1/);
    expect(migrationSource).toMatch(/filter_version[\s\S]*max:\s*1/);
  });

  it("allows hard_bounces zero without PocketBase required semantics", () => {
    expect(migrationSource).toMatch(/hard_bounces[\s\S]*onlyInt:\s*true/);
    expect(migrationSource).toMatch(/hard_bounces[\s\S]*min:\s*0/);
    expect(migrationSource).not.toMatch(
      /name:\s*"hard_bounces"[\s\S]*required:\s*true/,
    );
  });
});
