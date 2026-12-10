from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-10T12:00:00+01:00"


def _docs(source_id: str, url: str):
    source = load_quelle_file(INSTANCE / "quellen" / f"{source_id}.yml")
    # the fixture holds one page, so the live paging is switched off
    source = replace(source, url=url, pagination=None)
    rows = fetch(source, FIXTURES)
    docs = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        docs.append(result.document)
    return source, rows, docs


def test_pro_senectute_one_record_per_course_date():
    source, rows, docs = _docs(
        "pro-senectute-zuerich", "file:stadtweit-a/pszh/aktivitaeten.html"
    )

    assert source.pagination is None  # replaced above; the live one is paged
    live = load_quelle_file(INSTANCE / "quellen" / "pro-senectute-zuerich.yml")
    assert live.pagination == {"url_template": "{url}&fwp_paged={n}", "start": 1}
    assert "fwp__coord=" in live.url
    assert len({row["termin_id"] for row in rows}) == len(rows)
    first = docs[0]
    assert first["titel"]["de"] == "Pilates & Spiraldynamik ZH-Industriequartier"
    assert (
        first["adresse"] == "Quartierzentrum Schütze, Heinrichstrasse 238, 8005 Zürich"
    )
    assert first["start"].startswith("2026-08-17T09:00")
    qi_gong = [doc for doc in docs if doc["titel"]["de"].startswith("Qi Gong")]
    assert len(qi_gong) == 14
    assert qi_gong[0]["start"] == "2026-08-18T10:00:00+02:00"
    assert qi_gong[0]["ende"] == "2026-08-18T11:00:00+02:00"
    assert all(doc["zielgruppen"] == ["senioren"] for doc in docs)
    assert "Pilates Zürich GmbH, Friedaustrasse 17" in qi_gong[0]["adresse"]


def test_gesundheitsfoerderung_keeps_only_city_events():
    _, rows, docs = _docs(
        "gesundheitsfoerderung-zh-agenda",
        "file:stadtweit-a/gesundheitsfoerderung-agenda.html",
    )

    # Winterthur, an online series and the cantonal webinars are left out
    assert [doc["titel"]["de"] for doc in docs] == [
        "gesundbewegen",
        "Groove – Tanz mit!",
        "OpenSunday Scherr",
    ]
    assert len({row["id"] for row in rows}) == 3
    assert docs[0]["start"] == "2026-12-10T09:40:00+01:00"
    assert docs[0]["ende"] == "2026-12-10T10:30:00+01:00"
    assert docs[0]["adresse"] == "Johanneskirche Zürich, Limmatstrasse 114, 8005 Zürich"
    assert docs[2]["adresse"] == "Sporthalle Scherr, Stapferstrasse 54, Zürich"
    assert docs[2]["start"] == "2026-12-13T13:30:00+01:00"


def test_caritas_agenda_keeps_zuerich_entries_and_reads_detail_pages():
    _, _, docs = _docs("caritas-zuerich-agenda", "file:stadtweit-a/caritas/agenda.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Lernstubenfest 2026",
        "Computerkurs für Einsteiger*innen",
        "Caritas-Weihnachten 2026",
    ]
    course = docs[1]
    assert course["start"] == "2027-01-18T09:30:00+01:00"
    assert course["ende"] == "2027-03-22T11:30:00+01:00"
    assert course["adresse"].endswith("Hohlstrasse 500, 8048 Zürich")
    assert course["kategorien"] == ["lernen"]
    assert docs[0]["kategorien"] == ["treffen"]
    assert docs[2]["start"] == "2026-12-24T18:00:00+01:00"
    assert docs[2]["adresse"] == "Volkshaus, Stauffacherstrasse 60, 8004 Zürich"


def test_vitamin_b_keeps_in_person_seminars_in_zuerich():
    _, _, docs = _docs("vitamin-b", "file:stadtweit-a/vitaminb-uebersicht.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Fundraising",
        "Präsidium / Vorstandsführung",
    ]
    assert docs[0]["start"] == "2027-02-27T09:00:00+01:00"
    assert docs[0]["ende"] == "2027-02-27T16:00:00+01:00"
    assert docs[0]["weblokalisierung"] == "https://vitaminb.ch/bildung/356/anmelden"
    assert docs[0]["kategorien"] == ["lernen"]


def test_benevol_jobs_are_ressourcen_in_the_city():
    source, _, docs = _docs(
        "benevol-jobs-zuerich", "file:stadtweit-a/benevol-jobs.html"
    )
    live = load_quelle_file(INSTANCE / "quellen" / "benevol-jobs-zuerich.yml")

    assert live.pagination == {"url_template": "{url}?page={n}", "start": 0}
    assert source.entitaet == "ressource"
    # "Winterthur, Zürich, Schweiz" is dropped
    assert len(docs) == 3
    assert docs[0]["titel"]["de"] == "Freiwillige Mitarbeit im Museums-Besucherservice"
    assert docs[0]["ressourcenart"] == "unterstuetzung"
    assert docs[0]["zugang"] == "auf_anfrage"
    assert docs[0]["beschreibung"]["de"].startswith("Kulturama")


def test_caritas_statisch_loads():
    source = load_quelle_file(INSTANCE / "quellen" / "caritas-zuerich-statisch.yml")
    rows = fetch(source, FIXTURES)

    assert source.entitaet == "ressource"
    assert [row["id"] for row in rows] == [
        "caritas-zuerich-freiwilligenarbeit",
        "caritas-zuerich-patenschaften",
        "caritas-zuerich-markt",
        "caritas-zuerich-deutsch-lernen",
    ]
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        tagged = result.document.get("zielgruppen")
        assert tagged == (
            ["kinder"] if row["id"] == "caritas-zuerich-patenschaften" else None
        )
