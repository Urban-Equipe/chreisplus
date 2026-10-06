/** DOM id for a source row. Hashed so feed keys such as jsonld stay off the public page. */
export function quelleDomId(sourceId: string): string | null {
  const safe = sourceId.replace(/[^A-Za-z0-9_-]/g, "");
  if (safe.length === 0) {
    return null;
  }
  let hash = 2166136261;
  for (let i = 0; i < safe.length; i++) {
    hash ^= safe.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `quelle-${(hash >>> 0).toString(36)}`;
}

export function quelleVerzeichnisHref(base: string, sourceId: string): string {
  const page = `${base}de/quellen/`;
  const id = quelleDomId(sourceId);
  return id === null ? page : `${page}#${id}`;
}
