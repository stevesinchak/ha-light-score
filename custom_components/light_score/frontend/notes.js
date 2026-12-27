// The editor's notes, and how they become the cues in a sheet file.
// No page or Home Assistant access here, so it can be tested alone.
//
// Times are in beats. The player turns them into seconds.
// Editor state: {name, total, tempo, beats: per measure, repeats: [{first, last, times}],
//                lead, end, lights: [entity id], notes: [note],
//                opening: {entity id: length of a fade to dark at the very start}}
// Note: {l: entity id, t: start, d: length, k: 'color' | 'effect', fx: effect name,
//        c: '#rrggbb', w: kelvin for whites, b: brightness, fi: fade in, fo: fade out}

export const SWATCHES = [
  ['Red', '#ff3b30'], ['Orange', '#ff8a1f'], ['Yellow', '#ffd52e'], ['Green', '#35d063'],
  ['Cyan', '#2fd3e6'], ['Blue', '#3f6bff'], ['Violet', '#a14dff'], ['Pink', '#ff5fb0'],
  ['Warm white', '#ffdca8', 2700], ['Cool white', '#eaf2ff', 6000],
];

export const GRID = 0.25; // beats, the same as in sheets.py
const MAX_LENGTH = 4000; // beats, the same as in sheets.py
export const snap = (v) => Math.round(v / GRID) * GRID;
export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const near = (a, b) => Math.abs(a - b) < 0.001;

const toHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const whiteHex = (kelvin) => {
  const [warm, cool] = [toRgb('#ffdca8'), toRgb('#eaf2ff')];
  const p = clamp((kelvin - 2700) / 3300, 0, 1);
  return toHex(warm.map((v, i) => Math.round(v + (cool[i] - v) * p)));
};

// What a light can do, from the attributes Home Assistant reports for it. A light that
// reports nothing, such as one that is missing, is offered everything.
export function abilities({
  supported_color_modes: modes, supported_features: features,
  min_color_temp_kelvin: warm, max_color_temp_kelvin: cool,
} = {}) {
  const has = (...names) => !modes || names.some((name) => modes.includes(name));
  const color = has('hs', 'xy', 'rgb', 'rgbw', 'rgbww');
  const white = color || has('color_temp');
  const dim = white || has('brightness');
  const fade = dim && (features === undefined || (features & 32) !== 0); // 32 is TRANSITION
  return { color, white, dim, fade, warm: warm ?? 2700, cool: cool ?? 6000 };
}

// The color fields of a white note. Also used for lights with no choice of color, because a
// cue always names one. Home Assistant drops what a light cannot do.
export function whiteLook(can, kelvin = 2700) {
  const w = clamp(kelvin, can.warm, can.cool);
  return { c: whiteHex(w), w };
}

const onLight = (st, light) => st.notes.filter((n) => n.l === light).sort((a, b) => a.t - b.t);
export const before = (st, n) => st.notes.find((m) => m.l === n.l && near(m.t + m.d, n.t));
export const after = (st, n) => st.notes.find((m) => m.l === n.l && near(m.t, n.t + n.d));

// A light plays one note at a time. Puts n on the grid and settles any overlap.
export function settle(st, n) {
  n.t = clamp(snap(n.t), 0, Math.floor(st.total / GRID - 1) * GRID);
  n.d = clamp(snap(n.d), GRID, st.total - n.t);
  for (const m of st.notes.filter((m) => m.l === n.l && m !== n)) {
    if (m.t === n.t) st.notes.splice(st.notes.indexOf(m), 1);
    else if (m.t < n.t) m.d = Math.min(m.d, n.t - m.t);
    else n.d = Math.min(n.d, m.t - n.t);
  }
}

// The two fades together cannot be longer than the note. Effects start instantly.
export function fitFades(st) {
  for (const n of st.notes) {
    n.fi = n.k === 'color' ? Math.min(n.fi || 0, n.d) : 0;
    n.fo = Math.min(n.fo || 0, n.d - n.fi);
  }
}

export function setLength(st, total) {
  st.total = total;
  st.notes = st.notes.filter((n) => n.t < total);
  for (const n of st.notes) n.d = Math.min(n.d, total - n.t);
  st.repeats = st.repeats.filter((r) => r.first <= measures(st));
  for (const r of st.repeats) r.last = Math.min(r.last, measures(st));
}

// ---- Measures and repeats ----
export const measures = (st) => Math.ceil(st.total / st.beats);

export function setMeasures(st, count) {
  setLength(st, clamp(Math.round(count), 1, Math.floor(MAX_LENGTH / st.beats)) * st.beats);
}

// Notes stay on their beats. The last measure is filled up.
export function setBeats(st, beats) {
  st.beats = beats;
  setMeasures(st, measures(st));
}

// Changes the first or last measure of a repeat, without reaching into another repeat
export function moveRepeat(st, r, side, measure) {
  const low = Math.max(0, ...st.repeats.filter((o) => o.last < r.first).map((o) => o.last)) + 1;
  const high = Math.min(measures(st) + 1, ...st.repeats.filter((o) => o.first > r.last).map((o) => o.first)) - 1;
  r[side] = clamp(Math.round(measure), low, high);
  if (r.first > r.last) r.first = r.last = r[side];
}

// The stretches of the sheet in playing order, the same as in timeline.py
export function passes(st) {
  const result = [];
  let [start, place] = [0, 0];
  const play = (begin, end, times = 1) => {
    for (let time = 1; time <= times; time++) {
      result.push({ begin, end, start, time, times });
      start += end - begin;
    }
    place = end;
  };
  for (const r of [...st.repeats].sort((a, b) => a.first - b.first)) {
    const begin = (r.first - 1) * st.beats;
    if (begin > place) play(place, begin);
    play(begin, Math.min(r.last * st.beats, st.total), r.times);
  }
  if (place < st.total) play(place, st.total);
  return result;
}

export function duration(st) {
  const last = passes(st).at(-1);
  return last.start + last.end - last.begin;
}

// Where on the sheet the show is after playing for a number of beats, and back again
export function placeOf(st, played) {
  const p = passes(st).findLast((p) => p.start <= played);
  return { t: Math.min(p.end, p.begin + played - p.start), time: p.time, times: p.times };
}
export function playedAt(st, t) {
  const order = passes(st);
  const p = order.find((p) => t < p.end) ?? order.at(-1);
  return p.start + t - p.begin;
}

export function fromSheet(sheet) {
  const notes = [];
  const opening = {};
  for (const { light, cues } of sheet.tracks) {
    const sorted = [...cues].sort((a, b) => a.at - b.at);
    sorted.forEach((cue, i) => {
      if (cue.state === 'off') {
        if (cue.at === 0 && cue.fade) opening[light] = cue.fade;
        return;
      }
      const next = sorted[i + 1];
      const fade = next?.state === 'off' ? next.fade || 0 : 0;
      const end = Math.min(sheet.length, next ? next.at + fade : sheet.length);
      if (end <= cue.at) return;
      notes.push({
        l: light, t: cue.at, d: end - cue.at, k: cue.state, fx: cue.effect,
        c: cue.rgb ? toHex(cue.rgb) : whiteHex(cue.kelvin || 2700), w: cue.kelvin,
        b: cue.brightness, fi: cue.fade || 0, fo: next ? Math.max(0, end - next.at) : 0,
      });
    });
  }
  return {
    name: sheet.name, total: sheet.length, tempo: sheet.tempo ?? 60, beats: sheet.beats_per_measure ?? 4,
    repeats: (sheet.repeats ?? []).map((r) => ({ ...r })),
    lead: sheet.light_lead_ms ?? 0, end: sheet.at_end ?? 'restore',
    lights: sheet.tracks.map((track) => track.light), notes, opening,
  };
}

function toCues(st, light) {
  const notes = onLight(st, light);
  const cues = [];
  // Without a note a light is dark, from the very start of the show
  if (!(notes[0]?.t === 0)) cues.push({ at: 0, state: 'off', fade: Math.min(st.opening?.[light] ?? 0, notes[0]?.t ?? Infinity) });
  for (const n of notes) {
    const look = n.k === 'effect' ? { effect: n.fx } : n.w ? { kelvin: n.w } : { rgb: toRgb(n.c) };
    cues.push({ at: n.t, state: n.k, ...look, brightness: n.b, fade: n.fi || 0 });
    const end = n.t + n.d;
    if (!after(st, n) && (n.fo || end < st.total)) {
      cues.push({ at: snap(end - (n.fo || 0)), state: 'off', fade: n.fo || 0 });
    }
  }
  return cues;
}

export const toSheet = (st) => ({
  format: 1, name: st.name, length: st.total,
  light_lead_ms: st.lead, at_end: st.end,
  tempo: st.tempo, beats_per_measure: st.beats, repeats: st.repeats,
  tracks: st.lights.map((light) => ({ light, cues: toCues(st, light) })),
});

// The moment when the most lights change. A light that is dark at the start does not count.
// shortcut: leaves out lights that also change when a repeat jumps back
export function busiest(st) {
  const counts = new Map();
  for (const { cues } of toSheet(st).tracks) {
    for (const { at, state } of cues) if (at || state !== 'off') counts.set(at, (counts.get(at) ?? 0) + 1);
  }
  return [...counts].reduce((most, [at, count]) => (count > most.count ? { at, count } : most), { at: 0, count: 0 });
}

// Gives a light's place on the sheet, and its notes, to another light
export function swapLight(st, from, to) {
  st.lights = st.lights.map((light) => (light === from ? to : light));
  for (const n of st.notes) if (n.l === from) n.l = to;
  const { [from]: fade, ...others } = st.opening ?? {};
  st.opening = fade ? { ...others, [to]: fade } : others;
}

// A name that is not taken yet
export function unusedName(name, taken) {
  let free = name;
  for (let i = 2; taken.includes(free); i++) free = `${name} ${i}`;
  return free;
}

// The how-to's examples. A JSON string is also a YAML string, whatever the name contains.
export const examples = ({ name, entity }) => ({
  card: `type: tile
entity: ${entity}
tap_action:
  action: toggle`,
  automation: `alias: ${JSON.stringify(`Play ${name} at sunset`)}
triggers:
  - trigger: sun
    event: sunset
actions:
  - action: switch.turn_on
    target:
      entity_id: ${entity}`,
  play: `action: light_score.play
data:
  sheet: ${JSON.stringify(name)}`,
  stop: 'action: light_score.stop',
});

// Effects that stop by themselves, or are really commands, are no use in the test
const pickEffect = (effects) =>
  effects.find((e) => /candle|fire/i.test(e)) || effects.find((e) => /loop/i.test(e) && !/stop/i.test(e)) ||
  effects.find((e) => !/^(off|none|stop|finish|okay|channel|blink|breathe)/i.test(e));

// Notes for checking lights, as the README describes, at a tempo where a beat is a second. lights: [{id, effects, can}]
export function lightTest(name, lights) {
  const notes = [];
  for (const { id, effects, can } of lights) {
    // Three looks that are easy to tell apart. An on/off light only has on, off, on.
    const [one, two, three] = can.color ? [{ c: '#ff0000' }, { c: '#00ff00' }, { c: '#0000ff' }]
      : can.white ? [whiteLook(can, can.warm), whiteLook(can, can.cool), whiteLook(can, can.warm)]
        : [whiteLook(can), can.dim && { ...whiteLook(can), b: 30 }, whiteLook(can)];
    const note = (t, d, look, seconds = 0) => {
      const fade = can.fade ? seconds : 0;
      if (look) notes.push({ l: id, t, d, k: 'color', b: 100, ...look, fi: fade, fo: fade });
    };
    // All together
    note(1, 1, one); note(2, 1, two); note(3, 1, three);
    // Fades
    note(5, 2, one, 0.5); note(8, 3, two, 1); note(12, 5, three, 2);
    const fx = pickEffect(effects);
    if (!fx) continue;
    const effect = (t, d) => notes.push({ l: id, t, d, k: 'effect', fx, ...one, b: 100, fi: 0, fo: 0 });
    // Effect to color, then effect to off
    effect(18, 4); note(22, 2, three); effect(25, 4);
  }
  return { name, total: 32, tempo: 60, beats: 4, repeats: [], lead: 0, end: 'restore', lights: lights.map((l) => l.id), notes };
}
