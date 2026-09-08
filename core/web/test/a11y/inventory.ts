export function a11yPaths(base = "/"): string[] {
  const b = base.endsWith("/") ? base : `${base}/`;

  return [
    `${b}de/`,
    `${b}de/liste/`,
    `${b}de/liste/treffpunkt/`,
    `${b}de/liste/aktivitaet/`,
    `${b}de/liste/ressource/`,
    `${b}de/karte/`,
    `${b}de/agenda/`,
    `${b}de/suche/`,
    `${b}de/treffpunkt/nullpunkt-d989c64a/`,
    `${b}de/aktivitaet/open-ping-pong-e9970ac1/`,
    `${b}de/ressource/gemeinschaftskuche-d7133785/`,
  ];
}
