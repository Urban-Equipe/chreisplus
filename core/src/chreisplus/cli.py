from __future__ import annotations

import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path

from chreisplus.hervorhebungen import sync_hervorhebungen
from chreisplus.quellen_aktiv import sync_quellen_aktiv
from chreisplus.runner import run
from chreisplus.saison import sync_saison

_FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="chreisplus")
    sub = parser.add_subparsers(dest="command", required=True)
    run_p = sub.add_parser("run", help="Run the pipeline for an instance")
    run_p.add_argument("--instance", type=Path, required=True)
    run_p.add_argument("--force", action="store_true")
    run_p.add_argument("--dry-run", action="store_true")
    aktiv_p = sub.add_parser(
        "quellen-aktiv", help="Sync source flags and the highlight snapshot"
    )
    aktiv_p.add_argument("--instance", type=Path, required=True)
    saison_p = sub.add_parser(
        "saison", help="Sync the live season and write the snapshot"
    )
    saison_p.add_argument("--instance", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "quellen-aktiv":
        result = sync_quellen_aktiv(args.instance)
        if not result.ok and result.error is not None:
            print(result.error, file=sys.stderr)
        if not result.ok:
            raise SystemExit(1)
        highlights = sync_hervorhebungen(args.instance, now=datetime.now(UTC))
        if not highlights.ok and highlights.error is not None:
            print(highlights.error, file=sys.stderr)
        raise SystemExit(0 if highlights.ok else 1)
    if args.command == "saison":
        result = sync_saison(args.instance)
        if not result.ok and result.error is not None:
            print(result.error, file=sys.stderr)
        raise SystemExit(0 if result.ok else 1)
    code, _report = run(
        args.instance,
        fixtures_dir=_FIXTURES_DIR,
        force=args.force,
        dry_run=args.dry_run,
        live_geocode=True,
    )
    raise SystemExit(code)


if __name__ == "__main__":
    main()
