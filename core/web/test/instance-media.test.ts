import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { syncInstanceMedia } from "../src/integrations/instance-media";
import { entityMediaUrl } from "../src/lib/media-url";

describe("syncInstanceMedia", () => {
  let root: string;
  let instanceDir: string;
  let publicDir: string;

  afterEach(() => {
    if (root !== undefined) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  function writeTestFile(path: string, contents: string) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }

  function setup() {
    root = mkdtempSync(join(tmpdir(), "instance-media-"));
    instanceDir = join(root, "instance");
    publicDir = join(root, "public");
    mkdirSync(publicDir, { recursive: true });
  }

  it("replaces generated public images from the selected instance", () => {
    setup();
    writeTestFile(join(publicDir, "bilder/stale.jpg"), "stale");
    writeTestFile(join(instanceDir, "data/bilder/source/a.jpg"), "current");
    syncInstanceMedia(instanceDir, publicDir);
    expect(existsSync(join(publicDir, "bilder/stale.jpg"))).toBe(false);
    expect(readFileSync(join(publicDir, "bilder/source/a.jpg"), "utf8")).toBe(
      "current",
    );
  });

  it("leaves other public assets untouched", () => {
    setup();
    writeTestFile(join(publicDir, "karte/basemap-style.json"), "map");
    syncInstanceMedia(instanceDir, publicDir);
    expect(
      readFileSync(join(publicDir, "karte/basemap-style.json"), "utf8"),
    ).toBe("map");
  });

  it("removes stale generated public/bilder when the instance has no source directory", () => {
    setup();
    writeTestFile(join(publicDir, "bilder/stale.jpg"), "stale");
    syncInstanceMedia(instanceDir, publicDir);
    expect(existsSync(join(publicDir, "bilder/stale.jpg"))).toBe(false);
  });
});

describe("entityMediaUrl", () => {
  it("accepts canonical /bilder/ paths and rebases them under CHREISPLUS_BASE", () => {
    expect(entityMediaUrl("/bilder/source/a.jpg", "/")).toBe(
      "/bilder/source/a.jpg",
    );
    expect(entityMediaUrl("/bilder/source/a.jpg", "/portal/")).toBe(
      "/portal/bilder/source/a.jpg",
    );
  });

  it("rejects traversal, foreign prefixes and unsafe schemes", () => {
    expect(entityMediaUrl("../bilder/a.jpg", "/")).toBeNull();
    expect(entityMediaUrl("/theme-assets/a.png", "/")).toBeNull();
    expect(entityMediaUrl("javascript:alert(1)", "/")).toBeNull();
    expect(entityMediaUrl("/bilder/../etc/passwd", "/")).toBeNull();
    expect(entityMediaUrl("/bilder/x\\y.jpg", "/")).toBeNull();
    expect(entityMediaUrl("/bilder/%2e%2e/secret.jpg", "/")).toBeNull();
    expect(entityMediaUrl("/bilder/%252e%252e/secret.jpg", "/")).toBeNull();
  });

  it("rejects edge whitespace and control characters like local-image gating", () => {
    expect(entityMediaUrl(" /bilder/x.jpg", "/")).toBeNull();
    expect(entityMediaUrl("/bilder/x.jpg ", "/")).toBeNull();
    expect(entityMediaUrl("/bilder/x\t.jpg", "/")).toBeNull();
  });

  it("accepts harmless encoded filename dots but not encoded parent traversal", () => {
    expect(entityMediaUrl("/bilder/file%2ename.jpg", "/")).toBe(
      "/bilder/file%2ename.jpg",
    );
    expect(entityMediaUrl("/bilder/gr%C3%BCn.jpg", "/")).toBe(
      "/bilder/gr%C3%BCn.jpg",
    );
    expect(entityMediaUrl("/bilder/%2e%2e/secret.jpg", "/")).toBeNull();
  });
});
