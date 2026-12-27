"""Tests for the sidebar page, its commands and its notes logic."""

import json
from pathlib import Path
import shutil
import subprocess
import time

import pytest
import yaml

from custom_components.light_score import sheets, timeline

ROOT = Path(__file__).parent.parent
SHEET = {
    "format": 1,
    "name": "Test",
    "length": 60,
    "tracks": [
        {
            "light": "light.a",
            "cues": [
                {"at": 0, "state": "color", "rgb": [255, 0, 0], "brightness": 50},
                {"at": 5, "state": "color", "rgb": [0, 0, 255], "brightness": 50},
            ],
        }
    ],
}


@pytest.fixture
async def ask(hass, entry, hass_ws_client):
    client = await hass_ws_client(hass)

    async def ask(command, **fields):
        await client.send_json_auto_id({"type": f"light_score/{command}", **fields})
        reply = await client.receive_json()
        return reply["result"] if reply["success"] else reply["error"]["message"]

    return ask


async def test_sheet_commands(ask):
    assert await ask("sheets/list") == []
    assert await ask("sheets/save", sheet=SHEET, replaces=None) == "test"
    assert "already a sheet" in await ask("sheets/save", sheet=SHEET, replaces=None)
    renamed = SHEET | {"name": "New name"}
    assert await ask("sheets/save", sheet=renamed, replaces="Test") == "test"
    assert await ask("sheets/list") == [
        {
            "id": "test",
            "name": "New name",
            "problem": None,
            "seconds": 60,
            "lights": ["light.a"],
            "switch": "switch.light_score_test",
        }
    ]
    assert await ask("sheets/load", name="New name") == renamed
    assert "No sheet named" in await ask("sheets/load", name="Test")
    assert await ask("sheets/delete", name="New name") is None
    assert await ask("sheets/list") == []
    assert "length must be" in await ask(
        "sheets/save", sheet=SHEET | {"length": 0}, replaces=None
    )


async def test_saves_wait_for_each_other(hass, entry, hass_ws_client, monkeypatch):
    # Slow enough that both saves would be writing at the same time
    monkeypatch.setattr(sheets.os, "fsync", lambda _: time.sleep(0.05))
    client = await hass_ws_client(hass)

    async def save_twice(replaces):
        for length in (60, 30):
            sheet = SHEET | {"length": length}
            await client.send_json_auto_id(
                {
                    "type": "light_score/sheets/save",
                    "sheet": sheet,
                    "replaces": replaces,
                }
            )
        replies = [await client.receive_json() for _ in range(2)]
        return [r["result"] if r["success"] else r["error"]["message"] for r in replies]

    first, second = await save_twice(None)
    assert first == "test"
    assert "already a sheet" in second
    assert await save_twice("Test") == ["test", "test"]
    assert sheets.load(Path(hass.config.path("light_score")), "Test")["length"] == 30


async def test_stop_leaves_another_show_alone(ask, entry):
    await ask("sheets/save", sheet=SHEET, replaces=None)
    await ask("play", sheet=SHEET)
    assert await ask("stop", name="Another") is False
    assert entry.runtime_data.playing == "Test"
    await ask("sheets/save", sheet=SHEET | {"name": "Renamed"}, replaces="Test")
    assert await ask("stop", name="Renamed") is True
    assert entry.runtime_data.playing == ""


async def test_play_partway_and_stop(ask, lights):
    assert await ask("play", sheet=SHEET, at=30) is None
    assert [call[2]["rgb_color"] for call in lights.calls] == [[0, 0, 255]]
    run = await ask("last_run")
    assert run["playing"] is True
    assert [(e["light"], e["due"]) for e in run["log"]] == [("light.a", 5)]
    assert "reported" in run["log"][0]
    assert await ask("stop", name="Test") is True
    assert (await ask("last_run"))["playing"] is False
    assert lights.calls[-1][2] == {"brightness": 40, "xy_color": (0.3, 0.4)}
    assert "length must be" in await ask("play", sheet=SHEET | {"length": 0})


@pytest.mark.parametrize(
    "command",
    [
        {"type": "sheets/list"},
        {"type": "sheets/load", "name": "x"},
        {"type": "sheets/save", "sheet": {}, "replaces": None},
        {"type": "sheets/delete", "name": "x"},
        {"type": "play", "sheet": {}},
        {"type": "stop", "name": "x"},
        {"type": "last_run"},
    ],
    ids=lambda command: command["type"],
)
async def test_only_admins(
    hass, entry, hass_ws_client, hass_read_only_access_token, command
):
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json_auto_id(command | {"type": f"light_score/{command['type']}"})
    reply = await client.receive_json()
    assert reply["error"]["code"] == "unauthorized"


async def test_page_comes_and_goes_with_the_integration(hass, entry, hass_client):
    panel = hass.data["frontend_panels"]["light-score"]
    assert panel.require_admin
    url = panel.config["_panel_custom"]["module_url"]
    client = await hass_client()
    for path in ("panel.js", "notes.js", "list.js"):
        reply = await client.get(url.replace("panel.js", path))
        assert reply.status == 200, path
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "light-score" not in hass.data["frontend_panels"]
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert "light-score" in hass.data["frontend_panels"]


def run_notes(script):
    """Run a script with everything in notes.js, and return the JSON it prints."""
    code = (ROOT / "custom_components/light_score/frontend/notes.js").read_text()
    output = subprocess.run(
        ["node", "--input-type=module", "-e", code + script],
        capture_output=True,
        check=True,
        text=True,
    ).stdout
    return json.loads(output)


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
@pytest.mark.parametrize("name", ["Porch opener", 'It\'s "on": #1 \\ é\nx', "yes"])
def test_how_to_examples(name):
    sheet = json.dumps({"name": name, "entity": "switch.one"})
    text = run_notes(f"console.log(JSON.stringify(examples({sheet})))")
    text = {key: yaml.safe_load(value) for key, value in text.items()}
    assert text["card"]["entity"] == "switch.one"
    assert text["automation"]["alias"] == f"Play {name} at sunset"
    assert text["automation"]["actions"][0]["target"] == {"entity_id": "switch.one"}
    assert text["play"] == {"action": "light_score.play", "data": {"sheet": name}}
    assert text["stop"] == {"action": "light_score.stop"}


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_editor_and_player_agree():
    """Opening and saving a sheet must not change what the lights do."""
    examples = [
        json.loads(path.read_text())
        for path in sorted((ROOT / "docs/examples").glob("*.json"))
    ]
    script = f"""
    const saved = {json.dumps(examples)}.map((sheet) => toSheet(fromSheet(sheet)));
    const lights = [['xy'], ['color_temp'], ['brightness'], ['onoff']].map((modes) => ({{
      id: `light.${{modes[0]}}`, effects: modes[0] === 'xy' ? ['candle'] : [],
      can: abilities({{supported_color_modes: modes}}),
    }}));
    const order = saved.map((sheet) => passes(fromSheet(sheet)).map((p) => [p.begin, p.end, p.start]));
    console.log(JSON.stringify([saved, toSheet(lightTest('Light test', lights)), order]));
    """
    saved, light_test, order = run_notes(script)
    for before, after, editor in zip(examples, saved, order, strict=True):
        sheets.check(after)
        assert timeline.steps(after) == timeline.steps(before)
        assert [list(part) for part in timeline.passes(before)] == editor
    sheets.check(light_test)
