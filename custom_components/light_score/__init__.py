"""Light Score: play short, timed light shows."""

import hashlib
from pathlib import Path

import voluptuous as vol

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import DOMAIN
from .player import Player

type LightScoreEntry = ConfigEntry[Player]

PANEL_URL = "light-score"
PLATFORMS = [Platform.SWITCH]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


FRONTEND = Path(__file__).parent / "frontend"


def _fingerprint() -> str:
    """Return a value that changes with the editor's files, so browsers reload them."""
    digest = hashlib.sha256()
    for path in sorted(FRONTEND.glob("*.js")):
        digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the actions, the editor's commands and its files."""

    def player() -> Player:
        entries = hass.config_entries.async_loaded_entries(DOMAIN)
        if not entries:
            raise ServiceValidationError("Light Score is not set up")
        return entries[0].runtime_data

    async def play(call: ServiceCall) -> None:
        await player().play_saved(call.data["sheet"])

    async def stop(call: ServiceCall) -> None:
        await player().stop()

    hass.services.async_register(
        DOMAIN, "play", play, vol.Schema({vol.Required("sheet"): cv.string})
    )
    hass.services.async_register(DOMAIN, "stop", stop, vol.Schema({}))

    websocket.async_register(hass)
    url = f"/{DOMAIN}_static/{await hass.async_add_executor_job(_fingerprint)}"
    await hass.http.async_register_static_paths(
        [StaticPathConfig(url, str(FRONTEND), False)]
    )
    hass.data[DOMAIN] = url
    return True


async def async_setup_entry(hass: HomeAssistant, entry: LightScoreEntry) -> bool:
    """Start the player."""
    folder = Path(hass.config.path(DOMAIN))
    await hass.async_add_executor_job(lambda: folder.mkdir(exist_ok=True))
    entry.runtime_data = Player(hass, entry, folder)
    await entry.runtime_data.recover()
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name="light-score-panel",
        sidebar_title="Light Score",
        sidebar_icon="mdi:music-clef-treble",
        module_url=f"{hass.data[DOMAIN]}/panel.js",
        require_admin=True,
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: LightScoreEntry) -> bool:
    """Stop any show and put the lights back."""
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    frontend.async_remove_panel(hass, PANEL_URL)
    await entry.runtime_data.stop()
    return True
