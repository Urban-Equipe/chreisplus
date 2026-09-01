# chreisplus

Verzeichnis soziokultureller Treffpunkte, Aktivitäten und Ressourcen in Zürich.

Massgebliche Produktdokumentation: [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) · [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)

## Deployment

**Die Plattform läuft auf dem eigenen Server in der Infomaniak Public Cloud, mit Caddy als Reverse Proxy.**

Kein GitHub Pages, kein Netlify, kein Cloudflare Pages, kein Vercel.

| Punkt | Vorgabe |
|---|---|
| `base` | `/` — eigene Domain im Wurzelverzeichnis, nie ein Repo-/Projektpräfix |
| `site` | echte Domain über `CHREISPLUS_SITE` |
| `trailingSlash` | `always`; Caddy löst Verzeichnis-URLs auf `index.html` auf und leitet die Variante ohne Schrägstrich dorthin um |
| 404 | Caddy `handle_errors` auf die gebaute 404-Seite |
| HTTPS / HSTS | Caddy, automatisch via ACME |
| Sicherheits-Header | CSP und übrige Header in der **Caddyfile**, nicht als `<meta>` im HTML |
| PocketBase | hinter derselben Caddy-Instanz, **gleiche Herkunft** wie die Website — kein CORS, kein fremder Host |
| Veröffentlichung | CI legt das Build-Artefakt ab und schaltet **atomar** um (Symlink-Wechsel) |

Es gibt keinen GitHub-Pages-Workflow und keine andere Managed-Hosting-Pipeline in diesem Repo. Auslieferung läuft über den eigenen Server (Caddy).

## License

The **code** in this repository is licensed under the [Apache License 2.0](./LICENSE).

The **data** produced and published by this project (e.g. `.geojson`, `.ics`, and JSON-LD exports) is licensed separately under [CC BY-SA 4.0](./DATA-LICENSE.md).
