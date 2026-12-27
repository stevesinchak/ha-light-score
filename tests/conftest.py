"""Shared test setup."""

import asyncio

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.light_score.const import DOMAIN

BEFORE = {
    "light.a": ("on", {"brightness": 40, "color_mode": "xy", "xy_color": (0.3, 0.4)}),
    "light.b": ("off", {}),
    "light.c": ("on", {"brightness": 90, "effect": "candle", "color_mode": "xy"}),
}


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations):
    """Let the test Home Assistant load custom_components."""


@pytest.fixture
def config_dir(hass, tmp_path):
    hass.config.config_dir = str(tmp_path)
    return tmp_path


@pytest.fixture
def lights(hass):
    """Fake lights that record commands and report their new state."""
    calls = []
    trouble = {}
    for light, (state, attributes) in BEFORE.items():
        hass.states.async_set(light, state, attributes | {"effect_list": ["candle"]})

    async def handle(call):
        light = call.data["entity_id"]
        if isinstance(problem := trouble.get(light), Exception):
            raise problem
        if problem:
            await asyncio.sleep(problem)
        data = {k: v for k, v in call.data.items() if k != "entity_id"}
        calls.append((light, call.service, data))
        if handle.silent:
            return
        old = hass.states.get(light).attributes
        hass.states.async_set(
            light, call.service.removeprefix("turn_"), {**old, "last": str(data)}
        )

    hass.services.async_register("light", "turn_on", handle)
    hass.services.async_register("light", "turn_off", handle)
    handle.calls, handle.trouble, handle.silent = calls, trouble, False
    return handle


@pytest.fixture
async def entry(hass, config_dir, lights):
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    yield entry
    if entry.state.recoverable:
        await hass.config_entries.async_unload(entry.entry_id)
