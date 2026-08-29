export const LICENSE_SCOPE =
  "Diese Datei enthält von Chreis+ erhobene und aufbereitete Daten (Titel, Zeiten, Orte, Kategorien, Geokodierung, Quartierzuordnung, Verknüpfungen). Die Lizenz gilt nicht für Bilder und nicht für originale Volltexte der Quellen.";

export const GEOJSON_LICENSE = {
  spdx: "CC-BY-SA-4.0",
  attribution: "Chreis+",
  url: "https://creativecommons.org/licenses/by-sa/4.0/",
  scope: LICENSE_SCOPE,
};

export function buildLizenzTxt(): string {
  return [
    "Chreis+",
    "",
    "Lizenz: Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)",
    "https://creativecommons.org/licenses/by-sa/4.0/",
    "",
    LICENSE_SCOPE,
    "",
  ].join("\n");
}
