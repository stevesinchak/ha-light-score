"""One switch per sheet. On plays the show, off stops it."""

import asyncio
from pathlib import Path
from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_platform, entity_registry as er
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import sheets
from .const import DOMAIN, SIGNAL_PLAYING
from .player import Player


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry[Player],
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add a switch for every sheet, and keep them matched to the sheets."""
    platform = entity_platform.async_get_current_platform()
    folder = Path(hass.config.path(DOMAIN))
    switches: dict[str, SheetSwitch] = {}
    lock = asyncio.Lock()

    async def sync() -> list[dict[str, Any]]:
        # One at a time, so an older list never removes the switch of a newer sheet
        async with lock:
            listed = await hass.async_add_executor_job(sheets.list_all, folder)
            ids = {sheet["id"] for sheet in listed}
            registry = er.async_get(hass)
            for known in er.async_entries_for_config_entry(registry, entry.entry_id):
                if known.unique_id not in ids:
                    switches.pop(known.unique_id, None)
                    registry.async_remove(known.entity_id)
            new = []
            for sheet in listed:
                if switch := switches.get(sheet["id"]):
                    switch.update_sheet(sheet)
                else:
                    switch = SheetSwitch(entry, sheet)
                    switches[sheet["id"]] = switch
                    new.append(switch)
            await platform.async_add_entities(new)
            return listed

    await sync()
    entry.runtime_data.sync_sheets = sync


class SheetSwitch(SwitchEntity):
    """On while its sheet plays."""

    _attr_has_entity_name = True
    _attr_icon = "mdi:music-clef-treble"
    _attr_should_poll = False

    def __init__(self, entry: ConfigEntry[Player], sheet: dict[str, Any]) -> None:
        """Set up the switch of one sheet."""
        self._player = entry.runtime_data
        self._attr_unique_id = sheet["id"]
        self._attr_device_info = DeviceInfo(
            entry_type=DeviceEntryType.SERVICE,
            identifiers={(DOMAIN, entry.entry_id)},
            name="Light Score",
        )
        self._attr_name = sheet["name"]
        self._attr_available = not sheet["problem"]

    @callback
    def update_sheet(self, sheet: dict[str, Any]) -> None:
        """Follow a change to the sheet."""
        if not sheet["problem"]:
            self._attr_name = sheet["name"]
        self._attr_available = not sheet["problem"]
        if self.hass:  # not when the user has disabled this switch
            self.async_write_ha_state()

    async def async_added_to_hass(self) -> None:
        """Follow the player."""
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, SIGNAL_PLAYING, self.async_write_ha_state
            )
        )

    @property
    def is_on(self) -> bool:
        """Return whether this sheet is playing."""
        return self._player.playing == self._attr_name

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Play the sheet from the start."""
        await self._player.play_saved(self._attr_name)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Stop the show, but only if it is this one."""
        await self._player.stop(self._attr_name)
