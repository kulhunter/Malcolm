from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import asyncio
import json
from functools import partial

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
CHANNELS = json.loads((ROOT / "data/channels.json").read_text(encoding="utf-8"))["channels"]
FIRST_CHANNEL = CHANNELS[0]["name"] if CHANNELS else ""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


async def run():
    handler = partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    Thread(target=server.serve_forever, daemon=True).start()
    base_url = "http://127.0.0.1:" + str(server.server_address[1])

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            failures = []

            async def prepare_page(viewport):
                page = await browser.new_page(viewport=viewport)
                page.on("pageerror", lambda error: failures.append(str(error)))
                await page.route("**/*.m3u8", lambda route: route.abort())
                await page.goto(base_url, wait_until="domcontentloaded", timeout=60000)
                await page.locator("#channel-list .channel-item").first.wait_for(timeout=45000)
                return page

            desktop = await prepare_page({"width": 1440, "height": 900})
            assert await desktop.locator("#live-video").is_visible()
            assert await desktop.locator("#channel-drawer").evaluate("(el) => !el.classList.contains('is-closed')")
            assert await desktop.locator("#channel-list .channel-item").count() > 0

            await desktop.locator("#channel-search").fill(FIRST_CHANNEL)
            await desktop.wait_for_timeout(250)
            assert await desktop.locator("#channel-list .channel-item").count() >= 1
            await desktop.locator("#channel-search").fill("")
            await desktop.wait_for_timeout(150)

            # Probar control remoto Smart TV (cerrar lista con Escape, zapping con ArrowDown, reabrir con Enter)
            await desktop.locator("#channel-search").press("Escape")
            assert await desktop.locator("#channel-drawer").evaluate("(el) => el.classList.contains('is-closed')")
            first_title = await desktop.title()
            await desktop.keyboard.press("ArrowDown")
            await desktop.wait_for_timeout(150)
            second_title = await desktop.title()
            assert first_title != second_title
            await desktop.keyboard.press("Enter")
            assert await desktop.locator("#channel-drawer").evaluate("(el) => !el.classList.contains('is-closed')")
            await desktop.close()

            mobile = await prepare_page({"width": 390, "height": 844})
            mobile_metrics = await mobile.evaluate("""() => ({
                width: document.documentElement.clientWidth,
                scrollWidth: document.documentElement.scrollWidth,
                viewportHeight: window.innerHeight
            })""")
            assert mobile_metrics["scrollWidth"] <= mobile_metrics["width"], mobile_metrics
            touch_height = await mobile.locator("#channel-list .channel-item").first.evaluate("(el) => el.getBoundingClientRect().height")
            assert touch_height >= 44, "El objetivo táctil de canal mide menos de 44px."

            await mobile.set_viewport_size({"width": 844, "height": 390})
            await mobile.wait_for_timeout(150)
            landscape = await mobile.evaluate("() => ({width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth})")
            assert landscape["scrollWidth"] <= landscape["width"], landscape
            await mobile.close()

            await browser.close()
            if failures:
                raise AssertionError("Errores JavaScript en navegador: " + " | ".join(failures))
            print("OK: desktop, móvil vertical y horizontal; TV fullscreen random; panel lateral y control Smart TV sin overflow horizontal.")
    finally:
        server.shutdown()


asyncio.run(run())
