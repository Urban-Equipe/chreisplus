export function zvvFahrplanHref(input: {
  title: string;
  lat: number;
  lon: number;
}): string | null {
  const title = input.title.trim();
  if (title.length === 0) {
    return null;
  }
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lon)) {
    return null;
  }
  const params = new URLSearchParams({
    toname: title,
    tolat: String(input.lat),
    tolon: String(input.lon),
  });
  return `https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?${params}`;
}
