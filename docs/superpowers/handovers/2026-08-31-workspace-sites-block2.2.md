# Handover — Workspace Sites + start 2.2

**Modellklasse:** Frontier (extern) für Brainstorm, Spec und Plan — die anschliessende Umsetzung gehört in eine Session auf Cursor-Modell. Siehe [`AGENTS.md`](../../../AGENTS.md).

Open a **new** Cursor chat with folder **`/Users/lars/Sites/chreisplus`** (File → Open Folder). Do not migrate from the kDrive clone: `move_agent_to_root` fails there (`git checkout --detach` / spawn ENOENT on kDrive worktrees such as `chreisplus-http-fetch`).

```bash
cd /Users/lars/Sites/chreisplus
git checkout main
git pull --ff-only
```

Repo: `Urban-Equipe/chreisplus`. `main` already has Block 2.1 ([PR #2](https://github.com/Urban-Equipe/chreisplus/pull/2)). Work on a **feature branch**.

Then start **Block 2.2 only** (brainstorm → spec → plan, no code first). Full brief: [`2026-08-29-block2.2-offene-exporte.md`](2026-08-29-block2.2-offene-exporte.md)

2.2 = static GeoJSON + ICS (including per quartier and per category), no login, no image files, prove on `core/beispiel-stadt`. Not 2.3–2.9.
