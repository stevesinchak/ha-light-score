"""Tests for the timeline, with a fake clock."""

from custom_components.light_score import timeline


def color(at, red):
    return {"at": at, "state": "color", "rgb": [red, 0, 0], "brightness": 100}


def sheet(length, *tracks, **fields):
    return {
        "length": length,
        "tracks": [{"light": f"light.{i}", "cues": c} for i, c in enumerate(tracks)],
    } | fields


async def play(show, overrun=0.0, stall_at=None):
    """Run a show on a fake clock whose every sleep takes too long."""
    now = start = 1000.0
    sent = []

    async def sleep(seconds):
        nonlocal now
        now += seconds + overrun
        if stall_at is not None and now - start >= stall_at[0]:
            now = max(now, start + stall_at[1])

    await timeline.run(
        show, lambda s: sent.append((now - start, s)), lambda: now, sleep, start
    )
    return sent, now - start


async def test_two_minutes_without_drift():
    cues = [color(i / 4, i % 2) for i in range(480)]
    sent, ended = await play(sheet(120, cues, cues), overrun=0.02)
    assert len(sent) == 960
    assert all(0 <= when - step.at < 0.021 for when, step in sent)
    assert 120 <= ended < 120.021


async def test_falling_behind_skips_to_latest():
    show = sheet(10, [color(i, i) for i in range(10)], [color(0, 1), color(3, 2)])
    sent, _ = await play(show, stall_at=(2, 5.5))
    late = [(step.light, step.at) for when, step in sent if when == 5.5]
    assert late == [("light.0", 5), ("light.1", 3)]
    assert [step.at for when, step in sent if when > 5.5] == [6, 7, 8, 9]


async def test_lead_sends_early_but_ends_on_time():
    sent, ended = await play(sheet(5, [color(2, 1)], light_lead_ms=150))
    assert round(sent[0][0], 6) == 1.85
    assert round(ended, 6) == 5


async def test_starting_partway():
    fade = {"fade": 2}
    show = sheet(
        9, [color(0, 1), color(2, 2) | fade, color(6, 3)], [color(1, 1) | {"fade": 1}]
    )
    now, sent = 3.0, []

    async def sleep(seconds):
        nonlocal now
        now += seconds

    await timeline.run(show, sent.append, lambda: now, sleep, 0)
    # Halfway into one fade, and after the end of the other
    assert [(s.light, s.at, s.cue.get("fade")) for s in sent] == [
        ("light.0", 2, 1),
        ("light.1", 1, 0),
        ("light.0", 6, None),
    ]


def test_unchanged_cues_are_dropped_and_cues_sorted():
    cues = [color(3, 2), color(0, 1), color(1, 1) | {"fade": 1}]
    assert [step.at for step in timeline.steps(sheet(5, cues))] == [0, 3]


def test_state_partway_through():
    todo = timeline.steps(sheet(9, [color(0, 1), color(2, 2), color(4, 3)]))
    due, ahead = timeline.split(todo, 3)
    assert [step.at for step in due] == [2]
    assert [step.at for step in ahead] == [4]


REPEATED = sheet(
    20,
    [color(0, 1), color(6, 2), color(10, 3)],
    tempo=120,
    beats_per_measure=4,
    repeats=[
        {"first": 5, "last": 5, "times": 2},
        {"first": 2, "last": 3, "times": 3},
    ],
)


def test_repeats_play_in_order():
    assert [tuple(part) for part in timeline.passes(REPEATED)] == [
        (0, 4, 0),
        (4, 12, 4),
        (4, 12, 12),
        (4, 12, 20),
        (12, 16, 28),
        (16, 20, 32),
        (16, 20, 36),
    ]
    assert timeline.duration(REPEATED) == 20
    # Every jump back to beat 4 brings back the color from beat 0. The last
    # measure holds one color, so repeating it sends nothing.
    played = [(step.at, step.cue["rgb"][0]) for step in timeline.steps(REPEATED)]
    assert played == [
        *[(0, 1), (3, 2), (5, 3)],
        *[(6, 1), (7, 2), (9, 3)],
        *[(10, 1), (11, 2), (13, 3)],
    ]


def test_jumping_into_a_fade_plays_the_rest_of_it():
    cues = [color(0, 1), color(3, 2) | {"fade": 3}, color(7, 3)]
    repeats = [{"first": 2, "last": 2, "times": 2}]
    steps = timeline.steps(sheet(8, cues, tempo=30, repeats=repeats))
    assert [(s.at, s.cue["rgb"][0], s.cue.get("fade")) for s in steps] == [
        (0, 1, None),
        (6, 2, 6),
        (14, 3, None),
        (16, 2, 4),
        (22, 3, None),
    ]


def test_starting_in_a_later_pass():
    due, ahead = timeline.split(timeline.steps(REPEATED), 8)
    assert [(step.at, step.cue["rgb"][0]) for step in due] == [(7, 2)]
    assert [step.at for step in ahead] == [9, 10, 11, 13]


async def test_uneven_tempo_and_repeats_do_not_drift():
    cues = [color(i / 2, i % 2) for i in range(16)]
    repeats = [{"first": 1, "last": 2, "times": 35}]
    show = sheet(8, cues, tempo=137, repeats=repeats)
    sent, ended = await play(show, overrun=0.02)
    assert [round(step.at * 137 / 60, 6) for _, step in sent] == [
        i / 2 for i in range(560)
    ]
    assert all(-1e-6 < when - step.at < 0.021 for when, step in sent)
    assert 0 <= ended - 280 * 60 / 137 < 0.021
