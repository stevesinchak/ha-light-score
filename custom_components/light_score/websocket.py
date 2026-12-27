"""Commands the editor uses."""

import asyncio
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from . import sheets
from .const import DOMAIN
from .player import Player


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register every command."""
    folder = Path(hass.config.path(DOMAIN))
    changing = asyncio.Lock()  # one change to the files at a time

    def command(
        name: str,
        fields: dict[Any, Any],
        work: Callable[[dict[str, Any]], Awaitable[Any]],
    ) -> None:
        @websocket_api.websocket_command({vol.Required("type"): name, **fields})
        @websocket_api.require_admin
        @websocket_api.async_response
        async def handle(
            hass: HomeAssistant,
            connection: websocket_api.ActiveConnection,
            msg: dict[str, Any],
        ) -> None:
            try:
                connection.send_result(msg["id"], await work(msg))
            except (sheets.SheetError, OSError) as err:
                connection.send_error(msg["id"], "light_score", str(err))

        websocket_api.async_register_command(hass, handle)

    def player() -> Player:
        entries = hass.config_entries.async_loaded_entries(DOMAIN)
        if not entries:
            raise sheets.SheetError("Light Score is not set up")
        return entries[0].runtime_data

    async def list_sheets(msg: dict[str, Any]) -> list[dict[str, Any]]:
        registry = er.async_get(hass)
        return [
            sheet
            | {"switch": registry.async_get_entity_id("switch", DOMAIN, sheet["id"])}
            for sheet in await player().sync_sheets()
        ]

    async def load(msg: dict[str, Any]) -> dict[str, Any]:
        return await hass.async_add_executor_job(sheets.load, folder, msg["name"])

    async def save(msg: dict[str, Any]) -> str:
        async with changing:
            path = await hass.async_add_executor_job(
                sheets.save, folder, msg["sheet"], msg["replaces"]
            )
            if msg["replaces"]:
                player().renamed(msg["replaces"], msg["sheet"]["name"])
            await player().sync_sheets()
            return path.stem

    async def delete(msg: dict[str, Any]) -> None:
        async with changing:
            await hass.async_add_executor_job(sheets.delete, folder, msg["name"])
            await player().sync_sheets()

    async def play(msg: dict[str, Any]) -> None:
        sheets.check(msg["sheet"])
        await player().play(msg["sheet"], msg["at"])

    async def stop(msg: dict[str, Any]) -> bool:
        return await player().stop(msg["name"])

    async def last_run(msg: dict[str, Any]) -> dict[str, Any]:
        return player().last_run

    name = {vol.Required("name"): str}
    sheet = {vol.Required("sheet"): dict}
    command("light_score/sheets/list", {}, list_sheets)
    command("light_score/sheets/load", name, load)
    command(
        "light_score/sheets/save",
        sheet | {vol.Required("replaces"): vol.Any(str, None)},
        save,
    )
    command("light_score/sheets/delete", name, delete)
    command(
        "light_score/play",
        sheet
        | {vol.Optional("at", default=0): vol.All(vol.Coerce(float), vol.Range(min=0))},
        play,
    )
    command("light_score/stop", name, stop)
    command("light_score/last_run", {}, last_run)
