import { describe, expect, it } from "vitest";
import { quelleLinkText } from "../src/lib/detail/format";
import {
  isPublicWebpage,
  publicQuelleHref,
} from "../src/lib/detail/quelle-href";
import { indexById } from "../src/lib/detail/related";
import type { JoinedEntity } from "../src/lib/types";

function entity(
  over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    external_id: "x",
    source: "src-a",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "aktivitaet",
    slug: "s",
    titel: { de: "T" },
    ...over,
  };
}

const org = entity({
  id: "og_src-a",
  entitaet: "organisation",
  slug: "src-a",
  name: "Quelle A",
  website: "https://verein.example",
  titel: undefined,
});

describe("isPublicWebpage", () => {
  it("accepts http(s) pages", () => {
    expect(isPublicWebpage("https://gz-example.test/gz-x/angebote/yoga/")).toBe(
      true,
    );
    expect(isPublicWebpage("http://example.org/agenda")).toBe(true);
  });

  it("rejects calendar files and non-web schemes", () => {
    expect(isPublicWebpage("https://8004.example/api/events.ics")).toBe(false);
    expect(isPublicWebpage("https://cal.example/basic.ICS")).toBe(false);
    expect(isPublicWebpage("https://www.example.org/ical.php?id=6645")).toBe(
      false,
    );
    expect(isPublicWebpage("https://stolze.example/events/?ical=1")).toBe(
      false,
    );
    expect(isPublicWebpage("https://stolze.example/events/?ical=true")).toBe(
      false,
    );
    expect(isPublicWebpage("file:kalender.ics")).toBe(false);
    expect(isPublicWebpage("javascript:alert(1)")).toBe(false);
    expect(isPublicWebpage("not a url")).toBe(false);
  });
});

describe("publicQuelleHref", () => {
  it("prefers weblokalisierung over an ics source_url", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
      organisation_id: "og_src-a",
    });
    expect(publicQuelleHref(event, indexById([event, org]))).toBe(
      "https://8004.example/events/ping",
    );
  });

  it("skips ical.php weblokalisierung and uses listing source_url", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://www.example.org/ical.php?id=6645",
      source_url: "https://www.example.org/agenda",
    });
    expect(publicQuelleHref(event, indexById([event]))).toBe(
      "https://www.example.org/agenda",
    );
  });

  it("skips ?ical=1 weblokalisierung", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://x.example/events/?ical=1",
      source_url: "https://x.example/",
    });
    expect(publicQuelleHref(event, indexById([event]))).toBe(
      "https://x.example/",
    );
  });

  it("falls back to organisation website when source_url is file:", () => {
    const event = entity({
      id: "ak_1",
      source_url: "file:kalender.ics",
      organisation_id: "og_src-a",
    });
    expect(publicQuelleHref(event, indexById([event, org]))).toBe(
      "https://verein.example",
    );
  });

  it("falls back to og_{source} when organisation_id is absent", () => {
    const orteOrg = entity({
      id: "og_orte",
      external_id: "orte:orte",
      source: "orte",
      entitaet: "organisation",
      slug: "orte",
      name: "Test Org",
      website: "https://example.org",
      titel: undefined,
    });
    const treffpunkt = entity({
      id: "tp_1",
      entitaet: "treffpunkt",
      source: "orte",
      source_url: "file:treffpunkte.json",
    });
    expect(publicQuelleHref(treffpunkt, indexById([treffpunkt, orteOrg]))).toBe(
      "https://example.org",
    );
  });

  it("uses catalog source_url when that is a webpage", () => {
    const park = entity({
      id: "tp_1",
      entitaet: "treffpunkt",
      source_url: "https://data.example.org/dataset/geo_park",
    });
    expect(publicQuelleHref(park, indexById([park]))).toBe(
      "https://data.example.org/dataset/geo_park",
    );
  });

  it("returns null when nothing is a public page", () => {
    const event = entity({
      id: "ak_1",
      source_url: "file:kalender.ics",
    });
    expect(publicQuelleHref(event, indexById([event]))).toBeNull();
  });

  it("quelleLinkText uses the chosen href hostname", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://gz-example.test/gz-x/angebote/yoga/",
      source_url: "https://gz-example.test/",
    });
    const href = publicQuelleHref(event, indexById([event]));
    expect(href).not.toBeNull();
    expect(quelleLinkText(href as string)).toBe("gz-example.test");
  });
});
