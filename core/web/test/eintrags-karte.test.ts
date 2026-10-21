import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  cardCircleLayout,
  cardModel,
  pickIllustrationPath,
} from "../src/lib/liste/card";
import { serializeCssUrl } from "../src/lib/theme/asset-url";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import { isLocalImageSrc } from "../src/lib/theme/resolve-image";
import type { JoinedEntity } from "../src/lib/types";
import { webRoot } from "./helpers/build-harness";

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

const SEASON_HEX =
  /#(?:F1471D|305C13|F9A70D|FBC707|33BBB4|F89A83|F799D1|6A7D98|A884C1|EC008C|2E3192|771014)/i;

function assertCategoryIconSvg(relativePath: string): void {
  const svg = readFileSync(relativePath, "utf8");
  expect(svg).toContain("<svg");
  expect(svg).toContain('viewBox="0 0 1200 1200"');
  expect(svg).toContain("<path");
  expect(svg).not.toMatch(SEASON_HEX);
}

describe("EintragsKarte theming", () => {
  it("renders media, category icon chips, and marker source link", () => {
    const component = readFileSync(
      join(webRoot, "src/components/EntryCard.astro"),
      "utf8",
    );

    expect(component).toContain('class="entry-card"');
    expect(component).toContain('class="entry-card__media"');
    expect(component).toContain('class="entry-card__body"');
    expect(component).toContain("<CategoryIconChip");
    expect(component).toContain("model.categoryIcons");
    expect(component).toContain("model.categoryIcons.length > 0");
    expect(component).not.toContain("eintrags-karte__badge");
    expect(component).toContain('class="marker-link"');
    expect(component).not.toContain("Quelle:");
    expect(component).not.toContain("model.categories");
    expect(component).not.toContain("model.place");
    expect(component).not.toContain("model.times");
    expect(component).not.toContain("wiederholung");
    expect(component).toContain("model.quartier");
    expect(component).toContain("model.quartierSeason");
    expect(component).toContain("--color-season-");
    expect(component).not.toContain("model.quartierHref");
    expect(component).not.toContain('<a class="marker-link"');
    expect(component).toContain("<span");
    expect(component).not.toContain("model.quelleHref");
    expect(component).toContain("timeOverlay");
    expect(component).toContain('class="entry-card__time"');
    expect(component).toContain('class="entry-card__illustration"');
    expect(component).toContain("model.illustrationSrc");
    expect(component).toContain("timeOverlay.startIso");
    expect(component).toContain("timeOverlay.endeIso");
  });

  it("does not require timeOverlay on list cards", () => {
    const liste = readFileSync(
      join(webRoot, "src/components/ListeSeite.astro"),
      "utf8",
    );
    const karte = readFileSync(
      join(webRoot, "src/components/KarteSeite.astro"),
      "utf8",
    );
    expect(liste).not.toContain("timeOverlay");
    expect(karte).not.toContain("timeOverlay");
  });

  it("places the time overlay top-right on media with paper fill and ink border", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const rule = /\.entry-card__time\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("position: absolute;");
    expect(rule).toContain("top: 0.75rem;");
    expect(rule).toContain("right: 0.75rem;");
    expect(rule).toContain("pointer-events: none;");
    expect(rule).toContain("background: var(--color-paper");
    expect(rule).toContain("color: var(--color-ink");
    expect(rule).toContain("border: 2px solid var(--color-ink");
    expect(rule).toContain("border-radius: 0;");
    expect(rule).toContain("font-weight: 900");
    expect(rule).toContain("font-variant-numeric: tabular-nums");
  });

  it("stretches the title link across the card and stacks the hostname above it", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const cardRule = /\.entry-card\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const bodyRule = /\.entry-card__body\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const overlayRule =
      /\.entry-card__body\s+:is\(h2,\s*h3,\s*h4\)\s+a::after\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    const markerRule =
      /\.entry-card\s+\.marker-link\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const chipsRule = /\.entry-card__chips\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(cardRule).toContain("position: relative;");
    expect(bodyRule).toContain("gap: 0.5rem;");
    expect(bodyRule).toContain("padding: 1rem;");
    expect(overlayRule).toContain('content: "";');
    expect(overlayRule).toContain("position: absolute;");
    expect(overlayRule).toContain("inset: 0;");
    expect(overlayRule).toContain("z-index: 1;");
    expect(markerRule).toContain("pointer-events: none;");
    expect(markerRule).toContain("position: relative;");
    expect(markerRule).toContain("z-index: 2;");
    expect(chipsRule).toContain("pointer-events: none;");
  });

  it("renders the marker brush behind ink text at 40% fill", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const rule =
      /^\.marker-link,\s*\.start-titel__mark\s*\{([^}]*)\}/m.exec(css)?.[1] ??
      "";
    const brush =
      /^\.marker-link::before,\s*\.start-titel__mark::before\s*\{([^}]*)\}/m.exec(
        css,
      )?.[1] ?? "";

    expect(rule).toContain("color: var(--color-ink, #231f20);");
    expect(rule).not.toContain("mask-image");
    expect(brush).toContain(
      "var(--marker-bg, var(--color-type-aktivitaet-marker)) 40%",
    );
    expect(brush).toContain('url("./marker-brush.svg")');
    expect(brush).toContain("z-index: -1;");
    expect(css).toMatch(
      /\.start-titel__mark\s*\{[^}]*--marker-bg:\s*var\(--color-season-3\)/s,
    );
    expect(css).toMatch(/^\.marker-link\s*\{[^}]*font-weight:\s*400/m);
    expect(brush).toContain("mask-size: 128% 100%");
    expect(rule).not.toContain("border: 1px solid");
  });

  it("uses the fibrous even-odd brush mask, not a smooth blob", () => {
    const svg = readFileSync(
      join(webRoot, "src/styles/marker-brush.svg"),
      "utf8",
    );

    expect(svg).toContain('viewBox="0 0 945 358"');
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).not.toContain('fill-rule="nonzero"');
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).not.toContain("s2.svgbox.net");
  });

  it("outlines icon chips on tint cards with the marker-text token (WCAG 1.4.11 gated in assertSeasonPairs)", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const rule =
      /\.entry-card__chips\s+\.category-icon-chip\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";

    expect(rule).toContain("background: var(--color-paper, #fff);");
    expect(rule).toContain(
      "border: 2px solid var(--card-type-text, var(--color-type-aktivitaet-text));",
    );
    expect(rule).toContain("box-sizing: border-box;");
    expect(rule).toContain(
      "color: var(--card-type-text, var(--color-type-aktivitaet-text));",
    );
  });

  it("drops the card lift when motion is reduced", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const start = css.indexOf("(prefers-reduced-motion: reduce)");
    const slice = css.slice(start, start + 900);

    expect(slice).toContain(".entry-card:hover:not(:has(a:focus-visible))");
    expect(slice).toContain("transform: none");
  });

  it("keeps the non-colour hover and focus cue on marker links", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const rule =
      /\.marker-link:hover,\s*\.marker-link:focus-visible\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";

    expect(rule).not.toContain("text-decoration: underline;");
    expect(css).toMatch(
      /\.marker-link:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--focus-color/s,
    );
  });

  it("gives every detail type a themed hero and marker link", () => {
    for (const typeKey of ["ressource", "treffpunkt"]) {
      const page = readFileSync(
        join(webRoot, `src/pages/de/${typeKey}/[slug].astro`),
        "utf8",
      );

      expect(page).toContain('class="detail-hero');
      expect(page).toContain('class="marker-link"');
      expect(page).toContain("<ThemeStyles />");
    }

    const aktivitaet = readFileSync(
      join(webRoot, "src/pages/de/aktivitaet/[slug].astro"),
      "utf8",
    );
    expect(aktivitaet).toContain('class="detail-hero__bild');
    expect(aktivitaet).toContain("<ThemeStyles />");

    for (const typeKey of ["ressource", "treffpunkt", "aktivitaet"]) {
      const page = readFileSync(
        join(webRoot, `src/pages/de/${typeKey}/[slug].astro`),
        "utf8",
      );
      expect(page).toContain("detail-hero__media");
      expect(page).toContain("BildNachweis");
    }
  });

  it("pins the Bildnachweis control on the detail hero photo", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    expect(css).toMatch(/\.detail-hero__media\s*\{[^}]*position:\s*relative/s);
    expect(css).toMatch(/\.bild-nachweis\s*\{[^}]*position:\s*absolute/s);
  });
});

describe("cardModel categoryIcons", () => {
  const labels = new Map([
    ["essen", "Essen"],
    ["machen", "Machen"],
    ["lernen", "Lernen"],
    ["spielen", "Spielen"],
    ["treffen", "Treffen"],
  ]);
  const assets = {
    icons: {
      essen: "theme/assets/icons/essen.svg",
      machen: "theme/assets/icons/machen.svg",
      lernen: "theme/assets/icons/lernen.svg",
      spielen: "theme/assets/icons/spielen.svg",
      treffen: "theme/assets/icons/treffen.svg",
    },
    fallbacks: {},
  };

  it("exposes the first three category icons with themed URLs", () => {
    const multi = entity({
      id: "ak_multi",
      kategorien: ["essen", "machen", "lernen", "spielen"],
    });
    const model = cardModel(multi, [multi], labels, "/", null, assets);

    expect(model.categoryIcons).toEqual([
      { key: "essen", label: "Essen", src: "/theme-assets/icons/essen.svg" },
      { key: "machen", label: "Machen", src: "/theme-assets/icons/machen.svg" },
      { key: "lernen", label: "Lernen", src: "/theme-assets/icons/lernen.svg" },
    ]);
    expect(model.categories).toHaveLength(4);
  });

  it("returns null src when no icon is configured for a category key", () => {
    const partialAssets = {
      icons: { essen: "theme/assets/icons/essen.svg" },
      fallbacks: {},
    };
    const mixed = entity({
      id: "ak_mixed",
      kategorien: ["essen", "spielen"],
    });
    const model = cardModel(mixed, [mixed], labels, "/", null, partialAssets);

    expect(model.categoryIcons).toEqual([
      { key: "essen", label: "Essen", src: "/theme-assets/icons/essen.svg" },
      { key: "spielen", label: "Spielen", src: null },
    ]);
  });

  it("puts the Ressourcenart icon ahead of class icons", () => {
    const ressourceAssets = {
      icons: {
        raeume: "theme/assets/icons/raum_mieten.svg",
        essen: "theme/assets/icons/essen.svg",
        machen: "theme/assets/icons/machen.svg",
        lernen: "theme/assets/icons/lernen.svg",
      },
      fallbacks: {},
    };
    const kueche = entity({
      id: "rs_kueche",
      entitaet: "ressource",
      ressourcenart: "raeume",
      kategorien: ["essen", "machen", "lernen"],
    });
    const model = cardModel(
      kueche,
      [kueche],
      labels,
      "/",
      null,
      ressourceAssets,
    );

    expect(model.categoryIcons).toEqual([
      {
        key: "raeume",
        label: "Räume",
        src: "/theme-assets/icons/raum_mieten.svg",
      },
      { key: "essen", label: "Essen", src: "/theme-assets/icons/essen.svg" },
      { key: "machen", label: "Machen", src: "/theme-assets/icons/machen.svg" },
    ]);
    expect(model.categories.map((category) => category.key)).toEqual([
      "essen",
      "machen",
      "lernen",
    ]);
  });

  it("prefixes themed icon URLs with the site base", () => {
    const one = entity({ id: "ak_one", kategorien: ["essen"] });
    const model = cardModel(one, [one], labels, "/portal/", null, assets);

    expect(model.categoryIcons[0]?.src).toBe(
      "/portal/theme-assets/icons/essen.svg",
    );
  });

  it("returns null src for off-origin configured icon URLs", () => {
    const evilAssets = {
      icons: {
        essen: "https://evil.example/icon.svg",
        machen: "//cdn.example/machen.svg",
      },
      fallbacks: {},
    };
    const mixed = entity({
      id: "ak_evil",
      kategorien: ["essen", "machen"],
    });
    const model = cardModel(mixed, [mixed], labels, "/", null, evilAssets);

    expect(model.categoryIcons).toEqual([
      { key: "essen", label: "Essen", src: null },
      { key: "machen", label: "Machen", src: null },
    ]);
    expect(isLocalImageSrc("https://evil.example/icon.svg")).toBe(false);
    expect(isLocalImageSrc("//cdn.example/machen.svg")).toBe(false);
  });

  it("gates categoryIcons with the local URL rule", () => {
    const unsafeAssets = {
      icons: {
        essen: "https://evil.example/icon.svg",
        machen: "//cdn.example/machen.svg",
        lernen: "javascript:alert(1)",
      },
      fallbacks: {},
    };
    const unsafe = entity({
      id: "ak_unsafe",
      kategorien: ["essen", "machen", "lernen"],
    });
    const unsafeModel = cardModel(
      unsafe,
      [unsafe],
      labels,
      "/",
      null,
      unsafeAssets,
    );

    expect(unsafeModel.categoryIcons[0]?.src).toBeNull();

    const safe = entity({ id: "ak_safe", kategorien: ["essen"] });
    const safeModel = cardModel(safe, [safe], labels, "/portal/", null, assets);

    expect(safeModel.categoryIcons[0]?.src).toBe(
      "/portal/theme-assets/icons/essen.svg",
    );
  });
});

describe("card circle layout", () => {
  it("keeps one of two layouts for the same entity", () => {
    expect(cardCircleLayout("ak_meal")).toBe(cardCircleLayout("ak_meal"));
    expect(["a", "b"]).toContain(cardCircleLayout("ak_meal"));
    expect(cardCircleLayout("ak_meal")).not.toBe(cardCircleLayout("ak_other"));
  });
});

describe("cardModel category illustrations", () => {
  const labels = new Map([
    ["essen", "Essen"],
    ["spielen", "Spielen"],
  ]);
  const drawings = {
    icons: {},
    fallbacks: {},
    illustrations: {
      essen: ["theme/assets/illustrations/essen.svg"],
      spielen: [
        "theme/assets/illustrations/spielen-1.svg",
        "theme/assets/illustrations/spielen-2.svg",
      ],
    },
  };

  it("covers an imageless card with the primary category drawing", () => {
    const meal = entity({ id: "ak_meal", kategorien: ["essen", "spielen"] });
    const model = cardModel(meal, [meal], labels, "/", null, drawings);

    expect(model.image).toEqual({ kind: "tint" });
    expect(model.illustrationSrc).toBe("/theme-assets/illustrations/essen.svg");
  });

  it("keeps a photo in front of the category drawing", () => {
    const meal = entity({
      id: "ak_photo",
      kategorien: ["essen"],
      bilder: [{ bild_url: "/activity.webp" }],
    });
    const model = cardModel(meal, [meal], labels, "/", null, drawings);

    expect(model.image).toEqual({
      kind: "url",
      src: "/activity.webp",
      alt: "T",
    });
    expect(model.illustrationSrc).toBeNull();
  });

  it("leaves detail heroes on the plain tint", () => {
    const meal = entity({ id: "ak_detail", kategorien: ["essen"] });
    const model = cardModel(
      meal,
      [meal],
      labels,
      "/",
      null,
      drawings,
      "detail",
    );

    expect(model.image).toEqual({ kind: "tint" });
    expect(model.illustrationSrc).toBeNull();
  });

  it("picks one Spielen drawing stably from the entity id", () => {
    const first = entity({ id: "ak_play_a", kategorien: ["spielen"] });
    const again = entity({ id: "ak_play_a", kategorien: ["spielen"] });
    const other = entity({ id: "ak_play_b", kategorien: ["spielen"] });

    const firstSrc = cardModel(
      first,
      [first],
      labels,
      "/",
      null,
      drawings,
    ).illustrationSrc;
    const againSrc = cardModel(
      again,
      [again],
      labels,
      "/",
      null,
      drawings,
    ).illustrationSrc;
    const otherSrc = cardModel(
      other,
      [other],
      labels,
      "/",
      null,
      drawings,
    ).illustrationSrc;

    expect(firstSrc).toBe(againSrc);
    expect(firstSrc).toMatch(/spielen-[12]\.svg$/);
    expect(otherSrc).toMatch(/spielen-[12]\.svg$/);
    expect(
      pickIllustrationPath(drawings.illustrations.spielen, "ak_play_a"),
    ).toBe(firstSrc?.replace("/theme-assets/", "theme/assets/"));
  });

  it("rejects a foreign illustration URL", () => {
    const meal = entity({ id: "ak_foreign", kategorien: ["essen"] });
    const model = cardModel(meal, [meal], labels, "/", null, {
      icons: {},
      fallbacks: {},
      illustrations: { essen: ["https://evil.example/essen.svg"] },
    });

    expect(model.illustrationSrc).toBeNull();
  });
});

describe("CategoryIconChip", () => {
  it("renders accessible non-interactive chips with a neutral fallback mark", () => {
    const chip = readFileSync(
      join(webRoot, "src/components/CategoryIconChip.astro"),
      "utf8",
    );
    const imgTag = "<" + "img";

    expect(chip).toContain('class="category-icon-chip"');
    expect(chip).toContain("title={icon.label}");
    expect(chip).toContain('class="visually-hidden"');
    expect(chip).toContain("{icon.label}");
    expect(chip).toContain('aria-hidden="true"');
    expect(chip).toContain("M12 3v18M3 12h18M6 6l12 12M18 6 6 18");
    expect(chip).not.toContain("<button");
    expect(chip).not.toContain("<a ");
    expect(chip.includes(imgTag)).toBe(false);
  });

  it("tints configured icons via currentColor mask, not an external image tag", () => {
    const chip = readFileSync(
      join(webRoot, "src/components/CategoryIconChip.astro"),
      "utf8",
    );
    const imgTag = "<" + "img";

    expect(chip).toContain("serializeCssUrl(icon.src)");
    expect(chip).toContain(
      '--category-icon-mask:url("${serializeCssUrl(icon.src)}")',
    );
    expect(chip).toContain("background-color: currentColor");
    expect(chip).toContain("mask-image: var(--category-icon-mask)");
    expect(chip).toContain("mask-mode: alpha");
    expect(chip).toContain("-webkit-mask-image: var(--category-icon-mask)");
    expect(chip.includes(imgTag)).toBe(false);
    expect(serializeCssUrl('/theme-assets/x"mask\\test.svg')).toBe(
      '/theme-assets/x\\"mask\\\\test.svg',
    );
  });

  it("gives the fallback SVG intrinsic currentColor stroke semantics", () => {
    const chip = readFileSync(
      join(webRoot, "src/components/CategoryIconChip.astro"),
      "utf8",
    );

    expect(chip).toContain('fill="none"');
    expect(chip).toContain('stroke="currentColor"');
    expect(chip).toContain('stroke-linecap="round"');
    expect(chip).toContain('stroke-linejoin="round"');
    expect(chip).toContain('stroke-width="2"');
  });

  it("hides the accessible label visually without display:none", () => {
    const chip = readFileSync(
      join(webRoot, "src/components/CategoryIconChip.astro"),
      "utf8",
    );
    const style = /<style>([\s\S]*?)<\/style>/.exec(chip)?.[1] ?? "";

    expect(style).toContain(".visually-hidden");
    expect(style).toContain("clip-path: inset(50%)");
    expect(style).toContain("position: absolute");
    expect(style).not.toContain("display: none");
    expect(style).not.toContain("display:none");
  });
});

describe("category icon assets", () => {
  it("maps every instance category key explicitly in theme.yml", () => {
    resetThemeCache();
    const zuerich = loadTheme(resolve(__dirname, "../../../instance-zuerich"));
    expect(zuerich.assets.illustrations).toEqual({
      essen: ["theme/assets/illustrations/essen.svg"],
      lernen: ["theme/assets/illustrations/lernen.svg"],
      machen: ["theme/assets/illustrations/machen.svg"],
      spielen: [
        "theme/assets/illustrations/spielen-1.svg",
        "theme/assets/illustrations/spielen-2.svg",
      ],
      treffen: ["theme/assets/illustrations/treffen-1.svg"],
    });
    expect(Object.keys(zuerich.assets.icons).sort()).toEqual([
      "aktivitaet",
      "essen",
      "lernen",
      "machen",
      "raeume",
      "ressource",
      "spielen",
      "treffen",
      "treffpunkt",
      "unterstuetzung",
      "wissen",
    ]);

    resetThemeCache();
    const beispiel = loadTheme(resolve(__dirname, "../../beispiel-stadt"));
    expect(Object.keys(beispiel.assets.icons).sort()).toEqual([
      "aktivitaet",
      "food",
      "make",
      "meet",
      "raeume",
      "ressource",
      "treffpunkt",
      "unterstuetzung",
      "wissen",
    ]);
  });

  it("ships filled silhouette SVGs without seasonal fills", () => {
    const zuerichIcons = join(
      resolve(__dirname, "../../../instance-zuerich"),
      "theme/assets/icons",
    );
    for (const name of [
      "essen.svg",
      "machen.svg",
      "lernen.svg",
      "spielen.svg",
      "treffen.svg",
      "raum_mieten.svg",
      "freiwillig-engagieren.svg",
      "unterstuetzen.svg",
      "aktivitaet.svg",
      "ressource.svg",
      "treffpunkt.svg",
    ]) {
      assertCategoryIconSvg(join(zuerichIcons, name));
    }

    const beispielIcons = join(
      resolve(__dirname, "../../beispiel-stadt"),
      "theme/assets/icons",
    );
    for (const name of ["food.svg", "make.svg", "meet.svg"]) {
      assertCategoryIconSvg(join(beispielIcons, name));
    }
  });
});
