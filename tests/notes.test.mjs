// Run with: node --test tests/*.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Loaded this way because the shipped .js file has no package.json to mark it as a module
const source = readFileSync(new URL('../custom_components/light_score/frontend/notes.js', import.meta.url), 'utf8');
const { abilities, busiest, duration, fitFades, fromSheet, lightTest, moveRepeat, placeOf, playedAt, setBeats, setLength, setMeasures, settle, swapLight, toSheet, unusedName } =
  await import('data:text/javascript,' + encodeURIComponent(source));

const note = (t, d, more) => ({ l: 'light.a', t, d, k: 'color', c: '#ff0000', b: 100, fi: 0, fo: 0, ...more });
const state = (...notes) => ({ name: 'T', total: 10, tempo: 60, beats: 4, repeats: [], lead: 0, end: 'restore', lights: ['light.a'], notes });
const cues = (st) => toSheet(st).tracks[0].cues.map((c) => [c.at, c.state, c.fade]);

test('a dropped note shortens the earlier one and is cut by the next', () => {
  const [early, late, dropped] = [note(0, 4), note(5, 1), note(3.2, 6)];
  settle(state(early, late, dropped), dropped);
  assert.deepEqual([early.d, dropped.t, dropped.d], [3.25, 3.25, 1.75]);
});

test('a dropped note replaces one with the same start and stays inside the sheet', () => {
  const st = state(note(9.75, 0.25), note(12, 3));
  settle(st, st.notes[1]);
  assert.equal(st.notes.length, 1);
  assert.deepEqual([st.notes[0].t, st.notes[0].d], [9.75, 0.25]);
});

test('fades fit inside the note, and effects start instantly', () => {
  const st = state(note(0, 2, { fi: 1.5, fo: 1.5 }), note(4, 2, { k: 'effect', fx: 'candle', fi: 1, fo: 1 }));
  fitFades(st);
  assert.deepEqual(st.notes.map((n) => [n.fi, n.fo]), [[1.5, 0.5], [0, 1]]);
});

test('notes become cues, with an off cue wherever nothing follows', () => {
  assert.deepEqual(cues(state(note(1, 2, { fo: 1 }), note(4, 2, { fi: 0.5, fo: 1 }), note(6, 4))), [
    [0, 'off', 0], [1, 'color', 0], [2, 'off', 1], [4, 'color', 0.5], [6, 'color', 0],
  ]);
  assert.deepEqual(cues(state()), [[0, 'off', 0]]);
});

test('unusual values in a hand-written sheet are kept', () => {
  const sheet = {
    format: 1, name: 'Hand', length: 12, light_lead_ms: 120, at_end: 'hold',
    tempo: 92.5, beats_per_measure: 3, repeats: [{ first: 2, last: 3, times: 5 }],
    tracks: [{ light: 'light.a', cues: [
      { at: 0, state: 'color', kelvin: 3456, brightness: 33.5, fade: 0.3 },
      { at: 4.5, state: 'off', fade: 0.7 },
      { at: 6, state: 'effect', effect: 'sparkle', brightness: 80, fade: 0 },
    ] }],
  };
  const st = fromSheet({ ...sheet, song: null }); // older sheets have a song line, which is dropped
  fitFades(st);
  const saved = toSheet(st);
  saved.tracks[0].cues[1].fade = +saved.tracks[0].cues[1].fade.toFixed(6);
  assert.deepEqual(saved, sheet);
});

test('shortening a sheet drops and trims notes', () => {
  const st = state(note(1, 5), note(7, 1));
  setLength(st, 4);
  assert.deepEqual(st.notes.map((n) => [n.t, n.d]), [[1, 3]]);
});

test('the light test uses a lasting effect, and none where there is none', () => {
  const st = lightTest('Test', [
    { id: 'light.a', effects: ['blink', 'stop_colorloop', 'colorloop', 'candle'], can: abilities() },
    { id: 'light.b', effects: ['blink', 'stop_effect'], can: abilities() },
  ]);
  const used = (id) => [...new Set(st.notes.filter((n) => n.l === id && n.k === 'effect').map((n) => n.fx))];
  assert.deepEqual([used('light.a'), used('light.b')], [['candle'], []]);
});

const LIGHTS = {
  onoff: { supported_color_modes: ['onoff'], supported_features: 32 },
  dimmable: { supported_color_modes: ['brightness'], supported_features: 32 },
  white: { supported_color_modes: ['color_temp'], supported_features: 32, min_color_temp_kelvin: 2200, max_color_temp_kelvin: 4000 },
  color: { supported_color_modes: ['color_temp', 'xy'], supported_features: 0 },
  missing: undefined,
};

test('a light is offered only what it can do', () => {
  const offered = Object.entries(LIGHTS).map(([name, attributes]) => {
    const can = abilities(attributes);
    return [name, ...['color', 'white', 'dim', 'fade'].filter((what) => can[what])];
  });
  assert.deepEqual(offered, [
    ['onoff'], ['dimmable', 'dim', 'fade'], ['white', 'white', 'dim', 'fade'],
    ['color', 'color', 'white', 'dim'], ['missing', 'color', 'white', 'dim', 'fade'],
  ]);
});

test('the light test asks each light only for what it can do', () => {
  const looks = (name) => lightTest('Test', [{ id: 'light.a', effects: [], can: abilities(LIGHTS[name]) }])
    .notes.map((n) => [n.t, n.w ?? n.c, n.b, n.fi]);
  assert.deepEqual(looks('onoff'), [[1, 2700, 100, 0], [3, 2700, 100, 0], [5, 2700, 100, 0], [12, 2700, 100, 0]]);
  assert.deepEqual(looks('dimmable').slice(0, 4), [[1, 2700, 100, 0], [2, 2700, 30, 0], [3, 2700, 100, 0], [5, 2700, 100, 0.5]]);
  assert.deepEqual(looks('white').slice(0, 3), [[1, 2200, 100, 0], [2, 4000, 100, 0], [3, 2200, 100, 0]]);
  assert.deepEqual(looks('color').slice(3), [[5, '#ff0000', 100, 0], [8, '#00ff00', 100, 0], [12, '#0000ff', 100, 0]]);
});

const repeated = (...repeats) => ({ ...state(), total: 20, repeats });

test('a playing position is found on the sheet, and the other way round', () => {
  const st = repeated({ first: 2, last: 3, times: 3 });
  assert.equal(duration(st), 36);
  assert.deepEqual([0, 4, 11.5, 12, 27, 28, 35].map((played) => placeOf(st, played)), [
    { t: 0, time: 1, times: 1 }, { t: 4, time: 1, times: 3 }, { t: 11.5, time: 1, times: 3 },
    { t: 4, time: 2, times: 3 }, { t: 11, time: 3, times: 3 }, { t: 12, time: 1, times: 1 }, { t: 19, time: 1, times: 1 },
  ]);
  assert.deepEqual([0, 4, 11.5, 12, 20].map((t) => playedAt(st, t)), [0, 4, 11.5, 28, 36]);
});

test('a repeat stays inside the sheet and out of other repeats', () => {
  const st = repeated({ first: 1, last: 1, times: 2 }, { first: 3, last: 3, times: 2 }, { first: 5, last: 5, times: 2 });
  const r = st.repeats[1];
  const move = (side, measure) => { moveRepeat(st, r, side, measure); return [r.first, r.last]; };
  assert.deepEqual([move('last', 9), move('first', 0), move('last', 1), move('first', 4)], [[3, 4], [2, 4], [2, 2], [4, 4]]);
  st.repeats.splice(2);
  assert.deepEqual(move('last', 9), [4, 5]);
});

test('fewer measures trim the repeats, and more beats fill up the last measure', () => {
  const st = repeated({ first: 1, last: 3, times: 2 }, { first: 4, last: 5, times: 2 });
  setLength(st, 8);
  assert.deepEqual(st.repeats, [{ first: 1, last: 2, times: 2 }]);
  setBeats(st, 3);
  assert.deepEqual([st.total, st.repeats[0].last], [9, 2]);
});

test('swapping a light keeps its place and its notes', () => {
  const st = { ...state(note(0, 1), note(2, 1, { l: 'light.b' })), lights: ['light.a', 'light.b'] };
  swapLight(st, 'light.a', 'light.c');
  assert.deepEqual([st.lights, st.notes.map((n) => [n.l, n.t])], [['light.c', 'light.b'], [['light.c', 0], ['light.b', 2]]]);
});

test('a taken name gets the next free number', () => {
  assert.deepEqual([unusedName('A', []), unusedName('A', ['A', 'A 2'])], ['A', 'A 3']);
});

test('an opening fade to dark is kept, follows a swap, and ends where the first note starts', () => {
  const sheet = { format: 1, name: 'T', length: 8, tracks: [{ light: 'light.a', cues: [
    { at: 0, state: 'off', fade: 2 }, { at: 4, state: 'color', rgb: [255, 0, 0], brightness: 100, fade: 0 }] }] };
  const st = fromSheet(sheet);
  swapLight(st, 'light.a', 'light.b');
  assert.deepEqual(toSheet(st).tracks, [{ ...sheet.tracks[0], light: 'light.b' }]);
  st.notes[0].t = 1;
  assert.equal(toSheet(st).tracks[0].cues[0].fade, 1);
});

test('a sheet stops growing at the longest one allowed', () => {
  const st = state();
  setMeasures(st, 50000);
  assert.equal(st.total, 4000);
  setBeats(st, 7);
  assert.equal(st.total, 3997);
  setMeasures(st, 0);
  assert.equal(st.total, 7);
});

test('the moment when the most lights change is found', () => {
  const lights = Array.from({ length: 12 }, (_, i) => `light.l${i}`);
  const st = { ...state(...lights.slice(1).map((l) => note(4, 2, { l }))), lights };
  st.notes.push(note(0, 1, { l: 'light.l0' }));
  assert.deepEqual(busiest(st), { at: 4, count: 11 });
  st.notes = [];
  assert.equal(busiest(st).count, 0); // every light goes dark at the start, which is no sudden change
});
