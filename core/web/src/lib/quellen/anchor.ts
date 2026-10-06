/** DOM id for a source row in the Quellenverzeichnis. */
export function quelleDomId(sourceId: string): string | null {
  const safe = sourceId.replace(/[^A-Za-z0-9_-]/g, "");
  if (safe.length === 0) {
    return null;
  }
  return `quelle-${safe}`;
}

export function quelleVerzeichnisHref(base: string, sourceId: string): string {
  const page = `${base}de/quellen/`;
  const id = quelleDomId(sourceId);
  return id === null ? page : `${page}#${id}`;
}
