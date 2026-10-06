/** Outbound Google Maps directions. The public site does not embed Maps. */
export function mapsRouteHref(input: {
  lat?: number | null;
  lon?: number | null;
  address?: string | null;
}): string | null {
  const lat = input.lat;
  const lon = input.lon;
  if (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon)
  ) {
    const params = new URLSearchParams({
      api: "1",
      destination: `${lat},${lon}`,
    });
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }
  const address = input.address?.trim() ?? "";
  if (address.length === 0) {
    return null;
  }
  const params = new URLSearchParams({
    api: "1",
    destination: address,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
