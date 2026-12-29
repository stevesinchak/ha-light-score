# Light Score

A custom integration for Home Assistant that plays short, timed light shows. You write a show as a “light sheet”, placing lights on a timeline the way notes sit on a music score.

![The editor: five lights, each with its own line of colored notes](https://raw.githubusercontent.com/stevesinchak/ha-light-score/main/docs/images/editor.png)

- Solid colors, whites and each light's own effects, with instant changes or fades
- Tempo, measures and repeats
- Preview on screen, or on your real lights
- A switch for every show, for dashboards and automations
- Your lights go back to how they were when the show ends

> [!WARNING]
> Shows can flash quickly. Keep anyone who is sensitive to flashing light out of the room.

## What you need

- Home Assistant 2026.3 or later.
- Lights that already work in Home Assistant: color, white, dimmable or on/off.

Light Score is made for Zigbee lights and tested with Zigbee2MQTT. It controls lights only through Home Assistant, so other lights should work too, but they have not been tested and may react more slowly.

## Install

Light Score is in the public catalog, so you can find it by searching in Marketplace or HACS. This button opens it in either one:

[![Open Light Score in your Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=stevesinchak&repository=ha-light-score&category=integration)

Or follow the steps for your version. When you are done, **Light Score** appears in the sidebar for administrators.

### Home Assistant 2026.11 or later, with Marketplace

Marketplace is built in.

1. Go to **Settings > Marketplace** and search for **Light Score**.
2. Open **Light Score** and select **Install**. Check the version, then select **Install** again.
3. The setup page opens when the installation is done. If Home Assistant asks for a restart first, restart it. Then go to **Settings > Devices & services > Add integration** and add **Light Score**.

### Home Assistant 2026.3 to 2026.10, with HACS

1. In HACS, search for **Light Score** and download it.
2. Restart Home Assistant.
3. Go to **Settings > Devices & services > Add integration** and add **Light Score**.

### By hand

1. Copy the folder `custom_components/light_score` into `custom_components` in your Home Assistant configuration folder. Create `custom_components` if it is missing.
2. Restart Home Assistant.
3. Go to **Settings > Devices & services > Add integration** and add **Light Score**.

### Update

Updating never touches your sheets. They are kept in a separate `light_score` folder.

- **With Marketplace:** Go to **Settings > Updates**, open the **Light Score** update and install it. Then restart Home Assistant. A reminder under **Settings > System > Repairs** can do that for you.
- **With HACS:** When **Light Score** is listed under **Pending update**, open its three-dot menu and select **Redownload**. Then restart Home Assistant.
- **By hand:** Replace the `custom_components/light_score` folder with the new one, then restart Home Assistant.

### Remove

To remove Light Score, delete it under **Settings > Devices & services**, then uninstall it in Marketplace or remove it in HACS. Your sheets stay in the `light_score` folder until you delete it.

## Make your first show

1. Open **Light Score** in the sidebar and press **New sheet**.
2. Under **Lights in this sheet**, add a few lights.
3. Drag a light down onto the sheet to place a note. The light is on for as long as the note lasts, and off where there is no note.
4. Drag a note to move it, or drag its right edge to make it longer. Select it to choose a color or effect, the brightness and the fades.
5. Press **Play** to watch the show on screen. Turn on **Play on real lights** to see it for real. **Stop** puts your lights back.

Everything is saved as you go.

**Tempo and measures** work as they do in music. At a tempo of 60, a beat lasts one second. Notes snap to a quarter of a beat. **Add repeat** plays a group of measures as many times as you like.

### Check your lights

Lights differ in how fast they change and how well they fade. **New light test**, under **Lights in this sheet**, makes a 32-second sheet that shows what yours can do:

| Seconds | What to look for |
| --- | --- |
| 1 to 4 | Red, green, then blue. Do all the lights change together? |
| 5 to 17 | Fades of half a second, one second and two seconds. Do any lights jump instead? |
| 18 to 24 | An effect, then blue. Does the effect stop? |
| 25 to 32 | An effect, then off. Does the light stay off? |

Lights without color use whites or brightness instead, and lights without a lasting effect stay off after 18 seconds.

After a show on real lights, **Last run on real lights** shows how long each light took to report back and which cues were skipped. If every light is late by about the same amount, enter it under **Send cues early**.

When more than 10 lights change at once, some may visibly lag. The editor points this out. A Zigbee group helps, because it counts as one light.

## Your sheets

![The list of sheets](https://raw.githubusercontent.com/stevesinchak/ha-light-score/main/docs/images/sheets.png)

Open **Light Score** in the sidebar. It starts with a list of your sheets, where you can:

- **Play** a sheet on your real lights, and **Stop** it. Shows started from a dashboard or automation appear here too.
- **Edit** a sheet, or make a **New sheet**.
- **Duplicate** a whole sheet, as the base for another.
- **Export** a sheet to a file, and **Import** one or more files. An import never overwrites a sheet. If its name is taken, it gets a number.

## Use your sheets in Home Assistant

Every sheet has its own switch. Turn it on to play the show. It turns itself off when the show ends.

The examples below are for a sheet named “Porch opener”. The Light Score page shows the same examples for any of your sheets, ready to copy.

### Put a sheet on a dashboard

Edit the dashboard, add a **Tile** card and choose `switch.light_score_porch_opener`. A tap on its icon plays the show, and another tap stops it.

To play the show with a tap anywhere on the card, add a **Manual** card with this instead:

```yaml
type: tile
entity: switch.light_score_porch_opener
tap_action:
  action: toggle
```

### Play a sheet from an automation

In **Settings > Automations & scenes**, create an automation with any trigger. As its action, turn on `switch.light_score_porch_opener`. This example plays the show at sunset. Paste it into the automation with **Edit in YAML**:

```yaml
alias: "Play Porch opener at sunset"
triggers:
  - trigger: sun
    event: sunset
actions:
  - action: switch.turn_on
    target:
      entity_id: switch.light_score_porch_opener
```

There is also an action that plays a sheet by its name. If you rename the sheet, change the name here too:

```yaml
action: light_score.play
data:
  sheet: "Porch opener"
```

### Stop a show early

Turn the sheet’s switch off, or use this action to stop whichever show is playing. Both put the lights back as they were.

```yaml
action: light_score.stop
```

### Good to know

- One show plays at a time. Starting another stops the first and puts its lights back.
- Renaming a sheet does not change its switch, so dashboards and automations keep working. Deleting a sheet removes its switch.
- Everyone who uses Home Assistant can use the switches. The Light Score page is only for administrators.
- Sheets are files in the `light_score` folder, next to `configuration.yaml`.
- A sheet from another home names lights you may not have. Edit it and choose your own lights under **Lights in this sheet**.

- Home Assistant does not report the color of a light that is off. After a show, such a light is off again, but it may next come on in the show's last color.
- If Home Assistant restarts during a show, your lights are put back and the show does not resume.
- Each show writes a timing log to `light_score/logs`, with when each cue was due, sent and reported.

## Sheet files

A sheet is one JSON file, so you can share it, back it up or write it by hand. The [examples](docs/examples) are complete sheets. Change their lights to your own.

```json
{
  "format": 1,
  "name": "Porch opener",
  "length": 12,
  "tempo": 60,
  "beats_per_measure": 4,
  "repeats": [{ "first": 2, "last": 3, "times": 4 }],
  "at_end": "restore",
  "light_lead_ms": 0,
  "tracks": [
    {
      "light": "light.porch_left",
      "cues": [
        { "at": 0, "state": "color", "rgb": [255, 0, 0], "brightness": 100, "fade": 0 },
        { "at": 4.5, "state": "off", "fade": 1 },
        { "at": 6, "state": "effect", "effect": "candle", "brightness": 80 }
      ]
    }
  ]
}
```

- **Times** (`length`, `at` and `fade`) are in beats. Each `at` is a multiple of 0.25 and comes before the end of the sheet. A sheet can be up to 4,000 beats long.
- **`tempo`** is from 20 to 300 beats per minute, and **`beats_per_measure`** from 1 to 12.
- **`repeats`** can be left out. `first` and `last` are measure numbers, and `times` is how often the group plays in total, from 2 to 99. Repeats cannot overlap.
- **`at_end`** is `restore`, `hold` to keep the last state, or `off`. Stopping a show early always restores the lights.
- **`light_lead_ms`** sends every cue this many milliseconds early.
- **`state`** is `color`, `effect` or `off`. A color has either `rgb` or `kelvin`. Colors and effects need a `brightness` from 1 to 100. Effects cannot fade in.
- A light holds each state until its next cue. A fade has to end by then.

If a file has a mistake, the list of sheets says what it is.

## Problems and ideas

Please [open an issue](https://github.com/stevesinchak/ha-light-score/issues). Include your Home Assistant version, the light's model and how it is connected. The log under **Settings > System > Logs** often says which light or cue was the trouble.

## License

[MIT](LICENSE)
