export function a11yPaths(base = "/"): string[] {
  const b = base.endsWith("/") ? base : `${base}/`;

  return [
    `${b}de/`,
    `${b}de/liste/`,
    `${b}de/liste/treffpunkt/`,
    `${b}de/liste/aktivitaet/`,
    `${b}de/liste/ressource/`,
    `${b}de/karte/`,
    `${b}de/karte/treffpunkt/kategorie/food/`,
    `${b}de/karte/aktivitaet/kategorie/food/`,
    `${b}de/karte/treffpunkt/?karte=voll`,
    `${b}de/agenda/`,
    `${b}de/agenda/aktivitaet/`,
    `${b}de/kreis/1/`,
    // Filtered list with Mail-Abo closing panel (no signed tokens)
    `${b}de/liste/aktivitaet/kategorie/food/`,
    // Mail-Abo tokenless invalid/privacy-neutral states
    `${b}de/abo/hinweis/`,
    `${b}de/abo/bestaetigen/`,
    `${b}de/abo/verwalten/`,
    `${b}de/abo/beenden/`,
    `${b}de/suche/`,
    `${b}de/treffpunkt/nullpunkt-d989c64a/`,
    `${b}de/aktivitaet/open-ping-pong-e9970ac1/`,
    // No /de/ressource/<slug>/: those pages forward to the website at once.
  ];
}
