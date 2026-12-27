// The Light Score page in Home Assistant's sidebar.
import {
  GRID, SWATCHES, abilities, after, before, busiest, clamp, duration, fitFades, fromSheet, lightTest, measures, moveRepeat,
  placeOf, playedAt, setBeats, setMeasures, settle, snap, swapLight, toSheet, whiteLook,
} from './notes.js';
import { LIST_CSS, LIST_HTML, make, mountList } from './list.js';

const PAGE = '/light-score';
const LABEL = 152;
const MANY = 10; // lights that change together without a visible ripple
const FADES = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8]; // beats

// Home Assistant's own theme variables, so the page follows its light, dark and custom themes.
const CSS = `
:host{display:block;min-height:100vh;--card:var(--ha-card-background,var(--card-background-color,#fff));--solid:var(--card-background-color,#fff);--ink:var(--primary-text-color,#141414);--soft:var(--secondary-text-color,#5e5e5e);--line:var(--divider-color,#0000001f);--main:var(--primary-color,#009ac7);--field:var(--ha-color-form-background,var(--input-fill-color,#f5f5f5));--tint:var(--ha-color-fill-primary-normal-resting,color-mix(in srgb,var(--main) 15%,transparent));--tint2:var(--ha-color-fill-primary-normal-hover,color-mix(in srgb,var(--main) 25%,transparent));--on-tint:var(--ha-color-on-primary-normal,var(--main));--off:var(--disabled-text-color,#bdbdbd);background:var(--primary-background-color,#fafafa);color:var(--ink);font:14px/1.6 var(--ha-font-family-body,Roboto,Noto,sans-serif);-webkit-font-smoothing:antialiased;overflow-x:clip}
*{box-sizing:border-box;min-width:0}
[hidden]{display:none!important}
h1,h2,p{margin:0}
h1{font-size:20px;font-weight:400;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
h2{font-size:24px;font-weight:400;line-height:1.2;padding:20px 16px 12px}
button,select,input{font:inherit;color:inherit}
button{min-height:40px;border:0;border-radius:var(--ha-border-radius-pill,9999px);padding:0 16px;background:var(--tint);color:var(--on-tint);font-weight:500;line-height:1.2;cursor:pointer}
button:hover{--tint:var(--tint2)}
button:disabled{--tint:var(--ha-color-fill-disabled-normal-resting,#8881);color:var(--off);cursor:default}
.plain{background:none}.plain:hover:enabled{background:var(--tint)}
.danger{background:none;color:var(--ha-color-on-danger-normal,var(--error-color,#db4437))}
.danger:hover{background:color-mix(in srgb,var(--error-color,#db4437) 15%,transparent)}
:focus-visible{outline:2px solid var(--main);outline-offset:2px}
header{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:8px;height:calc(var(--header-height,56px) + var(--safe-area-inset-top,0px));padding:var(--safe-area-inset-top,0px) 16px 0 24px;background:var(--app-header-background-color,var(--main));color:var(--app-header-text-color,#fff);border-bottom:var(--app-header-border-bottom,none)}
header button{width:48px;height:48px;padding:12px;margin-left:-20px;background:none;color:var(--sidebar-icon-color,inherit)}
header svg{display:block;fill:currentColor}
#saved{margin-left:auto;opacity:.75}
@media (max-width:1240px){#msg{margin-inline:16px}}
main{max-width:1240px;margin:auto;padding:16px;display:grid;gap:16px}
.card{background:var(--card);border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--line));border-radius:var(--ha-card-border-radius,12px);box-shadow:var(--ha-card-box-shadow,none);overflow:hidden}
.bar,.pair{display:flex;flex-wrap:wrap;gap:16px;align-items:center;padding:0 16px 16px}
.card>.bar:first-child{padding-top:16px}
.play{gap:8px}
.actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:8px;border-top:1px solid var(--line)}
.field{display:grid;align-content:start;height:56px;padding:8px 16px 0;border-radius:4px 4px 0 0;background:var(--field);border-bottom:1px solid var(--ha-color-border-neutral-loud,var(--soft));font-size:12px;line-height:16px;color:var(--soft)}
.field:focus-within{border-bottom:2px solid var(--main);color:var(--main)}
.field>*{width:100%;height:28px;border:0;padding:0;margin:0;background:none;color:var(--ink);font-size:16px;outline:0}
.field select{margin-left:-4px;width:calc(100% + 8px);cursor:pointer}
.field select option{background:var(--solid);color:var(--ink)}
.field input[type=number]{width:96px}
.bare{display:grid;height:56px;font-size:12px;line-height:16px;color:var(--soft)}
.bare input{height:36px;margin:0;cursor:pointer}
.bare input[type=range]{appearance:none;width:180px;background:linear-gradient(var(--off),var(--off)) 0 50%/100% 4px no-repeat}
.bare input::-webkit-slider-thumb{appearance:none;width:20px;height:20px;border-radius:50%;background:var(--main)}
.bare input::-moz-range-thumb{width:20px;height:20px;border:0;border-radius:50%;background:var(--main)}
.bare input[type=color]{width:56px;padding:0;border:0;background:none}
#zoom{width:120px}
.play .bare{margin-left:auto}
#play{min-width:88px;background:var(--ha-color-fill-primary-loud-resting,var(--main));color:var(--ha-color-on-primary-loud,var(--text-primary-color,#fff))}
#play:hover{filter:brightness(1.1)}
#clock{font-variant-numeric:tabular-nums;font-weight:500}
.check{display:flex;gap:12px;align-items:center;min-height:40px;padding-inline:8px;cursor:pointer}
.check input{appearance:none;flex:none;position:relative;width:48px;height:24px;margin:0;border-radius:12px;background:var(--off);cursor:pointer;transition:background .15s}
.check input::before{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s}
.check input:checked{background:var(--main)}.check input:checked::before{transform:translateX(24px)}
.check input:disabled{opacity:.5;cursor:default}
.hint{color:var(--soft);padding:0 16px}
#msg{max-width:1208px;margin:16px auto 0;background:color-mix(in srgb,var(--error-color,#db4437) 14%,var(--solid));border-radius:4px;padding:10px 16px}
#lamps{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:4px;padding:8px 16px}
.lamp{display:grid;justify-items:center;align-content:start;gap:6px;padding:8px 2px;border-radius:8px;background:none;color:var(--ink);touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;--c:#fff;--l:0}
.lamp svg{width:56px;height:56px;padding:12px;border-radius:50%;background:color-mix(in srgb,var(--c) calc(var(--l)*35%),color-mix(in srgb,var(--off) 20%,transparent));fill:var(--off);pointer-events:none}
.lamp span{overflow-wrap:anywhere}
.lamp .on{fill:var(--c);stroke:var(--soft);stroke-width:.75;opacity:var(--l)}
#scroll{overflow-x:auto;position:relative;border-top:1px solid var(--line)}
#sheet{position:relative;--lab:${LABEL}px}
#ruler{height:32px;margin-left:var(--lab);position:relative;cursor:pointer}
#ruler:focus-visible{outline-offset:-3px}
#ruler span{position:absolute;bottom:4px;transform:translateX(-50%);font-size:12px;line-height:16px;color:var(--soft);font-variant-numeric:tabular-nums}
#ruler .first{color:var(--ink);font-size:14px;font-weight:500;transform:none;padding-left:4px}
#signs{height:28px}
.repeat{position:absolute;top:32px;bottom:0;z-index:2;border:solid var(--ink);border-width:0 3px;pointer-events:none}
.repeat::before,.repeat::after{content:":";position:absolute;top:0;font-weight:700;line-height:24px}
.repeat::before{left:4px}.repeat::after{right:4px}
.repeat button{pointer-events:auto;display:block;width:100%;height:24px;min-height:0;padding:0 14px;text-align:left;border-radius:0;overflow:hidden;white-space:nowrap}
.row{display:flex;height:48px}
.row b{position:sticky;left:0;z-index:5;width:var(--lab);flex:none;background:var(--solid);display:flex;align-items:center;font-weight:500;line-height:1.2;padding-inline:4px 8px;border-top:1px solid var(--line);border-right:1px solid var(--line);overflow:hidden;overflow-wrap:anywhere}
.row label{flex:none;display:grid;place-items:center;width:36px;height:100%;cursor:pointer}
.row input{width:18px;height:18px;margin:0;accent-color:var(--main);cursor:pointer}
.row b div{display:flex;flex-direction:column}
.row b span{max-height:2.4em;overflow:hidden}
.row.muted b span{color:var(--soft)}.row.muted .note{opacity:.35}
.row small{color:var(--error-color,#db4437);font-weight:400}
.line{position:relative;flex:none;border-top:1px solid var(--line);background:repeating-linear-gradient(90deg,var(--soft) 0 1px,transparent 1px var(--m)),repeating-linear-gradient(90deg,var(--line) 0 1px,transparent 1px var(--s)),repeating-linear-gradient(90deg,color-mix(in srgb,var(--line) 60%,transparent) 0 1px,transparent 1px var(--q))}
.line.hot{background-color:var(--tint)}
.note{position:absolute;top:6px;height:34px;min-height:0;padding:0;border:1px solid color-mix(in srgb,var(--ink) 45%,transparent);border-radius:6px;background:var(--c);touch-action:none;cursor:grab;overflow:hidden;user-select:none;-webkit-user-select:none}
.note::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,var(--solid),transparent) 0 0/var(--fi,0px) 100% no-repeat,linear-gradient(270deg,var(--solid),transparent) 100% 0/var(--fo,0px) 100% no-repeat}
.note.fx{background:repeating-linear-gradient(115deg,var(--c) 0 9px,var(--d) 9px 18px)}
.note.sel{outline:2px solid var(--main);outline-offset:1px;z-index:3}
.note.ghost{opacity:.65;pointer-events:none;z-index:4}
.note i{position:absolute;z-index:1;right:0;top:0;bottom:0;width:min(14px,40%);cursor:ew-resize;border-left:1px solid #0005}
#head{position:absolute;top:20px;bottom:0;left:var(--lab);width:2px;background:var(--main);z-index:4;pointer-events:none}
#head::before{content:"";position:absolute;left:-5px;top:0;border:6px solid transparent;border-top-color:var(--main)}
#drag{position:fixed;z-index:20;width:36px;height:36px;border-radius:50%;border:2px solid var(--solid);box-shadow:0 2px 6px #0006;pointer-events:none;transform:translate(-50%,-50%)}
#sw{display:flex;flex-wrap:wrap;gap:8px}
#sw button{width:40px;padding:0;border:1px solid var(--line);background:var(--c)}
#sw button[aria-pressed=true]{outline:2px solid var(--main);outline-offset:2px}
table{border-collapse:collapse;text-align:left;margin:8px 16px 16px}
th,td{padding:8px 24px 8px 0;border-bottom:1px solid var(--line);vertical-align:top}
th{font-weight:500;color:var(--soft)}
.scroll{overflow-x:auto}
@media (max-width:600px){main{padding:8px;gap:8px}.play .bare{margin-left:0}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

const HTML = `
<header><button id="menu" aria-label="Open the Home Assistant menu" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z"/></svg></button><button id="back" aria-label="All sheets" title="All sheets" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20,11V13H8L13.5,18.5L12.08,19.92L4.16,12L12.08,4.08L13.5,5.5L8,11H20Z"/></svg></button><h1></h1><span id="saved" role="status"></span></header>
<p id="msg" role="alert" hidden></p>
${LIST_HTML}
<main id="editor" hidden><section class="card" aria-label="Show">
  <div class="bar play"><button id="play">Play</button><button id="rewind">Back to start</button><button id="undo">Undo</button><button id="redo">Redo</button><span id="clock"></span>
  <label class="check"><input type="checkbox" id="live">Play on real lights</label>
  <label class="bare">Zoom<input type="range" id="zoom" min="16" max="240" step="4"></label></div>
  <div class="bar"><label class="field">Tempo (BPM)<input type="number" id="tempo" min="20" max="300"></label>
  <label class="field">Beats per measure<input type="number" id="beats" min="1" max="12"></label>
  <label class="field">Measures<input type="number" id="total" min="1"></label>
  <button id="more">Add measure</button><button id="again">Add repeat</button></div>
  <div id="repeats"></div>
  <p class="hint" id="long"></p><p class="hint" id="help"></p><div id="lamps"></div>
  <div id="scroll" role="group" aria-label="Timeline"><div id="sheet"><div id="ruler" role="slider" tabindex="0" aria-label="Playhead" aria-valuemin="0"></div><div id="signs"></div><div id="rows"></div><div id="head"></div></div></div></section>
<section class="card" aria-labelledby="what"><h2 id="what"></h2>
  <div id="edit"><div class="bar"><label class="field">Light does<select id="kind"></select></label>
  <div id="sw" role="group" aria-label="Color"></div>
  <label class="bare">Any color<input type="color" id="pick"></label>
  <label class="bare">Warm to cool<input type="range" id="temp" step="50"></label>
  <label class="bare">Brightness<input type="range" id="bri" min="1" max="100"></label>
  <label class="field">Measure<input type="number" id="bar" min="1"></label>
  <label class="field">Beat<input type="number" id="at" min="1" step="${GRID}"></label>
  <label class="field">Lasts (beats)<input type="number" id="len" min="${GRID}" step="${GRID}"></label>
  <label class="field">Comes on<select id="fi"></select></label>
  <label class="field">Goes off<select id="fo"></select></label></div>
  <div class="actions"><button id="dup" class="plain">Duplicate</button><button id="del" class="danger">Delete note</button></div></div></section>
<section class="card" id="run" aria-labelledby="run-h" hidden><h2 id="run-h">Last run on real lights</h2>
  <p class="hint">How long each light took to report back to Home Assistant. A light can change before or after it reports, so film the lights to measure the real delay.</p>
  <div class="scroll"><table><thead><tr><th>Light<th>Cues sent<th>Typical<th>Slowest<th>Skipped</tr></thead><tbody id="log"></tbody></table></div></section>
<section class="card" aria-labelledby="lights-h"><h2 id="lights-h">Lights in this sheet</h2>
  <div class="bar"><label class="field">Add a light<select id="add"></select></label></div><div id="used"></div>
  <div class="actions"><button id="test" class="plain">New light test</button></div></section>
<section class="card" aria-labelledby="set-h"><h2 id="set-h">Sheet settings</h2>
  <div class="bar"><label class="field">Name<input type="text" id="name" maxlength="100"></label>
  <label class="field">When the show ends<select id="end"><option value="restore">Put the lights back</option><option value="hold">Keep the last state</option><option value="off">Turn the lights off</option></select></label>
  <label class="field">Send cues early (ms)<input type="number" id="lead" min="0" step="10"></label></div>
  <div class="actions"><button id="clear" class="plain">Remove all notes</button><button id="delete" class="danger">Delete sheet</button></div></section></main>`;

const BULB = 'M12,2A7,7 0 0,0 5,9C5,11.38 6.19,13.47 8,14.74V17A1,1 0 0,0 9,18H15A1,1 0 0,0 16,17V14.74C17.81,13.47 19,11.38 19,9A7,7 0 0,0 12,2M9,21A1,1 0 0,0 10,22H14A1,1 0 0,0 15,21V20H9V21Z';
const LAMP = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${BULB}"/><path class="on" d="${BULB}"/></svg>`;

const count = (v, what) => `${+v.toFixed(2)} ${what}${v === 1 ? '' : 's'}`;

function mount(host, root) {
  root.innerHTML = `<style>${CSS}${LIST_CSS}</style>${HTML}`;
  const $ = (id) => root.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;

  let hass = null;
  let st = null; // the open sheet, see notes.js
  let stored = null; // its name on disk
  let sel = null;
  let now = 0; // beats played so far, repeats included. placeOf gives the spot on the sheet
  let scale = 80;
  let past = [];
  let future = [];
  let last = '';
  let dragging = false;
  let narrow = false;
  const muted = new Set(); // lights left out of playback, until the page is reloaded
  let shown = ''; // what the light names on the page were drawn from

  const ask = (type, more) => hass.connection.sendMessagePromise({ type: `light_score/${type}`, ...more });
  const say = (text) => { $('msg').textContent = text || ''; $('msg').hidden = !text; };
  const why = (err) => err?.message || 'Home Assistant did not answer';
  const list = mountList({ $, ask, say, why, hass: () => hass, edit: (id) => go(id) });

  const beat = () => 60 / st.tempo; // seconds
  const inSeconds = (beats) => `${(beats * beat()).toFixed(2)} s`;
  const measureOf = (t) => Math.floor(t / st.beats) + 1;
  const beatOf = (t) => t % st.beats + 1;

  // ---- Lights ----
  const nameOf = (id) => hass.states[id]?.attributes.friendly_name || id;
  const effectsOf = (id) => hass.states[id]?.attributes.effect_list || [];
  const canDo = (id) => abilities(hass.states[id]?.attributes);
  const trouble = (id) => (!hass.states[id] ? 'not found' : hass.states[id].state === 'unavailable' ? 'unreachable' : '');
  const allLights = () => Object.keys(hass.states)
    .filter((id) => id.startsWith('light.'))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const lineOf = (id) => [...$('rows').querySelectorAll('.line')].find((e) => e.light === id);

  function drawLights() {
    const free = allLights().filter((id) => !st.lights.includes(id));
    const key = JSON.stringify([st.lights.map((id) => [id, nameOf(id), trouble(id), effectsOf(id), canDo(id)]), free.map((id) => [id, nameOf(id)])]);
    if (key === shown) return;
    shown = key;
    $('lamps').replaceChildren(...st.lights.map((id) => {
      const lamp = make('button', { className: 'lamp', innerHTML: LAMP, light: id });
      lamp.setAttribute('aria-label', `${nameOf(id)}: drag to the sheet, or press to add a note at the playhead`);
      lamp.append(make('span', { textContent: nameOf(id) }));
      return lamp;
    }));
    $('rows').replaceChildren(...st.lights.map((id) => {
      const box = make('input', { type: 'checkbox', checked: !muted.has(id) });
      box.setAttribute('aria-label', `Play ${nameOf(id)}`);
      const row = make('div', { className: `row${muted.has(id) ? ' muted' : ''}` },
        make('b', { title: id }, make('label', { title: 'Untick to leave this light out of playback' }, box),
          make('div', {}, make('span', { textContent: nameOf(id) }), ...(trouble(id) ? [make('small', { textContent: trouble(id) })] : []))),
        make('div', { className: 'line', light: id }));
      box.onchange = () => {
        if (box.checked) muted.delete(id); else muted.add(id);
        row.classList.toggle('muted', !box.checked);
        unchanged();
        tick();
      };
      return row;
    }));
    $('add').replaceChildren(
      make('option', { value: '', textContent: free.length ? 'Choose a light' : 'No more lights' }),
      ...free.map((id) => make('option', { value: id, textContent: `${nameOf(id)} (${id})` })));
    $('used').replaceChildren(...st.lights.map((id) => {
      const swap = make('select', {}, make('option', { value: id, textContent: `${nameOf(id)}${trouble(id) ? ` (${trouble(id)})` : ''}` }),
        ...free.map((other) => make('option', { value: other, textContent: `${nameOf(other)} (${other})` })));
      swap.onchange = () => {
        if (muted.delete(id)) muted.add(swap.value);
        swapLight(st, id, swap.value);
        commit();
      };
      const remove = make('button', { className: 'plain', textContent: 'Remove', onclick: () => {
        st.lights = st.lights.filter((l) => l !== id);
        st.notes = st.notes.filter((n) => n.l !== id);
        delete st.opening[id];
        if (!st.notes.includes(sel)) sel = null;
        commit();
      } });
      remove.setAttribute('aria-label', `Remove ${nameOf(id)}`);
      return make('div', { className: 'pair' }, make('label', { className: 'field', textContent: 'Light' }, swap), remove);
    }));
  }

  // ---- Saving ----
  let dirty = false;
  let timer;
  let queue = Promise.resolve();

  function flush() {
    clearTimeout(timer);
    // One save at a time, because each one needs to know the name of the file it replaces
    queue = queue.then(async () => {
      if (!dirty) return;
      dirty = false;
      const sheet = toSheet(st);
      try {
        await ask('sheets/save', { sheet, replaces: stored });
        stored = sheet.name;
        if (!dirty) $('saved').textContent = 'Saved';
        if ($('msg').textContent.startsWith('Not saved')) say('');
      } catch (err) {
        dirty = true;
        $('saved').textContent = 'Not saved';
        say(`Not saved: ${why(err)}`);
      }
    });
    return queue;
  }

  function commit() {
    fitFades(st);
    const json = JSON.stringify(st);
    if (json !== last) {
      past.push(last);
      if (past.length > 100) past.shift();
      future = [];
      retime(JSON.parse(last));
      remember(json);
    }
    draw();
  }

  // After a change to the tempo, measures or repeats, keeps the playhead on the same spot of the sheet
  function retime(was) {
    const timing = (s) => JSON.stringify([s.total, s.tempo, s.beats, s.repeats]);
    if (timing(was) === timing(st)) return;
    now = playedAt(st, Math.min(placeOf(was, now).t, st.total - 0.1));
    if (playing) stop();
  }

  function remember(json) {
    last = json;
    dirty = true;
    $('saved').textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
    unchanged();
  }
  const unchanged = () => { if (playing && live) say('The lights keep playing the version from when you pressed Play.'); };

  function step(from, to) {
    if (!from.length) return;
    to.push(last);
    st = JSON.parse(from.at(-1));
    sel = null;
    retime(JSON.parse(last));
    remember(from.pop());
    draw();
  }
  const undo = () => step(past, future);
  const redo = () => step(future, past);

  // ---- Moving between the list and the editor ----
  // The list is at /light-score and a sheet at /light-score/<file>, so reload and the back button work
  let here = null; // the id of the open sheet, '' on the list
  let trip = Promise.resolve();

  function go(id, replace) {
    const url = id ? `${PAGE}/${encodeURIComponent(id)}` : PAGE;
    if (replace) history.replaceState(history.state, '', url);
    else history.pushState({ fromList: here === '' }, '', url);
    dispatchEvent(new CustomEvent('location-changed', { detail: { replace: !!replace } }));
    follow();
  }
  const back = () => (history.state?.fromList ? history.back() : go('', true));

  // Shows what the address asks for. One step at a time, because leaving a sheet saves it first.
  function follow() {
    if (!hass) return;
    trip = trip.then(async () => {
      if (location.pathname !== PAGE && !location.pathname.startsWith(`${PAGE}/`)) return; // another page
      const id = decodeURIComponent(location.pathname.slice(PAGE.length + 1));
      if (id === here) return;
      if (here && !(await leave())) {
        go(here); // it could not be saved, so it stays open
        return;
      }
      list.clear();
      say('');
      let problem = '';
      await list.refresh();
      if (id) {
        const sheet = list.find(id);
        try {
          if (!sheet) throw new Error('That sheet no longer exists.');
          open(fromSheet(await ask('sheets/load', { name: sheet.name })), sheet.name);
          here = id;
        } catch (err) {
          problem = why(err);
        }
      }
      if (!id || problem) {
        here = '';
        st = null;
        if (id) go('', true);
        say(problem);
      }
      $('home').hidden = !!here;
      $('editor').hidden = !here;
      $('saved').hidden = !here;
      root.querySelector('h1').textContent = here ? st.name : 'Light Score';
      showMenu();
      if (here) draw(); // sizes are only known once it is on screen
      scrollTo(0, 0);
    }).catch((err) => say(why(err)));
  }

  // Finish with the open sheet. False means it could not be saved, so it must stay open.
  async function leave() {
    if (playing) await stop();
    await flush();
    return !dirty;
  }

  function open(state, name) {
    st = state;
    stored = name;
    fitFades(st);
    last = JSON.stringify(st);
    [past, future, sel, now] = [[], [], null, 0];
    dirty = false;
    shown = '';
    $('saved').textContent = '';
    $('run').hidden = true;
    $('scroll').scrollLeft = 0;
  }

  // ---- Drawing ----
  const isLoop = (n) => n.k === 'effect' && /loop|rainbow|prism/i.test(n.fx) && canDo(n.l).color;
  const isFire = (n) => n.k === 'effect' && /candle|fire/i.test(n.fx);
  // Shown as the light will show it, even if the note asks for more than the light can do
  const paint = (n) => {
    const can = canDo(n.l);
    return isFire(n) ? '#ff9a3d' : can.color || (can.white && n.w) ? n.c : whiteLook(can).c;
  };
  const glow = (n) => (canDo(n.l).dim ? 0.25 + 0.75 * n.b / 100 : 1);
  const steady = (can) => (can.color ? 'Solid color' : can.white ? 'White' : 'On');

  function style(node, n) {
    node.style.left = `${n.t * scale}px`;
    node.style.width = `${Math.max(n.d * scale, 6)}px`;
    node.style.setProperty('--c', paint(n));
    node.style.setProperty('--d', isLoop(n) ? '#ff5fb0' : '#7d2b12');
    node.style.setProperty('--fi', `${(n.fi || 0) * scale}px`);
    node.style.setProperty('--fo', `${(after(st, n) ? 0 : n.fo || 0) * scale}px`);
    node.classList.toggle('fx', n.k === 'effect');
  }

  function noteNode(n, ghost) {
    const node = make('button', { className: `note${ghost ? ' ghost' : ''}${n === sel ? ' sel' : ''}`, note: n }, make('i'));
    node.setAttribute('aria-label', `${nameOf(n.l)}, ${n.k === 'effect' ? n.fx : steady(canDo(n.l)).toLowerCase()}, measure ${measureOf(n.t)}, beat ${beatOf(n.t)}, lasts ${count(n.d, 'beat')}`);
    style(node, n);
    return node;
  }

  function draw() {
    drawLights();
    const width = st.total * scale;
    $('sheet').style.width = `${width + LABEL + 24}px`;
    $('sheet').style.setProperty('--m', `${scale * st.beats}px`);
    $('sheet').style.setProperty('--s', `${scale}px`);
    $('sheet').style.setProperty('--q', `${scale * (scale < 60 ? 0.5 : GRID)}px`);
    $('ruler').style.width = `${width}px`;
    $('ruler').setAttribute('aria-valuemax', st.total);
    // Every measure has its number, and every beat too where there is room
    const every = scale < 40 ? st.beats * Math.ceil(32 / (scale * st.beats)) : 1;
    const marks = [];
    for (let i = 0; i < st.total; i += every) {
      const first = i % st.beats === 0;
      const mark = make('span', { textContent: first ? measureOf(i) : beatOf(i), className: first ? 'first' : '' });
      mark.style.left = `${i * scale}px`;
      marks.push(mark);
    }
    $('ruler').replaceChildren(...marks);
    drawRepeats();
    for (const line of $('rows').querySelectorAll('.line')) {
      line.style.width = `${width}px`;
      line.replaceChildren(...st.notes.filter((n) => n.l === line.light).map((n) => noteNode(n)));
    }
    $('help').textContent = st.lights.length
      ? 'Drag a light down onto the sheet. It lands on its own line, at the quarter beat where you let go.'
      : 'Start by adding your lights below.';
    $('undo').disabled = !past.length;
    $('redo').disabled = !future.length;
    $('test').disabled = !st.lights.length;
    $('test').title = 'Makes a new sheet that tests the lights in this one';
    $('zoom').value = scale;
    $('name').value = st.name;
    root.querySelector('h1').textContent = st.name;
    $('tempo').value = st.tempo;
    $('beats').value = st.beats;
    $('total').value = measures(st);
    const many = busiest(st);
    $('long').textContent = `The show plays for ${inSeconds(duration(st))}.${beat() * GRID < 0.25
      ? ` A quarter beat lasts ${inSeconds(GRID)}, which may be too fast for some lights.` : ''}${many.count > MANY
      ? ` At measure ${measureOf(many.at)}, beat ${beatOf(many.at)}, ${many.count} lights change at once, so some may lag. A Zigbee group counts as one light.` : ''}`;
    $('end').value = st.end;
    $('lead').value = st.lead;
    disarm();
    inspect();
    tick();
  }

  function drawRepeats() {
    $('signs').hidden = !st.repeats.length;
    $('signs').replaceChildren(...st.repeats.map((r, i) => {
      const button = make('button', { textContent: `×${r.times}`, onclick: () => $('repeats').children[i].querySelector('.times').focus() });
      button.setAttribute('aria-label', `Measures ${r.first} to ${r.last} play ${r.times} times. Press to change`);
      const sign = make('div', { className: 'repeat' }, button);
      const begin = (r.first - 1) * st.beats;
      sign.style.left = `${LABEL + begin * scale}px`;
      sign.style.width = `${(Math.min(r.last * st.beats, st.total) - begin) * scale}px`;
      return sign;
    }));
    // Lines already there are kept, so moving between their fields does not lose the focus
    const lines = $('repeats');
    while (lines.children.length > st.repeats.length) lines.lastChild.remove();
    while (lines.children.length < st.repeats.length) lines.append(repeatLine(lines.children.length));
    st.repeats.forEach((r, i) => {
      for (const field of lines.children[i].querySelectorAll('input')) field.value = r[field.className];
    });
  }

  function repeatLine(i) {
    const field = (label, name, min, change) => make('label', { className: 'field', textContent: label },
      make('input', { type: 'number', className: name, min, onchange: (e) => {
        if (+e.target.value) change(st.repeats[i], +e.target.value);
        commit();
      } }));
    const line = make('div', { className: 'bar' },
      field('Repeat from measure', 'first', 1, (r, v) => moveRepeat(st, r, 'first', v)),
      field('To measure', 'last', 1, (r, v) => moveRepeat(st, r, 'last', v)),
      field('Times to play', 'times', 2, (r, v) => { r.times = clamp(Math.round(v), 2, 99); }),
      make('button', { className: 'plain', textContent: 'Remove repeat', onclick: () => { st.repeats.splice(i, 1); commit(); $('again').focus(); } }));
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', `Repeat ${i + 1}`);
    return line;
  }

  function fadeOptions(select, value) {
    const values = FADES.includes(value) ? FADES : [...FADES, value].sort((a, b) => a - b);
    select.replaceChildren(...values.map((v) => make('option', { value: v, textContent: v ? `Fade over ${count(v, 'beat')} (${inSeconds(v)})` : 'Instantly' })));
    select.value = value;
  }

  function inspect() {
    $('edit').hidden = !sel;
    $('what').textContent = sel
      ? `${nameOf(sel.l)}, measure ${measureOf(sel.t)}, beat ${beatOf(sel.t)}, for ${count(sel.d, 'beat')} (${inSeconds(sel.d)})` : 'Select a note to change it';
    if (!sel) return;
    const can = canDo(sel.l);
    const offered = effectsOf(sel.l);
    const missing = sel.k === 'effect' && !offered.includes(sel.fx) ? [sel.fx] : [];
    $('kind').replaceChildren(make('option', { value: '', textContent: steady(can) }),
      ...offered.map((fx) => make('option', { value: fx, textContent: `Effect: ${fx}` })),
      ...missing.map((fx) => make('option', { value: fx, textContent: `Effect: ${fx} (this light does not offer it)` })));
    $('kind').value = sel.k === 'effect' ? sel.fx : '';
    $('pick').value = sel.c;
    Object.assign($('temp'), { min: can.warm, max: can.cool, value: sel.w ?? can.warm });
    $('bri').value = sel.b;
    $('bar').value = measureOf(sel.t);
    $('at').value = beatOf(sel.t);
    $('len').value = sel.d;
    fadeOptions($('fi'), sel.fi || 0);
    fadeOptions($('fo'), sel.fo || 0);
    const color = sel.k === 'color';
    $('sw').hidden = $('pick').parentNode.hidden = !color || !can.color;
    $('temp').parentNode.hidden = !color || can.color || !can.white;
    $('bri').parentNode.hidden = !can.dim;
    // A fade the light cannot do still shows if the sheet has one, so it can be taken out
    $('fi').parentNode.hidden = !color || !(can.fade || sel.fi);
    $('fo').parentNode.hidden = !!after(st, sel) || !(can.fade || sel.fo);
    for (const b of $('sw').children) b.setAttribute('aria-pressed', b.swatch[1] === sel.c && b.swatch[2] === sel.w);
  }

  function tick() {
    const { t, time, times } = placeOf(st, now);
    const clock = now * beat();
    const where = `Measure ${measureOf(t)}, beat ${Math.floor(beatOf(t))}${times > 1 ? `, time ${time} of ${times}` : ''}`;
    $('clock').textContent = `${where} · ${clock.toFixed(2)} s`;
    $('head').style.transform = `translateX(${t * scale}px)`;
    $('ruler').setAttribute('aria-valuenow', t.toFixed(2));
    $('ruler').setAttribute('aria-valuetext', where);
    for (const lamp of $('lamps').children) {
      const n = !muted.has(lamp.light) && st.notes.find((m) => m.l === lamp.light && m.t <= t && t < m.t + m.d);
      const { fade } = canDo(lamp.light);
      let level = n ? glow(n) : 0;
      let color = n ? paint(n) : '#fff';
      if (n && isFire(n)) { if (!still) level *= 0.78 + 0.22 * Math.sin(clock * 17 + Math.sin(clock * 7) * 3); }
      else if (n && isLoop(n)) color = `hsl(${still ? 300 : clock * 120 % 360} 95% 60%)`;
      else if (n?.k === 'effect' && !still) level *= 0.8 + 0.2 * Math.sin(clock * 5);
      if (fade && n?.fi && t < n.t + n.fi) {
        const p = before(st, n);
        const done = (t - n.t) / n.fi;
        if (p) {
          color = `color-mix(in srgb,${color} ${done * 100}%,${paint(p)})`;
          const from = glow(p);
          level = from + (level - from) * done;
        } else level *= done;
      } else if (n?.fo && !after(st, n) && t > n.t + n.d - n.fo) level *= fade ? (n.t + n.d - t) / n.fo : 0;
      lamp.style.setProperty('--c', color);
      lamp.style.setProperty('--l', level);
    }
  }

  // ---- Playing ----
  let playing = false;
  let live = false; // this show also drives the real lights
  let startedAt = 0;

  function frame() {
    if (!playing) return;
    now = Math.max(0, (performance.now() - startedAt) / 1000 / beat());
    if (now >= duration(st)) {
      now = 0;
      $('scroll').scrollLeft = 0;
      showStopped();
      if (live) showRun(); // the player ends the show itself, as the sheet says
      return;
    }
    tick();
    const s = $('scroll');
    const x = placeOf(st, now).t * scale + LABEL;
    if (x > s.scrollLeft + s.clientWidth * 0.8 || x < s.scrollLeft + LABEL) s.scrollLeft = x - LABEL - 40;
    requestAnimationFrame(frame);
  }

  function showStopped() {
    playing = false;
    $('play').textContent = 'Play';
    $('live').disabled = false;
    tick();
  }

  async function play() {
    live = $('live').checked;
    let delay = 0;
    if (live) {
      $('play').disabled = true;
      try {
        await queue; // a save on its way may change the name
        const sheet = { ...toSheet(st), name: stored }; // stop goes by this name
        sheet.tracks = sheet.tracks.filter((track) => !muted.has(track.light));
        await ask('play', { sheet, at: now * beat() });
        delay = st.lead; // the player sends early by starting the clock late
        say('');
      } catch (err) {
        say(`The show did not start: ${why(err)}`);
        return;
      } finally {
        $('play').disabled = false;
      }
    }
    playing = true;
    $('live').disabled = true;
    $('play').textContent = live ? 'Stop' : 'Pause';
    startedAt = performance.now() - now * beat() * 1000 + delay;
    frame();
  }

  async function stop() {
    showStopped();
    if (!live) return;
    $('play').disabled = true;
    try {
      await queue;
      if (await ask('stop', { name: stored })) await showRun(); // not if another show has replaced this one
    } catch (err) {
      say(`The lights may still be playing: ${why(err)}`);
    } finally {
      $('play').disabled = false;
    }
  }

  async function seek(played) {
    if (playing && live) await stop();
    now = clamp(played, 0, duration(st) - 0.1);
    startedAt = performance.now() - now * beat() * 1000;
    tick();
  }

  async function showRun() {
    let run;
    try {
      for (let i = 0; i < 20; i++) {
        run = await ask('last_run');
        if (!run.playing) break;
        await new Promise((done) => setTimeout(done, 500));
      }
    } catch { return; } // the table is only a convenience
    const lights = [...new Set(run.log.map((e) => e.light))];
    $('log').replaceChildren(...lights.map((id) => {
      const cues = run.log.filter((e) => e.light === id);
      const waits = cues.filter((e) => e.reported !== undefined).map((e) => e.reported - e.sent).sort((a, b) => a - b);
      const ms = (v) => (v === undefined ? 'no report' : `${Math.round(v * 1000)} ms`);
      const skipped = cues.filter((e) => e.note);
      return make('tr', {}, ...[
        nameOf(id), cues.length - skipped.length, ms(waits[waits.length >> 1]), ms(waits.at(-1)),
        skipped.length ? `${skipped.length}: ${[...new Set(skipped.map((e) => e.note))].join(', ')}` : 'none',
      ].map((text) => make('td', { textContent: text })));
    }));
    $('run').hidden = !lights.length;
  }

  // ---- Editing ----
  const timeAt = (x) => (x - $('ruler').getBoundingClientRect().left) / scale;
  const firstColor = (light) => SWATCHES[(st.lights.indexOf(light) * 2) % 8][1];

  function newNote(light, t) {
    const p = st.notes.filter((n) => n.l === light).at(-1);
    const can = canDo(light);
    const from = p?.k === 'color' && (can.color || p.w) ? p : can.color ? { c: firstColor(light) } : whiteLook(can);
    return { l: light, t, d: 1, k: 'color', c: from.c, w: from.w, b: 100, fi: 0, fo: 0 };
  }

  function add(light, t) {
    const n = newNote(light, t);
    st.notes.push(n);
    settle(st, n);
    sel = n;
    commit();
  }

  // Scroll the sheet when dragging near its edge
  function edge(x) {
    const s = $('scroll');
    const box = s.getBoundingClientRect();
    if (x > box.right - 36) s.scrollLeft += 12;
    else if (x < box.left + LABEL + 20 && x > box.left) s.scrollLeft -= 12;
  }

  function drag(node, event, move, done) {
    dragging = true;
    node.setPointerCapture(event.pointerId);
    const end = (e) => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', end);
      node.removeEventListener('pointercancel', end);
      dragging = false;
      done(e.type === 'pointercancel');
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  }

  $('lamps').addEventListener('click', (e) => {
    const lamp = e.target.closest('.lamp');
    if (lamp && e.detail === 0) add(lamp.light, snap(placeOf(st, now).t)); // keyboard only, a tap ends a drag
  });
  $('lamps').addEventListener('pointerdown', (e) => {
    const lamp = e.target.closest('.lamp');
    if (!lamp || e.button) return;
    const { light } = lamp;
    const line = lineOf(light);
    const n = newNote(light, 0);
    let dot;
    let ghost;
    drag(lamp, e, (m) => {
      if (!dot && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6) return;
      if (!dot) {
        dot = make('div', { id: 'drag' });
        dot.style.background = paint(n);
        root.append(dot);
        line.classList.add('hot');
      }
      dot.style.left = `${m.clientX}px`;
      dot.style.top = `${m.clientY}px`;
      const box = $('scroll').getBoundingClientRect();
      if (m.clientY > box.top - 10 && m.clientY < box.bottom + 10 && m.clientX > box.left + LABEL - 20 && m.clientX < box.right) {
        edge(m.clientX);
        n.t = clamp(snap(timeAt(m.clientX)), 0, Math.max(0, st.total - 1));
        if (!ghost) line.append(ghost = noteNode(n, true));
        style(ghost, n);
      } else {
        ghost?.remove();
        ghost = null;
      }
    }, (cancelled) => {
      line.classList.remove('hot');
      dot?.remove();
      ghost?.remove();
      if (cancelled) return;
      if (!dot) add(light, snap(placeOf(st, now).t));
      else if (ghost) add(light, n.t);
    });
  });

  $('rows').addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const node = e.target.closest('.note');
    if (!node) {
      if (e.target.closest('.line')) { sel = null; draw(); }
      return;
    }
    const n = node.note;
    const resize = e.target.tagName === 'I';
    const x0 = timeAt(e.clientX);
    const old = { t: n.t, d: n.d };
    sel = n;
    for (const other of root.querySelectorAll('.note')) other.classList.toggle('sel', other === node);
    inspect();
    drag(node, e, (m) => {
      edge(m.clientX);
      const by = snap(timeAt(m.clientX) - x0);
      if (resize) n.d = clamp(old.d + by, GRID, st.total - n.t);
      else n.t = clamp(old.t + by, 0, st.total - n.d);
      style(node, n);
      inspect();
    }, (cancelled) => {
      if (cancelled) Object.assign(n, old);
      if (n.t !== old.t || n.d !== old.d) settle(st, n);
      commit();
      refocus();
    });
  });
  const refocus = () => [...root.querySelectorAll('.note')].find((e) => e.note === sel)?.focus({ preventScroll: true });
  $('rows').addEventListener('click', (e) => {
    const node = e.target.closest('.note');
    if (node && e.detail === 0) { sel = node.note; draw(); refocus(); }
  });
  $('rows').addEventListener('keydown', (e) => {
    const n = e.target.note;
    if (!n) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      sel = n;
      $('del').click();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const by = e.key === 'ArrowLeft' ? -GRID : GRID;
      sel = n;
      if (e.shiftKey) n.d += by;
      else n.t = clamp(n.t + by, 0, st.total - n.d);
      settle(st, n);
      commit();
      refocus();
    } else return;
    e.preventDefault();
  });

  $('ruler').onclick = (e) => seek(playedAt(st, snap(timeAt(e.clientX))));
  $('ruler').onkeydown = (e) => {
    const by = { ArrowLeft: -GRID, ArrowRight: GRID }[e.key];
    if (by) { e.preventDefault(); seek(snap(now) + by); }
  };
  $('menu').onclick = () => host.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true }));
  $('play').onclick = () => (playing ? stop() : play());
  $('rewind').onclick = async () => { await seek(0); $('scroll').scrollLeft = 0; };
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('back').onclick = back;
  $('test').onclick = async () => {
    if (!(await leave())) return;
    try {
      const sheet = lightTest('Light test', st.lights.map((id) => ({ id, effects: effectsOf(id), can: canDo(id) })));
      go((await list.add(toSheet(sheet))).id, true);
    } catch (err) { say(why(err)); }
  };
  $('add').onchange = (e) => { if (e.target.value) { st.lights.push(e.target.value); commit(); } };

  $('sw').append(...SWATCHES.map((swatch) => {
    const [name, color, kelvin] = swatch;
    const button = make('button', { title: name, swatch, onclick: () => { sel.c = color; sel.w = kelvin; commit(); } });
    button.setAttribute('aria-label', name);
    button.style.setProperty('--c', color);
    return button;
  }));
  $('pick').oninput = (e) => { sel.c = e.target.value; sel.w = undefined; tick(); };
  $('pick').onchange = commit;
  $('temp').oninput = (e) => { Object.assign(sel, whiteLook(canDo(sel.l), +e.target.value)); tick(); };
  $('temp').onchange = commit;
  $('bri').oninput = (e) => { sel.b = +e.target.value; tick(); };
  $('bri').onchange = commit;
  $('kind').onchange = (e) => { sel.k = e.target.value ? 'effect' : 'color'; sel.fx = e.target.value || undefined; commit(); };
  $('bar').onchange = $('at').onchange = () => { sel.t = ((+$('bar').value || 1) - 1) * st.beats + (+$('at').value || 1) - 1; settle(st, sel); commit(); };
  $('len').onchange = (e) => { sel.d = +e.target.value || GRID; settle(st, sel); commit(); };
  $('fi').onchange = (e) => { sel.fi = +e.target.value; commit(); };
  $('fo').onchange = (e) => { sel.fo = +e.target.value; commit(); };
  $('del').onclick = () => { st.notes = st.notes.filter((n) => n !== sel); sel = null; commit(); };
  $('dup').onclick = () => {
    // The first gap after this note that is long enough
    let t = sel.t + sel.d;
    for (const m of st.notes.filter((m) => m.l === sel.l).sort((a, b) => a.t - b.t)) {
      if (m.t < t + sel.d && m.t + m.d > t) t = m.t + m.d;
    }
    if (t >= st.total) return say('There is no room after this note. Add a measure first.');
    const n = { ...sel, t };
    st.notes.push(n);
    settle(st, n);
    sel = n;
    commit();
  };

  $('name').onchange = (e) => { st.name = e.target.value.trim() || st.name; commit(); };
  $('tempo').onchange = (e) => { st.tempo = clamp(+e.target.value || st.tempo, 20, 300); commit(); };
  $('beats').onchange = (e) => { setBeats(st, clamp(Math.round(+e.target.value) || st.beats, 1, 12)); commit(); };
  const resize = (count) => {
    setMeasures(st, count);
    if (!st.notes.includes(sel)) sel = null;
    commit();
  };
  $('total').onchange = (e) => resize(+e.target.value || measures(st));
  $('more').onclick = () => {
    resize(measures(st) + 1);
    $('scroll').scrollLeft = st.total * scale; // show the new measure
  };
  $('again').onclick = () => {
    const measure = measureOf(placeOf(st, now).t);
    if (st.repeats.some((r) => r.first <= measure && measure <= r.last)) {
      return say(`Measure ${measure} already repeats. Move the playhead to another measure, or change that repeat.`);
    }
    st.repeats.push({ first: measure, last: measure, times: 2 });
    st.repeats.sort((a, b) => a.first - b.first);
    say('');
    commit();
  };
  $('end').onchange = (e) => { st.end = e.target.value; commit(); };
  $('lead').onchange = (e) => { st.lead = Math.max(0, +e.target.value || 0); commit(); };
  $('zoom').oninput = (e) => { scale = +e.target.value; draw(); };
  $('clear').onclick = () => { st.notes = []; sel = null; commit(); };

  // Deleting a sheet cannot be undone, so it takes a second press
  const disarm = () => { $('delete').textContent = 'Delete sheet'; $('delete').armed = false; };
  $('delete').onblur = disarm;
  $('delete').onclick = async () => {
    if (!$('delete').armed) {
      $('delete').armed = true;
      $('delete').textContent = 'Press again to delete for good';
      return;
    }
    disarm();
    if (playing) await stop();
    clearTimeout(timer);
    await queue;
    try {
      await ask('sheets/delete', { name: stored });
      dirty = false;
      back();
    } catch (err) {
      say(`Not deleted: ${why(err)}`);
    }
  };

  const keys = (e) => {
    const field = e.composedPath()[0];
    if (!here || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || (field.tagName === 'INPUT' && ['text', 'number'].includes(field.type))) return;
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
  };
  // The same rule as Home Assistant's own pages
  const showMenu = () => { 
    $('back').hidden = !here;
    $('menu').hidden = !!here || (!narrow && hass?.dockedSidebar !== 'always_hidden');
  };
  const leaving = (e) => { if (dirty) { flush(); e.preventDefault(); } };

  return {
    update(next) {
      const first = !hass;
      const changed = hass?.states !== next.states;
      const back = hass?.connected === false && next.connected;
      hass = next;
      host.style.colorScheme = hass.themes?.darkMode ? 'dark' : 'light';
      showMenu();
      if (back && dirty) flush();
      if (first || (back && here === null)) follow();
      else if (here === '' && changed) list.update();
      else if (here && changed && !dragging) {
        const was = shown;
        drawLights();
        if (shown !== was) draw();
      }
    },
    follow,
    narrow(value) { narrow = value; showMenu(); },
    connect() { addEventListener('keydown', keys); addEventListener('beforeunload', leaving); },
    disconnect() {
      removeEventListener('keydown', keys);
      removeEventListener('beforeunload', leaving);
      if (st) flush();
    },
  };
}

class LightScorePanel extends HTMLElement {
  #editor = mount(this, this.attachShadow({ mode: 'open' }));

  set hass(hass) { this.#editor.update(hass); }

  set narrow(narrow) { this.#editor.narrow(narrow); }

  set route(route) { this.#editor.follow(); }

  connectedCallback() { this.#editor.connect(); }

  disconnectedCallback() { this.#editor.disconnect(); }
}

if (!customElements.get('light-score-panel')) customElements.define('light-score-panel', LightScorePanel);
