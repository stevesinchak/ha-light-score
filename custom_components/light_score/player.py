"""Play a light sheet on Home Assistant lights and put the lights back afterwards."""

import asyncio
from collections.abc import Awaitable, Callable, Coroutine
import csv
import logging
from pathlib import Path
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE
from homeassistant.core import Event, HomeAssistant, State, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.storage import Store

from . import sheets, timeline
from .const import DOMAIN, SIGNAL_PLAYING

_LOGGER = logging.getLogger(__name__)

SETTLE_SECONDS = 2
ANSWER_SECONDS = 10
RECOVERY_SECONDS = 300
COLOR_FIELDS = {
    "color_temp": ("color_temp_kelvin", "color_temp_kelvin"),
    "hs": ("hs_color", "hs_color"),
    "rgb": ("rgb_color", "rgb_color"),
    "rgbw": ("rgbw_color", "rgbw_color"),
    "rgbww": ("rgbww_color", "rgbww_color"),
    "xy": ("xy_color", "xy_color"),
    "white": ("white", "brightness"),
}
LOG_FIELDS = ["light", "state", "due", "sent", "reported", "note"]

# A light service and its data. A list, because it is stored as JSON.
type Command = list[Any]


def cue_command(cue: dict[str, Any]) -> Command:
    """Return the command that carries out a cue."""
    if cue["state"] == "off":
        return ["turn_off", {"transition": cue.get("fade", 0)}]
    data = {"brightness_pct": cue["brightness"]}
    if cue["state"] == "effect":
        return ["turn_on", data | {"effect": cue["effect"]}]
    if "rgb" in cue:
        data["rgb_color"] = cue["rgb"]
    else:
        data["color_temp_kelvin"] = cue["kelvin"]
    return ["turn_on", data | {"transition": cue.get("fade", 0)}]


def restore_command(state: State | None) -> Command | None:
    """Return the command that brings a light back to this state."""
    if state is None or state.state not in (STATE_ON, STATE_OFF):
        return None
    if state.state == STATE_OFF:
        return ["turn_off", {}]
    data = {}
    if (brightness := state.attributes.get("brightness")) is not None:
        data["brightness"] = brightness
    effect = state.attributes.get("effect")
    if effect and effect.lower() not in ("off", "none"):
        # Leave out the color: on some lights a color change cancels the effect
        return ["turn_on", data | {"effect": effect}]
    if fields := COLOR_FIELDS.get(state.attributes.get("color_mode")):
        field, attribute = fields
        if (color := state.attributes.get(attribute)) is not None:
            data[field] = color
    return ["turn_on", data]


class Player:
    """Plays one show at a time."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, folder: Path) -> None:
        """Set up an idle player."""
        # Lists the sheets and makes the switches match them. Set by switch.py
        self.sync_sheets: Callable[[], Awaitable[list[dict[str, Any]]]]
        self._hass = hass
        self._entry = entry
        self._folder = folder
        self._store: Store[dict[str, Command]] = Store(
            hass, 1, f"{DOMAIN}.saved_lights"
        )
        self._lock = asyncio.Lock()
        self._task: asyncio.Task | None = None
        self._calls: set[asyncio.Task] = set()
        # Lights still to be put back, and when each light was last put back
        self._saved: dict[str, Command] = {}
        self._restored: dict[str, tuple[float, Command]] = {}
        self._name = ""
        self._start = 0.0
        self._log: list[dict[str, Any]] = []
        self._warned: set[str] = set()
        self._stop_listening = None

    async def recover(self) -> None:
        """Put lights back if Home Assistant stopped during a show."""
        if saved := await self._store.async_load():
            self._saved = saved
            self._task = self._background(self._recover())

    @property
    def last_run(self) -> dict[str, Any]:
        """Return the timing log of the current or latest show."""
        return {"playing": self._task is not None, "log": self._log}

    @property
    def playing(self) -> str:
        """Return the name of the sheet that is playing, or an empty string."""
        return self._name

    @callback
    def _now_playing(self, name: str) -> None:
        self._name = name
        async_dispatcher_send(self._hass, SIGNAL_PLAYING)

    @callback
    def renamed(self, old: str, new: str) -> None:
        """Keep track of a sheet that is renamed while it plays."""
        if self._name == old:
            self._now_playing(new)

    async def play_saved(self, name: str) -> None:
        """Play the saved sheet with this name."""
        try:
            sheet = await self._hass.async_add_executor_job(
                sheets.load, self._folder, name
            )
        except sheets.SheetError as err:
            raise ServiceValidationError(str(err)) from err
        await self.play(sheet)

    async def play(self, sheet: dict[str, Any], at: float = 0) -> None:
        """Start a checked sheet from a time, stopping any show that is playing."""
        async with self._lock:
            await self._stop()
            lights = [track["light"] for track in sheet["tracks"]]
            self._saved = self._snapshot(lights)
            await self._store.async_save(self._saved)
            self._log = []
            self._warned = set()
            self._stop_listening = async_track_state_change_event(
                self._hass, lights, self._light_reported
            )
            lead = sheet.get("light_lead_ms", 0) / 1000
            self._start = self._hass.loop.time() + lead - at
            self._now_playing(sheet["name"])
            self._task = self._background(self._show(sheet))

    async def stop(self, name: str | None = None) -> bool:
        """Stop the show and put the lights back. With a name, only if that sheet plays."""
        async with self._lock:
            if name is not None and name != self._name:
                return False
            await self._stop()
            return True

    def _background(self, work: Coroutine[Any, Any, None]) -> asyncio.Task:
        return self._entry.async_create_background_task(self._hass, work, DOMAIN)

    async def _show(self, sheet: dict[str, Any]) -> None:
        at_end = sheet.get("at_end", "restore")
        try:
            await timeline.run(
                sheet, self._send, self._hass.loop.time, asyncio.sleep, self._start
            )
        except Exception:
            _LOGGER.exception("“%s” failed, putting the lights back", self._name)
            at_end = "restore"
        async with self._lock:
            await self._finish(at_end)
            self._task = None

    async def _stop(self) -> None:
        # Saved lights without a task mean an earlier play or stop was interrupted
        if self._task is None and not self._saved:
            return
        if self._task:
            self._task.cancel()
            await asyncio.wait([self._task])
            self._task = None
        await self._finish("restore")

    async def _finish(self, at_end: str) -> None:
        if self._calls:
            # A cue still on its way must not land after the lights are put back
            _, late = await asyncio.wait(self._calls, timeout=SETTLE_SECONDS)
            for call in late:
                call.cancel()
        if at_end == "restore":
            for light in self._saved.keys() - self._reachable().keys():
                _LOGGER.warning("%s is unreachable and was not put back", light)
            await self._restore(self._reachable())
        elif at_end == "off":
            await self._call_all(dict.fromkeys(self._saved, ["turn_off", {}]))
        self._saved = {}
        await self._store.async_remove()
        if self._stop_listening:
            self._stop_listening()
            self._stop_listening = None
            await self._hass.async_add_executor_job(
                self._write_log, self._name, self._log
            )
        self._now_playing("")

    async def _recover(self) -> None:
        deadline = self._hass.loop.time() + RECOVERY_SECONDS
        while self._saved and self._hass.loop.time() < deadline:
            await self._restore(self._reachable())
            if self._saved:
                await asyncio.sleep(1)
        async with self._lock:
            await self._finish("restore")
            self._task = None

    def _snapshot(self, lights: list[str]) -> dict[str, Command]:
        now = self._hass.loop.time()
        saved = {}
        for light in lights:
            restored_at, command = self._restored.get(light, (0.0, None))
            # Just after a restore, Home Assistant may still show the last show's color
            if command is None or now - restored_at > SETTLE_SECONDS:
                command = restore_command(self._hass.states.get(light))
            if command:
                saved[light] = command
        return saved

    def _reachable(self) -> dict[str, Command]:
        return {
            light: command
            for light, command in self._saved.items()
            if (state := self._hass.states.get(light))
            and state.state != STATE_UNAVAILABLE
        }

    async def _restore(self, commands: dict[str, Command]) -> None:
        await self._call_all(commands)
        now = self._hass.loop.time()
        for light, command in commands.items():
            self._restored[light] = (now, command)
            self._saved.pop(light, None)

    async def _call_all(self, commands: dict[str, Command]) -> None:
        await asyncio.gather(
            *(self._call(light, command) for light, command in commands.items())
        )

    async def _call(self, light: str, command: Command) -> None:
        service, data = command
        try:
            async with asyncio.timeout(ANSWER_SECONDS):
                await self._hass.services.async_call(
                    "light", service, {"entity_id": light, **data}, blocking=True
                )
        except TimeoutError:
            _LOGGER.warning("%s did not answer %s", light, service)
        except Exception as err:  # noqa: BLE001 - one light must not stop the others
            _LOGGER.warning("%s did not accept %s: %s", light, service, err)

    @callback
    def _send(self, step: timeline.Step) -> None:
        entry = {
            "light": step.light,
            "state": step.cue["state"],
            "due": round(step.at, 3),
            "sent": self._elapsed(),
        }
        self._log.append(entry)
        if problem := self._problem(step):
            entry |= {"sent": None, "note": problem}
            if problem not in self._warned:
                self._warned.add(problem)
                _LOGGER.warning("“%s”: %s, skipping it", self._name, problem)
            return
        call = self._background(self._call(step.light, cue_command(step.cue)))
        self._calls.add(call)
        call.add_done_callback(self._calls.discard)

    def _problem(self, step: timeline.Step) -> str | None:
        state = self._hass.states.get(step.light)
        if state is None:
            return f"{step.light} does not exist"
        if state.state == STATE_UNAVAILABLE:
            return f"{step.light} is unreachable"
        effect = step.cue.get("effect")
        if effect and effect not in (state.attributes.get("effect_list") or []):
            return f"{step.light} has no effect named {effect}"
        return None

    def _elapsed(self) -> float:
        return round(self._hass.loop.time() - self._start, 3)

    @callback
    def _light_reported(self, event: Event) -> None:
        # shortcut: takes the first report after a cue as its answer, so a slow report
        # can be credited to the next cue. The video recording is the real measure.
        light, new = event.data["entity_id"], event.data["new_state"]
        latest = next((e for e in reversed(self._log) if e["light"] == light), None)
        if not latest or latest["sent"] is None or "reported" in latest or not new:
            return
        if new.state == (STATE_OFF if latest["state"] == "off" else STATE_ON):
            latest["reported"] = self._elapsed()

    def _write_log(self, name: str, entries: list[dict[str, Any]]) -> None:
        path = self._folder / "logs" / f"{sheets.slug(name)}.csv"
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("w", encoding="utf-8", newline="") as file:
                writer = csv.DictWriter(file, LOG_FIELDS)
                writer.writeheader()
                writer.writerows(entries)
        except OSError as err:
            _LOGGER.warning("The timing log could not be saved: %s", err)
