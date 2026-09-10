from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CI = REPO / ".github/workflows/ci.yml"


def test_ci_pins_current_runtimes_and_resolvable_actions():
    text = CI.read_text()
    assert 'python-version: "3.14"' in text
    assert 'node-version: "24"' in text
    assert "actions/checkout@v7" in text
    assert "actions/setup-node@v7" in text
    # setup-uv ships v10.0.x tags, not a floating v10 major.
    assert "astral-sh/setup-uv@v10.0.1" in text
    assert "astral-sh/setup-uv@v10\n" not in text
    assert "astral-sh/setup-uv@v4" not in text
    assert 'node-version: "22"' not in text
    assert 'python-version: "3.12"' not in text


def test_web_engines_and_node_version_file():
    pkg = (REPO / "core/web/package.json").read_text()
    assert '"node": ">=24"' in pkg
    assert (REPO / ".node-version").read_text().strip() == "24"
