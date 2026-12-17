from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-09T12:00:00+01:00"


def _documents(source_id: str, url: str) -> list[dict]:
    source = replace(
        load_quelle_file(INSTANCE / "quellen" / f"{source_id}.yml"), url=url
    )
    documents = []
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    return documents


def test_reformiert_zuerich_kk10_merges_series_and_skips_services():
    source = load_quelle_file(INSTANCE / "quellen" / "reformiert-zuerich-agenda.yml")
    assert source.adapter == "rest"
    assert source.page_param == "page"
    assert "church_district" not in source.params

    docs = _documents(
        "reformiert-zuerich-agenda", "file:reformiert-zuerich/events.json"
    )

    titles = [doc["titel"]["de"] for doc in docs]
    # services, the Oberengstringen date and the fully booked date are left out
    assert "Kindergottesdienst" not in titles
    assert "Singe mit de Chinde" not in titles
    assert not any("AUSGEBUCHT" in title for title in titles)
    # every series is one Aktivität
    assert len(titles) == len(set(titles))
    cowork = next(doc for doc in docs if doc["titel"]["de"].startswith("Coworking"))
    assert cowork["adresse"] == "Hönggerstrasse 76, 8037 Zürich"
    assert cowork["weblokalisierung"].startswith("https://reformiert-zuerich.ch/event/")
    assert cowork["wiederholung"].startswith("mehrere Termine (3)")
    assert cowork["kategorien"] == ["treffen"]


def _rows_documents(source, fixtures=FIXTURES):
    documents = []
    for row in fetch(source, fixtures):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    return documents


def test_erloeser_agenda_keeps_activities_in_the_city():
    source = load_quelle_file(INSTANCE / "quellen" / "erloeser-agenda.yml")
    assert source.url == "https://erloeser.ch/agenda/"
    source = replace(
        source,
        follow=None,
        pagination={
            **source.pagination,
            "url_template": "file:erloeser/agenda-{n}.json",
        },
    )
    docs = _rows_documents(source)
    titles = {doc["titel"]["de"] for doc in docs}
    assert not any("Messe" in title for title in titles)
    assert "Deutschkurs für Geflüchtete" in titles
    kurs = next(d for d in docs if d["titel"]["de"].startswith("Deutschkurs"))
    assert kurs["adresse"] == "Zollikerstrasse 160, 8008 Zürich"
    assert kurs["start"] is not None and kurs["ende"] is not None
    mittagstisch = next(d for d in docs if d["titel"]["de"].startswith("Mittagstisch"))
    assert mittagstisch["zielgruppen"] == ["senioren"]
    assert "zielgruppen" not in kurs


def test_herzjesu_wiedikon_fills_the_date_down_and_skips_services():
    source = load_quelle_file(INSTANCE / "quellen" / "herzjesu-wiedikon.yml")
    assert source.url == "https://www.herzjesu-wiedikon.ch/events.aspx"
    source = replace(source, url="file:herzjesu-wiedikon/events.html")
    docs = _rows_documents(source)
    titles = [doc["titel"]["de"] for doc in docs]
    assert not any("Eucharisti" in title for title in titles)
    mittag = next(d for d in docs if d["titel"]["de"] == "Mittagessen")
    assert mittag["start"].endswith("T12:00:00+01:00")
    assert mittag["adresse"] == "Aemtlerstrasse 43a, 8003 Zürich"


def test_kirchen_treffpunkte_fetch_and_map():
    for source_id, ids in (
        (
            "reformiert-zuerich-treffpunkte",
            {"sonnegg", "wipwest-huus", "kirche-enge", "chilehuus-gruenau"},
        ),
        ("kath-kirchen-treffpunkte", {"erloeser", "herzjesu-wiedikon"}),
    ):
        source = load_quelle_file(INSTANCE / "quellen" / f"{source_id}.yml")
        assert source.entitaet == "treffpunkt"
        rows = fetch(source, FIXTURES)
        assert {row["id"] for row in rows} == ids
        for row in rows:
            assert row["adresse"].endswith("Zürich")
            assert row["beschreibung"]


def test_reformiert_zuerich_agenda_describes_series_from_the_subtitle():
    docs = _documents(
        "reformiert-zuerich-agenda", "file:reformiert-zuerich/events.json"
    )
    kafi = next(doc for doc in docs if doc["titel"]["de"].startswith("kafi"))
    assert kafi["beschreibung"]["de"]


def test_reformiert_zuerich_agenda_skips_services_but_keeps_community_events():
    import re

    source = load_quelle_file(INSTANCE / "quellen" / "reformiert-zuerich-agenda.yml")
    rule = next(r for r in source.skip_records if r.pattern)
    skip = re.compile(rule.pattern)
    for title in (
        "Gottesdienst am Werktag",
        "Dinner-Gottesdienst mit Abendmahl",
        "Abendmahl am Freitag",
        "Chorvesper mit Cello-Solo",
        "Ökumenisches Nachtgebet",
        'Feier "Gott ist keine Spiesserin"',
        "Kantoreiprobe",
        "Konf 2 Themenabend",
        "Teamsitzung Kirchenpflege",
        "Vorstandssitzung",
        "Mittagessen für alle !!!AUSGEBUCHT!!!",
        "Heiligabend-Gottesdienst",
        "ABGESAGT: «Wenn der Himmel Weihnachten berührt»",
    ):
        assert skip.search(title), title
    for title in (
        "Gemeinsame Abendmahlzeit",
        "Teamevent der Jugend",
        "Feier zum Quartierfest",
        "Keine Angst vor Computern",
        "Sitzungszimmer-Café",
        "Probetag Coworking",
        "Handauflegen",
        "Heiligabend im Quartier «Friedenslicht»",
        "Gemeinsam Heiligabend feiern",
        "Heiligabend mit KLEIN und gross",
        "Innehalten im Advent",
        "Weihnachtsfeier im Riedhof",
        "Adventsfeier für Familien",
        "Petrina at five",
        "Yoga nach Iyengar",
        "Team Bildung und Begegnung",
    ):
        assert not skip.search(title), title


def test_reformiert_zuerich_agenda_drops_a_notice_only_for_a_listed_event():
    from chreisplus.adapters.skip import drop_rows
    from chreisplus.transform.mapping import get_by_dotted_path

    source = load_quelle_file(INSTANCE / "quellen" / "reformiert-zuerich-agenda.yml")
    titles = [
        "Petrina at five",
        "Keine Petrina at five",
        "Keine Angst vor Computern",
        "Café",
    ]
    rows = [{"texts": {"title": title}} for title in titles]
    kept = drop_rows(rows, source.skip_records, get_by_dotted_path)
    assert [row["texts"]["title"] for row in kept] == [
        "Petrina at five",
        "Keine Angst vor Computern",
        "Café",
    ]


def _agenda_rows(rows: list[dict]) -> list[dict]:
    from chreisplus.adapters.rest import _merge_rows
    from chreisplus.adapters.skip import drop_rows
    from chreisplus.transform.mapping import get_by_dotted_path

    source = load_quelle_file(INSTANCE / "quellen" / "reformiert-zuerich-agenda.yml")
    kept = drop_rows(rows, source.skip_records, get_by_dotted_path)
    return _merge_rows(kept, source.merge, source.public_url)


def _event(id_, title, location, zip_, street="Hauptstr.", number="1", venue=None):
    return {
        "id": id_,
        "texts": {"title": title},
        "key_data": {"begin": f"2026-12-{10 + id_:02d}T10:00:00+01:00"},
        "address": {
            "street": street,
            "number": number,
            "zip": zip_,
            "location": location,
        },
        "elements": ([{"class_type": 1, "name": venue}] if venue else [])
        + [{"class_type": 9, "name": "Bettina Balli (Diakonie)"}],
    }


def test_reformiert_zuerich_agenda_keeps_only_the_city_before_merging():
    rows = [
        _event(1, "Singen", "Zürich", "8001"),
        _event(2, "Singen", "Oberengstringen", "8102"),
        _event(3, "Singen", "Rüschlikon", "8803"),
        _event(4, "Singen", "Zürich", "8001"),
        _event(5, "Café", "", "", street="", number="", venue=None),
    ]
    merged = _agenda_rows(rows)
    by_title = {row["texts"]["title"]: row for row in merged}
    assert len(by_title["Singen"]["occurrences"]) == 2
    assert "Café" in by_title  # no address at all: stays


def test_reformiert_zuerich_agenda_series_key_has_the_town_and_the_venue():
    rows = [
        _event(1, "Singen", "Zürich", "8001"),
        _event(2, "Singen", "Dübendorf", "8600"),
        # no street: merged only by title and venue name
        _event(3, "Wandern", "Zürich", "8001", street="", number="", venue="Wiese"),
        _event(4, "Wandern", "Zürich", "8001", street="", number="", venue="Wiese"),
        _event(5, "Wandern", "Zürich", "8001", street="", number="", venue="Wald"),
        # no street and no venue: every date is its own Aktivität
        # only a person as element: no room, so no merge
        _event(6, "Treff", "Zürich", "8001", street="", number=""),
        _event(7, "Treff", "Zürich", "8001", street="", number=""),
    ]
    merged = _agenda_rows(rows)
    sizes = sorted((row["texts"]["title"], len(row["occurrences"])) for row in merged)
    # Singen in Dübendorf is dropped as outside the city
    assert sizes == [
        ("Singen", 1),
        ("Treff", 1),
        ("Treff", 1),
        ("Wandern", 1),
        ("Wandern", 2),
    ]


def test_herzjesu_same_title_on_one_day_keeps_both_times():
    source = load_quelle_file(INSTANCE / "quellen" / "herzjesu-wiedikon.yml")
    source = replace(source, url="file:herzjesu-wiedikon/events.html")
    docs = _rows_documents(source)
    rows = fetch(source, FIXTURES)
    assert len({row["termin_id"] for row in rows}) == len(rows)
    assert all(
        "|" in row["termin_id"] and row["zeit"] in row["termin_id"] for row in rows
    )
    assert len(docs) == len({doc["id"] for doc in docs})


def test_konferenz_and_messen_titles_are_not_services():
    import re

    agenda = load_quelle_file(INSTANCE / "quellen" / "reformiert-zuerich-agenda.yml")
    skip = re.compile(next(r for r in agenda.skip_records if r.pattern).pattern)
    for title in ("Konf 2 Themenabend", "Konf-Unti", "Konfirmationsunterricht"):
        assert skip.search(title), title
    assert not skip.search("Konferenz der Freiwilligen")
    assert agenda.media.url_path == "attachments[view_format=1].url"
    assert (
        get_by_dotted_path_for_test(
            {
                "attachments": [
                    {"view_format": 2, "url": "https://x/a.pdf"},
                    {"view_format": 1, "url": "https://x/b.jpg"},
                ]
            },
            agenda.media.url_path,
        )
        == "https://x/b.jpg"
    )

    erloeser = load_quelle_file(INSTANCE / "quellen" / "erloeser-agenda.yml")
    title_skip = re.compile(
        next(r for r in erloeser.skip_records if r.field == "title").pattern
    )
    assert title_skip.search("Messe zum 3. Advent")
    assert not title_skip.search("Gemessen und angemessen: Wandern")
    place = re.compile(
        next(r for r in erloeser.skip_records if r.field == "ort").pattern
    )
    for ort in ("", "TBD", "Klosters (GR)", "Café Irgendwo"):
        assert place.search(ort), ort
    for ort in ("Pfarreizentrum", "Kirche Erlöser", "EPI-Kirche"):
        assert not place.search(ort), ort


def get_by_dotted_path_for_test(record, path):
    from chreisplus.transform.mapping import get_by_dotted_path

    return get_by_dotted_path(record, path)


def test_reformiert_zuerich_agenda_reads_audience_and_area_tags():
    source = load_quelle_file(INSTANCE / "quellen" / "reformiert-zuerich-agenda.yml")
    assert source.mapping["zielgruppen"] == {
        "list": ["publications[].name", "texts.title"]
    }
    assert source.mapping["kategorien"] == "publications[].name"

    docs = _documents(
        "reformiert-zuerich-agenda", "file:reformiert-zuerich/events.json"
    )
    by_title = {doc["titel"]["de"]: doc for doc in docs}
    # audience tags Kinder & Familien, Erwachsene and Senior:innen
    assert by_title["kafi & zyt - das Generationencafé"]["zielgruppen"] == [
        "kinder",
        "familien",
        "erwachsene",
        "senioren",
    ]
    assert by_title["Die Herbstzeitlosen"]["zielgruppen"] == ["senioren"]
    assert by_title["Coworking im WipWest Huus"]["zielgruppen"] == ["erwachsene"]
    # no audience tag, nothing in the title
    assert "zielgruppen" not in by_title["Mittagessen für alle"]
    assert source.kategorien_mapping["Bildung"] == ["lernen"]
    assert source.kategorien_mapping["Musik"] == ["machen"]
