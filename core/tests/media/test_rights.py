from chreisplus.media.rights import image_rights
from chreisplus.register.models import Source


def _source(*, bildrechte: str, name: object = "Stadt Zürich") -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": name},
        adapter="geojson",
        url="file:places.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.poi_id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte=bildrechte,
        aktiv=True,
    )


def test_image_rights_copies_cc0_and_organisation_name():
    assert image_rights(_source(bildrechte="cc0")) == {
        "bild_urheber": "Stadt Zürich",
        "bild_lizenz": "cc0",
    }


def test_image_rights_copies_reserved_copyright():
    assert image_rights(_source(bildrechte="urheberrecht-vorbehalten")) == {
        "bild_urheber": "Stadt Zürich",
        "bild_lizenz": "urheberrecht-vorbehalten",
    }


def test_image_rights_omits_keine_and_unknown_tokens():
    assert image_rights(_source(bildrechte="keine")) == {
        "bild_urheber": "Stadt Zürich",
    }
    assert "bild_lizenz" not in image_rights(_source(bildrechte="custom"))


def test_image_rights_skips_blank_organisation_name():
    assert image_rights(_source(bildrechte="cc0", name="  ")) == {
        "bild_lizenz": "cc0",
        "bild_urheber": None,
    }
