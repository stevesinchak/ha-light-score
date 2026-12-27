"""Tests for playback against fake lights in a test Home Assistant."""

import asyncio
import csv
import json
from pathlib import Path

import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    setup_test_component_platform,
)

from custom_components.light_score import player as player_module
from custom_components.light_score.const import DOMAIN
from homeassistant.components.light import (
    ColorMode,
    LightEntity,
    LightEntityFeature,
)
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.setup import async_setup_component

from .conftest import BEFORE

STORE_KEY = "light_score.saved_lights"


def red(at, **fields):
    return {"at": at, "state": "color", "rgb": [255, 0, 0], "brightness": 50} | fields


def off(at):
    return {"at": at, "state": "off"}


async def play(hass, tracks, name="Test", length=0.5, **fields):
    sheet = {
        "format": 1,
        "name": name,
        "length": length,
        "tracks": [{"light": light, "cues": cues} for light, cues in tracks.items()],
    } | fields
    path = Path(hass.config.path(DOMAIN, f"{name}.json"))
    path.write_text(json.dumps(sheet))  # noqa: ASYNC240
    await hass.services.async_call(DOMAIN, "play", {"sheet": name}, blocking=True)


async def stop(hass):
    await hass.services.async_call(DOMAIN, "stop", {}, blocking=True)


async def ended(entry):
    async with asyncio.timeout(5):
        while entry.runtime_data._task:  # noqa: ASYNC110
            await asyncio.sleep(0.01)


RESTORED = [
    ("light.a", "turn_on", {"brightness": 40, "xy_color": (0.3, 0.4)}),
    ("light.b", "turn_off", {}),
    ("light.c", "turn_on", {"brightness": 90, "effect": "candle"}),
]


async def test_cues_become_light_commands(hass, entry, lights):
    white = {"at": 0, "state": "color", "kelvin": 2700, "brightness": 60}
    effect = {"at": 0, "state": "effect", "effect": "candle", "brightness": 80}
    await play(
        hass,
        {"light.a": [red(0, fade=0.5)], "light.b": [white], "light.c": [effect]},
    )
    assert lights.calls == [
        (
            "light.a",
            "turn_on",
            {"brightness_pct": 50, "rgb_color": [255, 0, 0], "transition": 0.5},
        ),
        (
            "light.b",
            "turn_on",
            {"brightness_pct": 60, "color_temp_kelvin": 2700, "transition": 0},
        ),
        ("light.c", "turn_on", {"brightness_pct": 80, "effect": "candle"}),
    ]


async def test_stop_restores_even_when_sheet_holds(hass, entry, lights, hass_storage):
    await play(hass, {light: [red(0)] for light in BEFORE}, at_end="hold", length=60)
    assert STORE_KEY in hass_storage
    lights.calls.clear()
    await stop(hass)
    assert sorted(lights.calls, key=lambda call: call[0]) == RESTORED
    assert STORE_KEY not in hass_storage
    lights.calls.clear()
    await stop(hass)
    assert lights.calls == []


@pytest.mark.parametrize(
    ("at_end", "expected"),
    [
        ("restore", RESTORED),
        ("hold", []),
        ("off", [(light, "turn_off", {}) for light in BEFORE]),
    ],
)
async def test_natural_end(hass, entry, lights, hass_storage, at_end, expected):
    await play(hass, {light: [red(0)] for light in BEFORE}, at_end=at_end)
    lights.calls.clear()
    await ended(entry)
    assert sorted(lights.calls, key=lambda call: call[0]) == expected
    assert STORE_KEY not in hass_storage


async def test_lights_are_saved_before_the_first_cue(
    hass, entry, lights, hass_storage, monkeypatch
):
    saved_at_cue = []
    call = player_module.Player._call

    async def spy(self, light, command):
        saved_at_cue.append(STORE_KEY in hass_storage)
        await call(self, light, command)

    monkeypatch.setattr(player_module.Player, "_call", spy)
    await play(hass, {"light.a": [red(0)]})
    assert saved_at_cue == [True]


async def test_problem_lights_do_not_stop_the_show(hass, entry, lights, caplog):
    lights.trouble["light.a"] = HomeAssistantError("no answer")
    hass.states.async_set("light.gone", "unavailable")
    disco = {"at": 0, "state": "effect", "effect": "disco", "brightness": 80}
    await play(
        hass,
        {
            "light.a": [red(0)],
            "light.gone": [red(0), off(0.5)],
            "light.missing": [red(0)],
            "light.c": [disco],
            "light.b": [red(0), off(0.5)],
        },
        length=1,
    )
    await ended(entry)
    # The show, then the lights that could be put back
    assert [call[:2] for call in lights.calls] == [
        ("light.b", "turn_on"),
        ("light.b", "turn_off"),
        ("light.c", "turn_on"),
        ("light.b", "turn_off"),
    ]
    assert "light.a did not accept turn_on: no answer" in caplog.text
    # Its cue is the first of the show
    assert "“Test”: light.missing does not exist" in caplog.text
    assert "light.c has no effect named disco" in caplog.text
    assert caplog.text.count("light.gone is unreachable") == 1


async def test_slow_light_neither_delays_others_nor_lands_after_restore(
    hass, entry, lights
):
    lights.trouble["light.a"] = 0.3
    await play(hass, {"light.a": [red(0)], "light.b": [red(0)]}, length=60)
    assert [call[0] for call in lights.calls] == ["light.b"]
    # The cue is still on its way when a fast restore begins
    lights.trouble.clear()
    await stop(hass)
    await asyncio.sleep(0.35)
    assert [c for c in lights.calls if c[0] == "light.a"][-1] == RESTORED[0]


async def test_light_that_never_answers_does_not_hold_up_stop(
    hass, entry, lights, monkeypatch, caplog
):
    monkeypatch.setattr(player_module, "ANSWER_SECONDS", 0.1, raising=False)
    await play(hass, {"light.a": [red(0)], "light.b": [red(0)]}, length=60)
    lights.trouble["light.a"] = 60
    async with asyncio.timeout(2):
        await stop(hass)
    assert lights.calls[-1] == RESTORED[1]
    assert "light.a did not answer turn_on" in caplog.text


async def test_second_show_keeps_the_original_states(hass, entry, lights):
    await play(hass, {"light.a": [red(0)]}, name="One", length=60)
    # Home Assistant shows the first show's color, and hears of the restore late
    hass.states.async_set("light.a", "on", {"brightness": 255, "color_mode": "xy"})
    lights.silent = True
    await play(hass, {"light.a": [red(0)], "light.b": [red(0)]}, name="Two", length=60)
    assert RESTORED[0] in lights.calls
    lights.calls.clear()
    await stop(hass)
    assert sorted(lights.calls, key=lambda call: call[0]) == RESTORED[:2]


async def test_unknown_sheet_leaves_the_show_playing(hass, entry, lights):
    await play(hass, {"light.a": [red(0)]}, length=60)
    with pytest.raises(ServiceValidationError, match="No sheet named"):
        await hass.services.async_call(DOMAIN, "play", {"sheet": "No"}, blocking=True)
    assert len(lights.calls) == 1


async def test_unload_restores(hass, entry, lights):
    await play(hass, {"light.a": [red(0)]}, length=60)
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert lights.calls[-1] == RESTORED[0]


async def test_restart_restores_lights_as_they_appear(
    hass, config_dir, lights, hass_storage
):
    hass_storage[STORE_KEY] = {
        "version": 1,
        "key": STORE_KEY,
        "data": {
            "light.a": ["turn_on", {"brightness": 40}],
            "light.b": ["turn_off", {}],
        },
    }
    hass.states.async_set("light.b", "unavailable")
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await asyncio.sleep(0.05)
    assert lights.calls == [("light.a", "turn_on", {"brightness": 40})]
    hass.states.async_set("light.b", "on")
    await ended(entry)
    assert lights.calls[1:] == [("light.b", "turn_off", {})]
    assert STORE_KEY not in hass_storage


async def test_timing_log(hass, entry, lights, config_dir):
    await play(
        hass, {"light.a": [red(0), off(0.5)], "light.missing": [red(0)]}, length=1
    )
    await ended(entry)
    with (config_dir / "light_score" / "logs" / "test.csv").open() as file:
        rows = list(csv.DictReader(file))
    assert [(row["light"], row["due"]) for row in rows] == [
        ("light.a", "0.0"),
        ("light.missing", "0.0"),
        ("light.a", "0.5"),
    ]
    assert 0.5 <= float(rows[2]["sent"]) < 0.6
    assert float(rows[2]["reported"]) >= float(rows[2]["sent"])
    assert rows[1]["note"] == "light.missing does not exist"
    assert rows[1]["sent"] == rows[1]["reported"] == ""


async def test_config_flow(hass):
    flow = hass.config_entries.flow
    form = await flow.async_init(DOMAIN, context={"source": "user"})
    assert form["type"] == "form"
    done = await flow.async_configure(form["flow_id"], {})
    assert done["type"] == "create_entry"
    again = await flow.async_init(DOMAIN, context={"source": "user"})
    assert again["reason"] == "single_instance_allowed"


class SimpleLight(LightEntity):
    """A light that is on, and records what Home Assistant asks of it."""

    _attr_should_poll = False
    _attr_is_on = True
    _attr_supported_features = LightEntityFeature.TRANSITION

    def __init__(self, mode, **attributes):
        self.entity_id = f"light.{mode}"
        self._attr_color_mode = mode
        self._attr_supported_color_modes = {mode}
        self.asked = []
        for name, value in attributes.items():
            setattr(self, f"_attr_{name}", value)

    async def async_turn_on(self, **data):
        self.asked.append(data)

    async def async_turn_off(self, **data):
        self.asked.append("off")


async def test_simple_lights_are_asked_only_for_what_they_can_do(hass, entry):
    simple = [
        SimpleLight(ColorMode.ONOFF),
        SimpleLight(ColorMode.BRIGHTNESS, brightness=40),
        SimpleLight(ColorMode.COLOR_TEMP, brightness=40, color_temp_kelvin=4000),
    ]
    setup_test_component_platform(hass, "light", simple)
    assert await async_setup_component(hass, "light", {"light": {"platform": "test"}})
    await hass.async_block_till_done()
    cue = {"at": 0, "state": "color", "kelvin": 2700, "brightness": 100, "fade": 0}
    await play(hass, {light.entity_id: [cue] for light in simple}, length=60)
    await asyncio.sleep(0)
    await stop(hass)
    assert [light.asked for light in simple] == [
        [{"transition": 0}, {}],
        [{"brightness": 255, "transition": 0}, {"brightness": 40}],
        [
            {"brightness": 255, "color_temp_kelvin": 2700, "transition": 0},
            {"brightness": 40, "color_temp_kelvin": 4000},
        ],
    ]
