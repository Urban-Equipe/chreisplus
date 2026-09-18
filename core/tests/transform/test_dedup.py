from chreisplus.transform.dedup import name_tokens, names_match


def test_helen_keller_hyphen_vs_spaces_match():
    a = "Spielplatz Helen-Keller-Strasse"
    b = "Spielplatz Helen Keller Strasse"
    assert name_tokens(a) == frozenset({"helen", "keller", "str"})
    assert names_match(a, b) is True


def test_bare_spielplatz_does_not_match():
    assert name_tokens("Spielplatz") == frozenset()
    assert names_match("Spielplatz", "Spielplatz") is False


def test_umlaut_and_strasse_fold():
    assert names_match("Park am Irchel", "Park am Irchel") is True
    assert name_tokens("Quartiertreff Wipkingen") == frozenset({"wipkingen"})
