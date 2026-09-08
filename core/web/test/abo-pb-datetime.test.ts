import { describe, expect, it } from "vitest";

import {
  assertFiniteInstant,
  formatPbDateTime,
  parseStoredInstant,
} from "../src/lib/abo/pb-datetime";

describe("formatPbDateTime", () => {
  it("formats PocketBase 0.40.2 datetimes with a space instead of T", () => {
    expect(formatPbDateTime(new Date("2026-09-08T07:00:00.000Z"))).toBe(
      "2026-09-08 07:00:00.000Z",
    );
  });

  it("rejects non-finite instants", () => {
    expect(() => formatPbDateTime(new Date("invalid"))).toThrow(
      /Invalid instant/,
    );
  });
});

describe("parseStoredInstant", () => {
  it("parses ISO and PocketBase space datetimes", () => {
    expect(parseStoredInstant("2026-09-08T07:00:00.000Z")?.toISOString()).toBe(
      "2026-09-08T07:00:00.000Z",
    );
    expect(parseStoredInstant("2026-09-08 07:00:00.000Z")?.toISOString()).toBe(
      "2026-09-08T07:00:00.000Z",
    );
  });

  it("returns null for empty or invalid values", () => {
    expect(parseStoredInstant(null)).toBeNull();
    expect(parseStoredInstant("")).toBeNull();
    expect(parseStoredInstant("not-a-date")).toBeNull();
  });
});

describe("assertFiniteInstant", () => {
  it("accepts finite Date values", () => {
    const instant = new Date("2026-09-08T07:00:00.000Z");
    expect(assertFiniteInstant(instant, "buildInstant")).toBe(instant);
  });

  it("rejects invalid instants", () => {
    expect(() => assertFiniteInstant(new Date("invalid"), "now")).toThrow(
      /finite instant/,
    );
  });
});
