"""Tests for the switches, one per sheet."""

import json

import pytest

from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import entity_registry as er

from .test_editor import SHEET, ask  # noqa: F401 - ask is a fixture
from .test_player import ended

ONE, TWO = "switch.light_score_one", "switch.light_score_two"


def sheet(name, **fields):
    return SHEET | {"name": name} | fields


@pytest.fixture
async def two(ask):  # noqa: F811
    for name in ("One", "Two"):
        await ask("sheets/save", sheet=sheet(name), replaces=None)


async def turn(hass, state, switch):
    await hass.services.async_call(
        "switch", f"turn_{state}", {"entity_id": switch}, blocking=True
    )


def states(hass):
    return {s.entity_id: s.state for s in hass.states.async_all("switch")}


async def test_play_and_stop(hass, two, lights):
    assert states(hass) == {ONE: "off", TWO: "off"}
    await turn(hass, "on", ONE)
    assert states(hass) == {ONE: "on", TWO: "off"}
    # Turning off a switch that is not playing leaves the other show alone
    await turn(hass, "off", TWO)
    assert states(hass)[ONE] == "on"
    await turn(hass, "on", TWO)
    assert states(hass) == {ONE: "off", TWO: "on"}
    await turn(hass, "off", TWO)
    assert states(hass) == {ONE: "off", TWO: "off"}
    assert lights.calls[-1][2] == {"brightness": 40, "xy_color": (0.3, 0.4)}


async def test_turns_itself_off(hass, entry, ask):  # noqa: F811
    cues = [{"at": 0, "state": "off"}]
    short = sheet("One", length=0.25, tracks=[{"light": "light.a", "cues": cues}])
    await ask("sheets/save", sheet=short, replaces=None)
    await turn(hass, "on", ONE)
    assert states(hass)[ONE] == "on"
    await ended(entry)
    assert states(hass)[ONE] == "off"


async def test_follows_the_sheets(hass, two, ask, config_dir):  # noqa: F811
    await turn(hass, "on", ONE)
    await ask("sheets/save", sheet=sheet("Renamed"), replaces="One")
    assert states(hass) == {ONE: "on", TWO: "off"}
    assert hass.states.get(ONE).name == "Light Score Renamed"
    await turn(hass, "off", ONE)
    assert states(hass)[ONE] == "off"

    await ask("sheets/delete", name="Two")
    await hass.async_block_till_done()
    assert states(hass) == {ONE: "off"}

    # Files changed by hand are picked up when the list is opened
    (config_dir / "light_score" / "one.json").write_text("{")
    (config_dir / "light_score" / "new.json").write_text(json.dumps(sheet("New")))
    listed = {s["id"]: s["switch"] for s in await ask("sheets/list")}
    assert listed == {"one": ONE, "new": "switch.light_score_new"}
    assert states(hass) == {ONE: "unavailable", "switch.light_score_new": "off"}


async def test_reload_keeps_the_switches(hass, entry, two, config_dir):
    er.async_get(hass).async_update_entity(ONE, new_entity_id="switch.mine")
    er.async_get(hass).async_update_entity(
        TWO, disabled_by=er.RegistryEntryDisabler.USER
    )
    await turn(hass, "on", "switch.mine")
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert states(hass) == {"switch.mine": "off"}
    await entry.runtime_data.sync_sheets()
    (config_dir / "light_score" / "one.json").unlink()
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert states(hass) == {}


async def test_two_sheets_with_one_name(hass, two, config_dir):
    path = config_dir / "light_score" / "copy.json"
    path.write_text(json.dumps(sheet("One")))
    with pytest.raises(ServiceValidationError, match="More than one"):
        await turn(hass, "on", ONE)
