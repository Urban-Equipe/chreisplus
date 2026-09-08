import { describe, expect, it } from "vitest";

import {
  aboAbsoluteUrl,
  aboListViewUrl,
  readBasePath,
  validateDeploymentPaths,
} from "../src/lib/abo/paths";

describe("readBasePath", () => {
  it("defaults to root", () => {
    expect(readBasePath(undefined)).toBe("/");
    expect(readBasePath("")).toBe("/");
  });

  it("normalizes subpaths with leading and trailing slashes", () => {
    expect(readBasePath("portal")).toBe("/portal/");
    expect(readBasePath("/portal")).toBe("/portal/");
  });
});

describe("aboAbsoluteUrl", () => {
  it("builds root and subpath URLs from validated origin", () => {
    expect(
      aboAbsoluteUrl(
        "https://stadt.example.org",
        "/",
        "/de/abo/verwalten/?token=t",
      ),
    ).toBe("https://stadt.example.org/de/abo/verwalten/?token=t");
    expect(
      aboAbsoluteUrl(
        "https://stadt.example.org/",
        "/portal/",
        "/de/abo/verwalten/?token=t",
      ),
    ).toBe("https://stadt.example.org/portal/de/abo/verwalten/?token=t");
  });
});

describe("aboListViewUrl", () => {
  it("preserves filter paths under the configured base", () => {
    expect(
      aboListViewUrl(
        "https://stadt.example.org",
        "/portal/",
        "/aktivitaet/kategorie/food/",
      ),
    ).toBe(
      "https://stadt.example.org/portal/de/liste/aktivitaet/kategorie/food/",
    );
  });
});

describe("validateDeploymentPaths", () => {
  it("requires HTTPS in production", () => {
    expect(() =>
      validateDeploymentPaths("http://stadt.example.org", "/", {
        isProd: true,
      }),
    ).toThrow(/deployment_paths_invalid/);
  });

  it("accepts HTTPS origins with supported subpaths", () => {
    expect(() =>
      validateDeploymentPaths("https://stadt.example.org", "/portal/", {
        isProd: true,
      }),
    ).not.toThrow();
  });
});
