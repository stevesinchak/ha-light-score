// The first screen: every sheet, and how to use them in Home Assistant.
import { examples, unusedName } from './notes.js';

export const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export const LIST_CSS = `
.top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:16px}
.top h2{padding:0;margin-right:auto}
.entry{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:12px 16px;border-top:1px solid var(--line)}
.entry>div:first-child{flex:1 1 240px}
.entry h3{margin:0;font-size:16px;font-weight:500;line-height:1.4;overflow-wrap:anywhere}
.entry p{color:var(--soft);overflow-wrap:anywhere}
.entry .bad{color:var(--error-color,#db4437)}
.entry .buttons{display:flex;flex-wrap:wrap;gap:4px}
.entry .play{min-width:72px}
.entry .play.on{background:var(--ha-color-fill-primary-loud-resting,var(--main));color:var(--ha-color-on-primary-loud,var(--text-primary-color,#fff))}
#which{padding-top:12px}
#result:not(:empty){padding-bottom:16px}
details{border-top:1px solid var(--line);padding:0 16px}
summary{padding:14px 0;font-size:16px;font-weight:500;cursor:pointer}
details>*:last-child{margin-bottom:16px}
details p,details li{max-width:75ch}
details p{margin:0 0 8px}
details ul{margin:0;padding-left:20px}
code{font-family:var(--ha-font-family-code,monospace);font-size:.95em;overflow-wrap:anywhere}
.code{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;margin-bottom:12px}
.code pre{flex:1 1 240px;margin:0;padding:12px 16px;border-radius:4px;background:var(--field);font:13px/1.5 var(--ha-font-family-code,monospace);overflow-x:auto}
`;

export const LIST_HTML = `<main id="home" hidden>
<section class="card" aria-labelledby="sheets-h">
  <div class="top"><h2 id="sheets-h">Your sheets</h2><button id="new">New sheet</button><button id="import" class="plain">Import</button><input type="file" id="files" accept=".json,application/json" multiple hidden></div>
  <p class="hint" id="result" role="status"></p><div id="list"></div></section>
<section class="card" aria-labelledby="how-h"><h2 id="how-h">Use your sheets in Home Assistant</h2>
  <p class="hint">Every sheet has its own switch. Turn it on to play the show. It turns itself off when the show ends.</p>
  <div class="bar" id="which"><label class="field">Show examples for<select id="example"></select></label></div>
  <details open><summary>Put a sheet on a dashboard</summary>
    <p>Edit the dashboard, add a <b>Tile</b> card and choose <code class="entity"></code>. A tap on its icon plays the show, and another tap stops it.</p>
    <p>To play the show with a tap anywhere on the card, add a <b>Manual</b> card with this instead:</p><div class="code" id="card"></div></details>
  <details><summary>Play a sheet from an automation</summary>
    <p>In <b>Settings &gt; Automations &amp; scenes</b>, create an automation with any trigger. As its action, turn on <code class="entity"></code>. This example plays the show at sunset. Paste it into the automation with <b>Edit in YAML</b>:</p><div class="code" id="automation"></div>
    <p>There is also an action that plays a sheet by its name. If you rename the sheet, change the name here too:</p><div class="code" id="play-action"></div></details>
  <details><summary>Stop a show early</summary>
    <p>Turn the sheet’s switch off, or use this action to stop whichever show is playing. Both put the lights back as they were.</p><div class="code" id="stop-action"></div></details>
  <details><summary>Good to know</summary><ul>
    <li>One show plays at a time. Starting another stops the first and puts its lights back.</li>
    <li>Renaming a sheet does not change its switch, so dashboards and automations keep working.</li>
    <li>Everyone who uses Home Assistant can use the switches. This page is only for administrators.</li>
    <li>Sheets are files in the <code>light_score</code> folder, next to <code>configuration.yaml</code>.</li>
    <li>A sheet from another home names lights you may not have. Edit it and choose your own lights under <b>Lights in this sheet</b>.</li></ul></details>
</section></main>`;

const playTime = (seconds) => {
  const whole = Math.round(seconds);
  return whole < 60 ? `${+seconds.toFixed(1)} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`;
};

async function copy(text) {
  // Browsers offer the clipboard only on https and localhost, and many homes use plain http
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const area = make('textarea', { value: text });
  document.body.append(area);
  area.select();
  const done = document.execCommand('copy');
  area.remove();
  if (!done) throw new Error('This browser does not allow copying. Select the text instead.');
}

// page: {$, ask, say, why, hass: () => hass, edit: (id) => opens a sheet}
export function mountList({ $, ask, say, why, hass, edit }) {
  let listed = [];

  const isOn = (sheet) => hass().states[sheet.switch]?.state === 'on';
  const attempt = (work) => async (...args) => {
    say('');
    try { await work(...args); } catch (err) { say(why(err)); }
  };

  async function refresh() {
    listed = (await ask('sheets/list')).sort((a, b) => a.name.localeCompare(b.name));
    draw();
  }

  // Saves a new sheet under a free name. Gives back its id and that name.
  async function add(sheet, name = sheet.name) {
    const taken = (await ask('sheets/list')).map((s) => s.name);
    const free = typeof name === 'string' ? unusedName(name, taken) : name;
    return { id: await ask('sheets/save', { sheet: { ...sheet, name: free }, replaces: null }), name: free };
  }

  // Makes a sheet and opens it. A second click while it is being made does nothing.
  let making = false;
  const create = (sheet) => attempt(async (from) => {
    if (making) return;
    making = true;
    try { edit((await add(...await sheet(from))).id); } finally { making = false; }
  });

  const load = (sheet) => ask('sheets/load', { name: sheet.name });

  const toggle = attempt((sheet) => (isOn(sheet)
    ? hass().callService('switch', 'turn_off', { entity_id: sheet.switch })
    : hass().callService('light_score', 'play', { sheet: sheet.name })));

  const duplicate = create(async (sheet) => [await load(sheet), `${sheet.name} copy`]);

  const download = attempt(async (sheet) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await load(sheet), null, 2)], { type: 'application/json' }));
    make('a', { href: url, download: `${sheet.id}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });

  async function read(files) {
    const [added, failed] = [[], []];
    for (const file of files) {
      try {
        let sheet;
        try { sheet = JSON.parse(await file.text()); } catch { throw new Error('this is not a light sheet'); }
        if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) throw new Error('this is not a light sheet');
        added.push((await add(sheet)).name);
      } catch (err) {
        failed.push(`${file.name}: ${why(err)}`);
      }
    }
    await refresh();
    $('result').textContent = added.length ? `Imported ${added.join(', ')}` : '';
    say(failed.length ? `Not imported. ${failed.join('. ')}` : '');
  }

  function entry(sheet) {
    const missing = sheet.lights.filter((id) => !hass().states[id]);
    const lights = `${sheet.lights.length} light${sheet.lights.length === 1 ? '' : 's'}`;
    const about = make('div', {}, make('h3', { textContent: sheet.name }));
    const row = make('div', { className: 'entry' }, about);
    row.setAttribute('role', 'listitem');
    if (sheet.problem) {
      about.append(make('p', { className: 'bad', textContent: `This sheet has a mistake. ${sheet.problem}` }));
      return row;
    }
    about.append(make('p', {}, `${playTime(sheet.seconds)} · ${lights}`, ...(sheet.switch ? [' · ', make('code', { textContent: sheet.switch })] : [])));
    if (missing.length) {
      about.append(make('p', { className: 'bad', textContent: `Not found here: ${missing.join(', ')}. Edit the sheet to choose other lights.` }));
    }
    const button = (text, className, onclick) => {
      const node = make('button', { textContent: text, className, onclick });
      node.setAttribute('aria-label', `${text} ${sheet.name}`);
      return node;
    };
    row.append(make('div', { className: 'buttons' },
      Object.assign(button('Play', 'play', () => toggle(sheet)), { sheet }),
      button('Edit', 'plain', () => edit(sheet.id)),
      button('Duplicate', 'plain', () => duplicate(sheet)),
      button('Export', 'plain', () => download(sheet))));
    return row;
  }

  function draw() {
    $('list').setAttribute('role', 'list');
    $('list').replaceChildren(...listed.map(entry));
    if (!listed.length) {
      $('list').append(make('p', { className: 'entry', textContent: 'No sheets yet. Press New sheet to make your first show, or Import to add one from a file.' }));
    }
    const good = listed.filter((s) => !s.problem && s.switch);
    const was = $('example').value;
    $('which').hidden = !good.length;
    $('example').replaceChildren(...good.map((s) => make('option', { value: s.id, textContent: s.name })));
    if (good.some((s) => s.id === was)) $('example').value = was;
    drawExamples();
    update();
  }

  function drawExamples() {
    const sheet = listed.find((s) => s.id === $('example').value);
    const entity = sheet?.switch ?? 'switch.light_score_my_sheet';
    for (const node of $('home').querySelectorAll('.entity')) node.textContent = entity;
    const text = examples({ name: sheet?.name ?? 'My sheet', entity });
    for (const [id, code, what] of [['card', text.card, 'card'], ['automation', text.automation, 'automation'], ['play-action', text.play, 'play action'], ['stop-action', text.stop, 'stop action']]) {
      const button = make('button', { textContent: 'Copy', onclick: attempt(async () => {
        await copy(code);
        button.textContent = 'Copied';
        button.focus();
        setTimeout(() => { button.textContent = 'Copy'; }, 2000);
      }) });
      button.setAttribute('aria-label', `Copy the ${what}`);
      $(id).replaceChildren(make('pre', {}, make('code', { textContent: code })), button);
    }
  }

  // Which shows are playing, however they were started
  function update() {
    for (const button of $('list').querySelectorAll('.play')) {
      const on = isOn(button.sheet);
      button.textContent = on ? 'Stop' : 'Play';
      button.classList.toggle('on', on);
      button.setAttribute('aria-label', `${button.textContent} ${button.sheet.name}`);
    }
  }

  $('example').onchange = drawExamples;
  $('new').onclick = create(() => [{
    format: 1, name: 'Untitled', length: 32, light_lead_ms: 0, at_end: 'restore',
    tempo: 60, beats_per_measure: 4, repeats: [], tracks: [],
  }]);
  $('import').onclick = () => $('files').click();
  $('files').onchange = attempt(async () => {
    await read([...$('files').files]);
    $('files').value = ''; // so the same file can be chosen again
  });

  return {
    add,
    update,
    find: (id) => listed.find((s) => s.id === id),
    refresh,
    clear: () => { $('result').textContent = ''; },
  };
}
