"""Load, save and check light sheets. Plain Python: do not import Home Assistant here."""

import json
import math
import os
from pathlib import Path
import re
from typing import Any

from .timeline import duration

GRID = 0.25  # beats
MAX_LENGTH = 4000  # beats, the same as in notes.js
AT_END = ("restore", "hold", "off")
SHEET_FIELDS = {
    "format",
    "name",
    "length",
    "song",  # no longer used, but older sheets have it
    "light_lead_ms",
    "at_end",
    "tempo",
    "beats_per_measure",
    "repeats",
    "tracks",
}
CUE_FIELDS = {
    "color": {"rgb", "kelvin", "brightness"},
    "effect": {"effect", "brightness"},
    "off": set(),
}


class SheetError(Exception):
    """A sheet cannot be used. The message is meant for the user."""


def _number(value: Any) -> bool:
    # bool is an int in Python, and json.loads accepts NaN and Infinity
    return (
        isinstance(value, int | float)
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _integer(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _fail_unknown(where: str, given: dict, allowed: set[str]) -> None:
    if unknown := sorted(set(given) - allowed):
        raise SheetError(f"{where}: unexpected {', '.join(unknown)}")


def check(sheet: Any) -> None:
    """Raise SheetError if the sheet breaks a rule for sheet files."""
    if not isinstance(sheet, dict):
        raise SheetError("A sheet must be a JSON object")
    if sheet.get("format") != 1:
        raise SheetError("format must be 1")
    name = sheet.get("name")
    if not isinstance(name, str) or not name.strip():
        raise SheetError("The sheet needs a name")
    _fail_unknown("Sheet", sheet, SHEET_FIELDS)
    if not _number(length := sheet.get("length")) or length <= 0:
        raise SheetError("length must be a number of beats above 0")
    if length > MAX_LENGTH:
        raise SheetError(f"length can be at most {MAX_LENGTH} beats")
    if not _number(lead := sheet.get("light_lead_ms", 0)) or lead < 0:
        raise SheetError("light_lead_ms must be 0 or more")
    if sheet.get("at_end", "restore") not in AT_END:
        raise SheetError(f"at_end must be one of: {', '.join(AT_END)}")
    if not _number(tempo := sheet.get("tempo", 60)) or not 20 <= tempo <= 300:
        raise SheetError("tempo must be from 20 to 300 beats per minute")
    beats = sheet.get("beats_per_measure", 4)
    if not _integer(beats) or not 1 <= beats <= 12:
        raise SheetError("beats_per_measure must be a whole number from 1 to 12")
    _check_repeats(sheet.get("repeats", []), math.ceil(length / beats))
    tracks = sheet.get("tracks")
    if not isinstance(tracks, list):
        raise SheetError("tracks must be a list")

    lights = set()
    for number, track in enumerate(tracks, 1):
        if not isinstance(track, dict):
            raise SheetError(f"Track {number} must be a JSON object")
        light = track.get("light")
        if not isinstance(light, str) or not re.fullmatch(r"light\.[a-z0-9_]+", light):
            raise SheetError(f"Track {number}: light must look like light.porch_left")
        if light in lights:
            raise SheetError(f"{light} appears on two tracks")
        lights.add(light)
        _fail_unknown(light, track, {"light", "cues"})
        _check_cues(light, track.get("cues"), length)


def _check_repeats(repeats: Any, measures: int) -> None:
    if not isinstance(repeats, list):
        raise SheetError("repeats must be a list")
    for number, repeat in enumerate(repeats, 1):
        where = f"Repeat {number}"
        if not isinstance(repeat, dict):
            raise SheetError(f"{where} must be a JSON object")
        _fail_unknown(where, repeat, {"first", "last", "times"})
        first, last, times = (repeat.get(k) for k in ("first", "last", "times"))
        if not _integer(first) or not _integer(last) or not 1 <= first <= last:
            raise SheetError(f"{where}: first and last must be measure numbers")
        if last > measures:
            raise SheetError(f"{where}: the sheet has only {measures} measures")
        if not _integer(times) or not 2 <= times <= 99:
            raise SheetError(f"{where}: times must be a whole number from 2 to 99")
    ordered = sorted(repeats, key=lambda repeat: repeat["first"])
    for repeat, following in zip(ordered, ordered[1:], strict=False):
        if following["first"] <= repeat["last"]:
            raise SheetError(f"Two repeats cover measure {following['first']}")


def _check_cues(light: str, cues: Any, length: float) -> None:
    if not isinstance(cues, list):
        raise SheetError(f"{light}: cues must be a list")
    for number, cue in enumerate(cues, 1):
        if not isinstance(cue, dict) or not _number(at := cue.get("at")) or at < 0:
            raise SheetError(f"{light}, cue {number}: at must be 0 or more beats")
        where = f"{light} at beat {at:g}"
        if at % GRID:
            raise SheetError(f"{where}: not on the quarter-beat grid")
        if at > length:
            raise SheetError(f"{where}: after the end of the sheet ({length:g} beats)")
        if at == length:
            raise SheetError(
                f"{where}: at the end of the sheet, so it needs to be earlier"
            )
        _check_state(where, cue)

    ordered = sorted(cues, key=lambda cue: cue["at"])
    for cue, following in zip(ordered, ordered[1:], strict=False):
        where = f"{light} at beat {cue['at']:g}"
        if cue["at"] == following["at"]:
            raise SheetError(f"{where}: two cues at the same time")
        if cue["at"] + cue.get("fade", 0) > following["at"]:
            raise SheetError(
                f"{where}: the fade runs past the next cue at beat {following['at']:g}"
            )


def _check_state(where: str, cue: dict) -> None:
    state = cue.get("state")
    if not isinstance(state, str) or state not in CUE_FIELDS:
        raise SheetError(f"{where}: state must be color, effect or off")
    _fail_unknown(
        f"{where} ({state})", cue, {"at", "state", "fade"} | CUE_FIELDS[state]
    )
    if not _number(fade := cue.get("fade", 0)) or fade < 0:
        raise SheetError(f"{where}: fade must be 0 or more beats")
    if state == "off":
        return
    if not _number(brightness := cue.get("brightness")) or not 1 <= brightness <= 100:
        raise SheetError(f"{where}: brightness must be from 1 to 100")
    if state == "effect":
        if not isinstance(cue.get("effect"), str) or not cue["effect"]:
            raise SheetError(f"{where}: effect needs a name")
        if fade:
            raise SheetError(f"{where}: an effect starts instantly, so fade must be 0")
        return
    if ("rgb" in cue) == ("kelvin" in cue):
        raise SheetError(f"{where}: a color needs either rgb or kelvin")
    if "kelvin" in cue:
        if not _integer(cue["kelvin"]) or cue["kelvin"] <= 0:
            raise SheetError(f"{where}: kelvin must be a whole number above 0")
        return
    rgb = cue["rgb"]
    if (
        not isinstance(rgb, list)
        or len(rgb) != 3
        or not all(_integer(part) and 0 <= part <= 255 for part in rgb)
    ):
        raise SheetError(f"{where}: rgb must be three whole numbers from 0 to 255")


def _read(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError) as err:
        raise SheetError(f"{path.name} cannot be read: {err}") from err


def _files_named(folder: Path, name: str) -> tuple[list[tuple[Path, Any]], list[str]]:
    """Return the sheets with this name, and the problems with unreadable files."""
    found, problems = [], []
    for path in sorted(folder.glob("*.json")):
        try:
            sheet = _read(path)
        except SheetError as err:
            problems.append(str(err))
            continue
        if isinstance(sheet, dict) and sheet.get("name") == name:
            found.append((path, sheet))
    if len(found) > 1:
        files = ", ".join(path.name for path, _ in found)
        raise SheetError(f"More than one sheet is named “{name}”: {files}")
    return found, problems


def load(folder: Path, name: str) -> dict[str, Any]:
    """Return the checked sheet with this name."""
    found, problems = _files_named(folder, name)
    if not found:
        raise SheetError(". ".join([f"No sheet named “{name}” in {folder}", *problems]))
    path, sheet = found[0]
    try:
        check(sheet)
    except SheetError as err:
        raise SheetError(f"{path.name}: {err}") from err
    return sheet


def slug(name: str) -> str:
    """Return a safe file name, without extension."""
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:60] or "sheet"


def list_all(folder: Path) -> list[dict[str, Any]]:
    """Describe every sheet: its file, name, lights, and what is wrong, if anything.

    The id is the file name, which stays the same when a sheet is renamed.
    """
    result = []
    for path in sorted(folder.glob("*.json")):
        name, problem = path.name, None
        seconds, lights = 0.0, []
        try:
            sheet = _read(path)
            if isinstance(sheet, dict) and isinstance(sheet.get("name"), str):
                name = sheet["name"]
            check(sheet)
            seconds = duration(sheet)
            lights = [track["light"] for track in sheet["tracks"]]
        except SheetError as err:
            problem = str(err)
        result.append(
            {
                "id": path.stem,
                "name": name,
                "problem": problem,
                "seconds": seconds,
                "lights": lights,
            }
        )
    return result


def delete(folder: Path, name: str) -> None:
    """Delete the sheet with this name."""
    found, _ = _files_named(folder, name)
    if not found:
        raise SheetError(f"No sheet named “{name}”")
    found[0][0].unlink()


def save(folder: Path, sheet: dict[str, Any], replaces: str | None = None) -> Path:
    """Check and save a sheet, overwriting only the sheet named in replaces."""
    check(sheet)
    folder.mkdir(parents=True, exist_ok=True)
    name = sheet["name"]
    if name != replaces and _files_named(folder, name)[0]:
        raise SheetError(f"There is already a sheet named “{name}”")
    old = _files_named(folder, replaces)[0] if replaces else []
    if old:
        path = old[0][0]
    else:
        base = slug(name)
        path, number = folder / f"{base}.json", 2
        while path.exists():
            path, number = folder / f"{base}_{number}.json", number + 1
    temporary = path.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8") as file:
        json.dump(sheet, file, indent=2, ensure_ascii=False)
        file.flush()
        os.fsync(file.fileno())
    temporary.replace(path)
    return path
