import functools
import http.server
import os
import socketserver
import sys
import threading
import time
from playwright.sync_api import sync_playwright

DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dist"))
ARTIFACT_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(__file__)

class QuietSpaHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript",
        ".mjs": "application/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".wasm": "application/wasm",
        ".json": "application/json",
    }

    def log_message(self, format, *args):
        pass

def start_server():
    handler = functools.partial(QuietSpaHandler, directory=DIST_DIR)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port

def main():
    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}/"
    console_errors = []
    page_errors = []
    bad_responses = []
    external_urls = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1440, "height": 900})
            page = context.new_page()

            def on_console(msg):
                if msg.type == "error":
                    console_errors.append(msg.text)

            def on_page_error(err):
                page_errors.append(str(err))

            def on_request(req):
                u = req.url
                if not (u.startswith("http://127.0.0.1") or u.startswith("data:") or u.startswith("blob:")):
                    external_urls.append(u)

            def on_response(resp):
                if resp.status >= 400:
                    bad_responses.append(f"{resp.status} {resp.url}")

            page.on("console", on_console)
            page.on("pageerror", on_page_error)
            page.on("request", on_request)
            page.on("response", on_response)

            page.goto(base_url, wait_until="networkidle")
            page.wait_for_selector('[data-testid="silicore-app"]')
            page.wait_for_selector('[data-testid="workbench-svg"]')
            page.wait_for_selector('[data-testid="code-editor-host"] .cm-editor')

            # Start simulation in Dedicated Web Worker
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(1.1)

            # Check Sim Time advanced inside Web Worker
            status_text = page.locator('[data-testid="statusbar"]').inner_text()
            assert "0.0 ms" not in status_text, f"Sim time did not advance: {status_text}"

            # Check OLED pixel canvas rendered non-black pixels!
            oled_has_pixels = page.evaluate("""() => {
                const canvases = Array.from(document.querySelectorAll('foreignObject canvas'));
                for (const c of canvases) {
                    const ctx = c.getContext('2d');
                    if (!ctx) continue;
                    const data = ctx.getImageData(0, 0, c.width, c.height).data;
                    let lit = 0;
                    for (let i = 0; i < data.length; i += 4) {
                        if (data[i] > 50 || data[i+1] > 50 || data[i+2] > 50) lit++;
                    }
                    if (lit > 10) return lit;
                }
                return 0;
            }""")
            assert oled_has_pixels > 10, f"OLED canvas rendered 0 pixels! ({oled_has_pixels})"

            # Cycle through all lab instrument tabs to confirm real DOM/canvas mounts cleanly
            for tab_id in ["tab-plotter", "tab-logic", "tab-scope", "tab-silicon", "tab-bus", "tab-power", "tab-serial"]:
                page.click(f'[data-testid="{tab_id}"]')
                time.sleep(0.12)
                if tab_id == "tab-logic":
                    page.wait_for_selector('[data-testid="logic-analyzer-canvas"]')
                elif tab_id == "tab-scope":
                    page.wait_for_selector('[data-testid="oscilloscope-canvas"]')
                    page.wait_for_selector('[data-testid="oscilloscope-fft-canvas"]')

            # Capture 1440x900 desktop screenshot on Logic Analyzer tab
            page.click('[data-testid="tab-logic"]')
            time.sleep(0.2)
            shot_desktop = os.path.join(ARTIFACT_DIR, "e2e_desktop_1440.png")
            page.screenshot(path=shot_desktop)

            # Test DMM Tool overlay
            page.click('[data-testid="btn-dmm-tool"]')
            page.wait_for_selector('[data-testid="dmm-overlay"]')
            page.click('[data-testid="btn-dmm-tool"]')

            # Test Catalog Search and adding component
            search_box = page.locator('[data-testid="catalog-search"]')
            search_box.fill("SX1276")
            time.sleep(0.1)
            first_item = page.locator('[data-testid="catalog-list"] button').first
            first_item.click()
            search_box.fill("")

            # Test Template Gallery Modal & switching to ESP32 Weather Station
            page.click('[data-testid="btn-templates"]')
            page.wait_for_selector('[data-testid="template-gallery-modal"]')
            page.click('[data-testid="tpl-load-esp32-weather-station"]')
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(0.8)
            page.click('[data-testid="tab-serial"]')
            serial_txt = page.locator('[data-testid="serial-monitor-output"]').inner_text()
            assert "temp=" in serial_txt, f"Expected ESP32 weather serial output, got: {serial_txt}"

            # Test diagram.json tab
            page.click('[data-testid="tab-diagram"]')
            time.sleep(0.15)
            page.click('[data-testid="tab-code"]')

            # Test AutoGrader modal
            page.click('[data-testid="btn-autograder"]')
            time.sleep(0.15)
            page.get_by_role("button", name="Testi Çalıştır").click()
            time.sleep(0.6)
            page.click('[data-testid="btn-close-grader"]')

            # Verify compact laptop viewport 1024x768 has no catastrophic overflow
            page.set_viewport_size({"width": 1024, "height": 768})
            page.click('[data-testid="tab-scope"]')
            time.sleep(0.25)
            shot_laptop = os.path.join(ARTIFACT_DIR, "e2e_laptop_1024.png")
            page.screenshot(path=shot_laptop)

            browser.close()

        assert len(external_urls) == 0, f"Forbidden external URLs requested (MEB violation): {external_urls}"
        assert len(bad_responses) == 0, f"HTTP errors detected: {bad_responses}"
        assert len(page_errors) == 0, f"Uncaught page errors: {page_errors}"
        assert len(console_errors) == 0, f"Console errors detected: {console_errors}"
        print(f"E2E_OK oled_lit_pixels={oled_has_pixels} screenshots=[{shot_desktop}, {shot_laptop}]")
    finally:
        httpd.shutdown()

if __name__ == "__main__":
    main()
