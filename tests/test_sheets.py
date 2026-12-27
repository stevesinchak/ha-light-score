"""Tests for loading, saving and checking sheets."""

import copy
import json
from pathlib import Path

import pytest

from custom_components.light_score import sheets

EXAMPLES = Path(__file__).parent.parent / "docs" / "examples"
COLOR = {"at": 0, "state": "color", "rgb": [255, 0, 0], "brightness": 100, "fade": 0}
OFF = {"at": 2, "state": "off", "fade": 0}


def make(*cues, **fields):
    return {
        "format": 1,
        "name": "Test",
        "length": 10,
        "tracks": [{"light": "light.a", "cues": list(cues)}],
    } | fields


def repeat(first, last, times=2):
    return {"first": first, "last": last, "times": times}


@pytest.mark.parametrize("path", EXAMPLES.glob("*.json"), ids=lambda path: path.name)
def test_examples_are_valid(path):
    sheets.check(json.loads(path.read_text()))


def test_sheets_from_before_songs_were_dropped_are_valid():
    sheets.check(make(COLOR, song=None))
    sheets.check(make(COLOR, song="a.mp3"))


def test_quarter_beats_are_valid():
    sheets.check(make(COLOR | {"at": 0.75}, OFF | {"at": 1.25}))


@pytest.mark.parametrize(
    ("sheet", "message"),
    [
        (
            make(COLOR | {"at": 1.1}),
            "light.a at beat 1.1: not on the quarter-beat grid",
        ),
        (make(COLOR | {"at": 10.5}), "light.a at beat 10.5: after the end"),
        (make(OFF | {"at": 10}), "light.a at beat 10: at the end"),
        (make(COLOR, COLOR), "light.a at beat 0: two cues at the same time"),
        (
            make(COLOR | {"effect": "candle"}),
            "light.a at beat 0 (color): unexpected eff",
        ),
        (make(COLOR | {"kelvin": 2700}), "light.a at beat 0: a color needs either"),
        (make(COLOR | {"fade": 2.5}, OFF), "light.a at beat 0: the fade runs past"),
        (make(OFF, COLOR | {"fade": 2.5}), "light.a at beat 0: the fade runs past"),
        (
            make(tracks=[{"light": "light.a", "cues": []}] * 2),
            "light.a appears on two tracks",
        ),
        (
            make(
                {"at": 0, "state": "effect", "effect": "x", "brightness": 1, "fade": 1}
            ),
            "light.a at beat 0: an effect starts instantly",
        ),
        (make(COLOR | {"at": -1}), "light.a, cue 1: at must be"),
        (make(COLOR | {"at": float("nan")}), "light.a, cue 1: at must be"),
        (make(COLOR | {"fade": -1}), "fade must be"),
        (make(COLOR | {"brightness": 0}), "brightness must be"),
        (make(COLOR | {"rgb": [256, 0, 0]}), "rgb must be"),
        (make(COLOR | {"state": ["color"]}), "state must be"),
        (make("red"), "light.a, cue 1"),
        (make(length=float("inf")), "length must be"),
        (make(length=True), "length must be"),
        (make(length=4000.25), "length can be at most 4000 beats"),
        (make(at_end="explode"), "at_end must be"),
        (make(light_lead_ms=-1), "light_lead_ms must be"),
        (make(format=2), "format must be 1"),
        (make(name=" "), "needs a name"),
        (make(tracks=None), "tracks must be a list"),
        (make(tracks=[{"light": "switch.a", "cues": []}]), "Track 1: light must"),
        (make(tempo=19), "tempo must be"),
        (make(tempo="fast"), "tempo must be"),
        (make(beats_per_measure=0), "beats_per_measure must be"),
        (make(beats_per_measure=3.5), "beats_per_measure must be"),
        (make(repeats=None), "repeats must be a list"),
        (make(repeats=[2]), "Repeat 1 must be a JSON object"),
        (make(repeats=[repeat(0, 1)]), "Repeat 1: first and last"),
        (make(repeats=[repeat(2, 1)]), "Repeat 1: first and last"),
        (make(repeats=[repeat(3, 4)]), "Repeat 1: the sheet has only 3 measures"),
        (make(repeats=[repeat(1, 1, 1)]), "Repeat 1: times must be"),
        (make(repeats=[repeat(1, 1, 100)]), "Repeat 1: times must be"),
        (make(repeats=[repeat(1, 1) | {"x": 1}]), "Repeat 1: unexpected x"),
        (
            make(repeats=[repeat(2, 3), repeat(1, 2)]),
            "Two repeats cover measure 2",
        ),
        ([], "must be a JSON object"),
    ],
)
def test_broken_sheet_is_rejected(sheet, message):
    with pytest.raises(sheets.SheetError) as err:
        sheets.check(sheet)
    assert message in str(err.value)


def test_save_and_load(tmp_path):
    folder = tmp_path / "light_score"
    sheet = make(COLOR, OFF, name="Été ../ show")
    path = sheets.save(folder, sheet)
    assert path.parent == folder
    assert sheets.load(folder, "Été ../ show") == sheet

    changed = copy.deepcopy(sheet) | {"length": 20}
    with pytest.raises(sheets.SheetError, match="already a sheet"):
        sheets.save(folder, changed)
    assert sheets.load(folder, sheet["name"]) == sheet
    assert sheets.save(folder, changed, replaces=sheet["name"]) == path
    assert sheets.load(folder, sheet["name"]) == changed
    assert [p.name for p in folder.iterdir()] == [path.name]


def test_save_never_replaces_another_sheet(tmp_path):
    first = sheets.save(tmp_path, make(name="My show"))
    second = sheets.save(tmp_path, make(name="My show!"))
    assert first != second
    assert sheets.load(tmp_path, "My show")["name"] == "My show"
    # A file that cannot be read may still be someone's work
    first.write_text("{ half finished")
    assert sheets.save(tmp_path, make(name="My show")) not in (first, second)
    assert first.read_text() == "{ half finished"


def test_rename_and_delete_leave_other_sheets_alone(tmp_path):
    one, two = make(name="One"), make(name="Two")
    path = sheets.save(tmp_path, one)
    sheets.save(tmp_path, two)
    with pytest.raises(sheets.SheetError, match="already a sheet"):
        sheets.save(tmp_path, one | {"name": "Two"}, replaces="One")
    assert sheets.save(tmp_path, one | {"name": "Three"}, replaces="One") == path
    sheets.delete(tmp_path, "Three")
    with pytest.raises(sheets.SheetError, match="No sheet named"):
        sheets.delete(tmp_path, "Three")
    (tmp_path / "broken.json").write_text("{")
    assert [(s["name"], bool(s["problem"])) for s in sheets.list_all(tmp_path)] == [
        ("broken.json", True),
        ("Two", False),
    ]


def test_load_explains_what_is_wrong(tmp_path):
    (tmp_path / "bad.json").write_text("{")
    with pytest.raises(sheets.SheetError, match=r"No sheet named “X”.*bad\.json"):
        sheets.load(tmp_path, "X")
    (tmp_path / "a.json").write_text(json.dumps(make(length=0)))
    with pytest.raises(sheets.SheetError, match=r"a\.json: length"):
        sheets.load(tmp_path, "Test")
    (tmp_path / "b.json").write_text(json.dumps(make()))
    with pytest.raises(sheets.SheetError, match=r"More than one.*a\.json, b\.json"):
        sheets.load(tmp_path, "Test")
