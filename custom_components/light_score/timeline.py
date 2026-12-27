"""Work out what each light does and when. Plain Python: do not import Home Assistant."""

from collections.abc import Awaitable, Callable
from typing import Any, NamedTuple


class Step(NamedTuple):
    """One cue on one light. Its time and fade are in seconds of playing time."""

    at: float
    light: str
    cue: dict[str, Any]


class Pass(NamedTuple):
    """One stretch of the sheet, and when it plays. All in beats."""

    begin: float
    end: float
    start: float


def passes(sheet: dict[str, Any]) -> list[Pass]:
    """Return the stretches of the sheet in playing order, following the repeats.

    The editor does the same in notes.js. A test checks that they agree.
    """
    beats, length = sheet.get("beats_per_measure", 4), sheet["length"]
    result: list[Pass] = []
    start = place = 0

    def play(end: float) -> None:
        nonlocal start
        result.append(Pass(place, end, start))
        start += end - place

    for repeat in sorted(sheet.get("repeats", []), key=lambda repeat: repeat["first"]):
        begin = (repeat["first"] - 1) * beats
        if begin > place:
            play(begin)
        place, end = begin, min(repeat["last"] * beats, length)
        for _ in range(repeat["times"]):
            play(end)
        place = end
    if place < length:
        play(length)
    return result


def _beat(sheet: dict[str, Any]) -> float:
    return 60 / sheet.get("tempo", 60)


def duration(sheet: dict[str, Any]) -> float:
    """Return how many seconds the sheet plays for, repeats included."""
    last = passes(sheet)[-1]
    return (last.start + last.end - last.begin) * _beat(sheet)


def steps(sheet: dict[str, Any]) -> list[Step]:
    """Return every cue in playing order, leaving out cues that change nothing."""
    beat, order = _beat(sheet), passes(sheet)
    result = []
    for track in sheet["tracks"]:
        cues = sorted(track["cues"], key=lambda cue: cue["at"])
        previous = None
        for part in order:
            # A jump back sets each light to what the sheet shows there
            held = [cue for cue in cues if cue["at"] <= part.begin][-1:]
            inside = [cue for cue in cues if part.begin < cue["at"] < part.end]
            for cue in held + inside:
                look = {k: v for k, v in cue.items() if k not in ("at", "fade")}
                if look == previous:
                    continue
                previous = look
                place = max(cue["at"], part.begin)
                if cue.get("fade"):
                    left = max(0, cue["at"] + cue["fade"] - place)
                    cue = cue | {"fade": round(left * beat, 3)}
                at = (part.start + place - part.begin) * beat
                result.append(Step(at, track["light"], cue))
    return sorted(result, key=lambda step: step.at)


def split(todo: list[Step], elapsed: float) -> tuple[list[Step], list[Step]]:
    """Return the latest step per light that is due by now, and the steps still ahead."""
    due = {step.light: step for step in todo if step.at <= elapsed}
    return list(due.values()), [step for step in todo if step.at > elapsed]


def _shorten(step: Step, elapsed: float) -> Step:
    """Leave out the part of a fade that should already be over."""
    left = step.at + step.cue.get("fade", 0) - elapsed
    if elapsed - step.at < 0.25 or not step.cue.get("fade"):
        return step
    return step._replace(cue=step.cue | {"fade": round(max(0, left), 3)})


async def run(
    sheet: dict[str, Any],
    send: Callable[[Step], None],
    clock: Callable[[], float],
    sleep: Callable[[float], Awaitable[None]],
    start: float,
) -> None:
    """Send each cue at its time, then wait for the end of the sheet.

    Every wait is worked out from start, so delays never add up. A start in the past
    begins partway through, with each light in the state it should have by then.
    """
    todo = steps(sheet)
    lead = sheet.get("light_lead_ms", 0) / 1000
    while todo:
        due, todo = split(todo, clock() - start + lead)
        for step in due:
            send(_shorten(step, clock() - start + lead))
        if todo:
            await sleep(max(0, start + todo[0].at - lead - clock()))
    await sleep(max(0, start + duration(sheet) - clock()))
