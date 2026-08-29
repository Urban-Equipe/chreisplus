export function slugifyQuartier(name: string): string {
  const lowered = name.trim().toLowerCase();
  const mapped = lowered
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss");
  const hyphenated = mapped.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return hyphenated;
}
