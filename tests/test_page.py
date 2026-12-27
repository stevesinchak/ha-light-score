"""The sidebar page in a real browser, with the real commands behind it."""

import asyncio
import json
from pathlib import Path

import pytest

from .test_editor import ask  # noqa: F401 - ask is a fixture

playwright = pytest.importorskip("playwright.async_api")

PAGE = "http://light-score.test"
FRONTEND = Path(__file__).parent.parent / "custom_components/light_score/frontend"
START = """states => {
  const panel = document.createElement('light-score-panel');
  addEventListener('popstate', () => { panel.route = {}; });
  panel.hass = {
    states, connected: true,
    connection: { sendMessagePromise: async (message) => {
      const reply = await send(message);
      if (reply.error) throw new Error(reply.error);
      return reply.result;
    } },
  };
  document.body.append(panel);
}"""


@pytest.fixture
async def page(hass, entry, hass_ws_client):
    client = await hass_ws_client(hass)
    one_at_a_time = asyncio.Lock()

    async def send(message):
        async with one_at_a_time:
            await client.send_json_auto_id(message)
            reply = await client.receive_json()
        return {
            "result": reply.get("result"),
            "error": reply.get("error", {}).get("message"),
        }

    async def serve(route):
        name = route.request.url.removeprefix(f"{PAGE}/")
        if name.endswith(".js"):
            await route.fulfill(path=FRONTEND / name)
        else:
            script = '<!DOCTYPE html><script type="module" src="/panel.js"></script>'
            await route.fulfill(body=script, content_type="text/html")

    async with playwright.async_playwright() as browsers:
        browser = await browsers.chromium.launch(channel="chrome")
        page = await browser.new_page()
        page.set_default_timeout(10000)
        await page.expose_function("send", send)
        await page.route("**/*", serve)
        await page.goto(f"{PAGE}/light-score")
        states = {
            s.entity_id: {"state": s.state, "attributes": dict(s.attributes)}
            for s in hass.states.async_all()
        }
        await page.evaluate(START, states)
        yield page
        await browser.close()


async def test_changes_are_saved(page, config_dir):
    folder = config_dir / "light_score"

    def names():
        return sorted(
            json.loads(path.read_text())["name"] for path in folder.glob("*.json")
        )

    await page.locator("#new").dblclick()
    await page.locator("#add").select_option("light.a")
    await page.locator(".lamp").press("Enter")
    await page.locator("#name").fill("My show")
    # Straight back, before the half second after which changes are saved
    await page.locator("#back").click()
    await page.get_by_role("button", name="Edit My show").click()
    await playwright.expect(page.locator("h1")).to_have_text("My show")
    await playwright.expect(page.locator(".note")).to_have_count(1)
    assert names() == ["My show"]
    saved = json.loads((folder / "untitled.json").read_text())
    assert [cue["state"] for cue in saved["tracks"][0]["cues"]] == ["color", "off"]

    await page.locator("#back").click()
    await page.get_by_role("button", name="Duplicate My show").dblclick()
    await playwright.expect(page.locator("h1")).to_have_text("My show copy")
    await playwright.expect(page.locator("#msg")).to_be_hidden()
    assert names() == ["My show", "My show copy"]
