# AGENTS.md — Festlegungen für alle Agenten in diesem Repo

Gilt für Cursor, Claude Code, Cowork und jedes andere Werkzeug, das dieses
Repository bearbeitet. Diese Datei ist die kürzeste verbindliche Fassung;
die ausführlichen Regeln stehen in `.cursor/rules/`.

**Einstieg in die Architektur:** [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md) — eine Seite, genug um eine Aufgabe einzuordnen. Code-Karte: lokal generiertes `graphify-out/GRAPH_REPORT.md` (nicht versioniert).

## 1. Modellwahl je Arbeitsphase

**Externe Frontier-Modelle nur für Denk- und Prüfarbeit. Umsetzung läuft auf
Cursor-Modellen.**

| Phase | Modellklasse |
|---|---|
| Brainstorm, Spec, Plan | Frontier (extern) |
| **Umsetzung, Tests, Debugging, Refactoring, Lint** | **Cursor-Modell** |
| Review, Abnahme | Frontier (extern) |
| **Beheben der im Review gefundenen Mängel** | **Cursor-Modell** |

Ein Review, das Mängel findet, schaltet **nicht** auf Frontier um: Der Befund
kommt vom Frontier-Modell, die Behebung gehört zurück ans Cursor-Modell.

Du kannst das Modell nicht selbst wechseln. Wenn die Phase nicht zur
Modellklasse passt, **sage es in einem Satz und warte**, statt stillschweigend
weiterzuarbeiten. Schlage nie vor, auf ein stärkeres Modell zu wechseln, um ein
Umsetzungsproblem zu lösen — ein festgefahrener Zustand deutet auf eine unklare
Spec hin, nicht auf ein zu schwaches Modell.

Vollständige Regel inklusive Verhalten von Subagenten:
[`.cursor/rules/modellwahl.mdc`](.cursor/rules/modellwahl.mdc)

## 2. Fakten, die nicht aus dem Gedächtnis beantwortet werden

Wiederholt sind falsche Annahmen in Pläne und Handovers gewandert, weil ein
Modell eine plausible Voreinstellung ergänzt hat, statt nachzusehen. Prüfe
diese drei Punkte immer an der Quelle:

| Frage | Quelle |
|---|---|
| Hosting und Deployment | [`README.md`](README.md) → Abschnitt *Deployment*. **Kein GitHub Pages.** Eigener Server, Infomaniak Public Cloud, Caddy. |
| Framework- und Paketversionen | die jeweilige `package.json` bzw. `pyproject.toml`. Nenne in Plänen keine Versionsnummern aus dem Gedächtnis. |
| Produktverhalten, Datenmodell, Abnahmekriterien | [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) · [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403) |

Es gibt **keinen** GitHub-Pages-Workflow in diesem Repository. Deployment und
Betrieb stehen ausschliesslich in [`README.md`](README.md) → *Deployment*
(Eigener Server, Infomaniak Public Cloud, Caddy).

## 3. Arbeitsweise

- Ablauf: `brainstorm → spec → plan → implementieren → review`, Dokumente unter
  `docs/superpowers/{specs,plans,handovers}/`.
- `core/` enthält keine Zürich- oder datensatzspezifischen Namen. Unterschiede
  zwischen Quellen gehören in die Quellregister-YAMLs unter `instance-zuerich/`.
- Jeder Handover beginnt mit einer Zeile `**Modellklasse:** …`.
