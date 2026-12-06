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

            # 1. Verify single-row TopBar height at 1440x900
            topbar_h_1440 = page.locator('[data-testid="topbar"]').bounding_box()["height"]
            assert topbar_h_1440 <= 52, f"TopBar wrapped/too tall at 1440x900: {topbar_h_1440}px"

            # 2. Run default ultrasonic+OLED circuit inside Dedicated Web Worker
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(1.1)

            status_text = page.locator('[data-testid="statusbar"]').inner_text()
            assert "0.0 ms" not in status_text, f"Sim time did not advance: {status_text}"

            # 3. Verify live OLED pixels rendered > 10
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

            # 4. Verify Logic Analyzer has zero I2C SCAN flood spam + dual-cursor Δt readout + pin Voltage toggle
            page.click('[data-testid="tab-logic"]')
            time.sleep(0.2)
            page.wait_for_selector('[data-testid="logic-analyzer-canvas"]')
            logic_text = page.locator('.wb-dock-lower').inner_text()
            assert "I2C SCAN" not in logic_text, f"Logic Analyzer flooded with I2C SCAN frames: {logic_text}"
            logic_canvas = page.locator('[data-testid="logic-analyzer-canvas"]')
            logic_canvas.click(position={"x": 160, "y": 50})
            logic_canvas.click(position={"x": 260, "y": 50}, modifiers=["Shift"])
            time.sleep(0.05)
            delta_txt = page.locator('[data-testid="logic-delta-readout"]').inner_text()
            assert "Δ" in delta_txt, f"Expected dual-cursor Δ readout, got: {delta_txt}"

            # 4a. Check Vector SVG Export menu item inside File popover
            page.click('[data-testid="btn-file-menu"]')
            page.wait_for_selector('[data-testid="btn-export-svg"]', state="visible")
            page.keyboard.press("Escape")

            page.click('[data-testid="btn-toggle-voltages"]')
            time.sleep(0.1)
            page.click('[data-testid="btn-toggle-voltages"]')

            # Verify default template AutoGrader achieves PASS 100/100
            page.click('[data-testid="btn-autograder"]')
            time.sleep(0.15)
            page.get_by_role("button", name="Testi Çalıştır").click()
            page.wait_for_selector('[data-testid="grader-result-banner"]')
            grader_txt = page.locator('[data-testid="grader-result-banner"]').inner_text()
            assert "PASS · 100/100" in grader_txt, f"Expected PASS · 100/100 on sonar+oled, got: {grader_txt}"
            page.wait_for_selector('[data-testid="btn-grader-export-json"]', state="visible")
            page.click('[data-testid="btn-close-grader"]')

            shot_desktop = os.path.join(ARTIFACT_DIR, "e2e_v3_desktop_1440.png")
            page.screenshot(path=shot_desktop)

            # 4b. Test Ctrl+K EDA Command Palette search + Escape close & CodeEditor font zoom + Light Theme capture
            page.keyboard.press("Control+k")
            page.wait_for_selector('[data-testid="command-palette-modal"]')
            page.fill('[data-testid="command-palette-input"]', "DHT22")
            time.sleep(0.1)
            cp_text = page.locator('[data-testid="command-palette-modal"]').inner_text()
            assert "DHT22" in cp_text, f"Command Palette failed to filter DHT22: {cp_text}"
            page.keyboard.press("Escape")
            page.wait_for_selector('[data-testid="command-palette-modal"]', state="detached")

            page.click('[data-testid="btn-shortcuts-hint"]')
            page.wait_for_selector('[data-testid="shortcuts-modal"]')
            sc_txt = page.locator('[data-testid="shortcuts-modal"]').inner_text()
            assert "Ctrl+K" in sc_txt, f"Shortcuts modal missing Ctrl+K row: {sc_txt}"
            page.keyboard.press("Escape")
            page.wait_for_selector('[data-testid="shortcuts-modal"]', state="detached")

            page.click('[data-testid="btn-code-font-up"]')
            page.click('[data-testid="btn-code-font-down"]')

            page.keyboard.press("Control+k")
            page.wait_for_selector('[data-testid="command-palette-modal"]')
            page.fill('[data-testid="command-palette-input"]', "Tema")
            time.sleep(0.08)
            page.keyboard.press("Enter")
            time.sleep(0.15)
            shot_light = os.path.join(ARTIFACT_DIR, "e2e_v7_light_1440.png")
            page.screenshot(path=shot_light)
            page.keyboard.press("Control+k")
            page.wait_for_selector('[data-testid="command-palette-modal"]')
            page.fill('[data-testid="command-palette-input"]', "Tema")
            time.sleep(0.08)
            page.keyboard.press("Enter")
            time.sleep(0.1)

            # 5. Cycle other instrument tabs cleanly & check Wave 5/7 controls
            for tab_id in ["tab-plotter", "tab-scope", "tab-silicon", "tab-bus", "tab-power", "tab-serial"]:
                page.click(f'[data-testid="{tab_id}"]')
                time.sleep(0.1)
                if tab_id == "tab-scope":
                    page.wait_for_selector('[data-testid="oscilloscope-canvas"]')
                    page.wait_for_selector('[data-testid="oscilloscope-fft-canvas"]')
                    page.wait_for_selector('[data-testid="btn-scope-hold"]')
                    page.click('[data-testid="btn-scope-hold"]')
                    time.sleep(0.05)
                    page.click('[data-testid="btn-scope-hold"]')
                elif tab_id == "tab-silicon":
                    page.wait_for_selector('[data-testid="silicon-gpio-grid"]')
                    gpio_txt = page.locator('[data-testid="silicon-gpio-grid"]').inner_text()
                    assert ("~9" in gpio_txt or "D9" in gpio_txt) and "5V" in gpio_txt, f"Unexpected GPIO grid text: {gpio_txt}"
                    page.click('[data-testid="gpio-filter-out"]')
                    time.sleep(0.05)
                    page.click('[data-testid="gpio-filter-all"]')
                elif tab_id == "tab-bus":
                    page.wait_for_selector('[data-testid="btn-bus-csv"]')
                elif tab_id == "tab-power":
                    page.wait_for_selector('[data-testid="btn-export-bom"]')
                    page.wait_for_selector('[data-testid="erc-filter-all"]')
                    page.click('[data-testid="erc-filter-error"]')
                    time.sleep(0.05)
                    page.click('[data-testid="erc-filter-all"]')
                elif tab_id == "tab-serial":
                    page.wait_for_selector('[data-testid="btn-serial-csv"]')

            # 6. Test DMM Tool overlay + HOLD + diagram.json Format/Copy
            page.click('[data-testid="btn-dmm-tool"]')
            page.wait_for_selector('[data-testid="dmm-overlay"]')
            page.wait_for_selector('[data-testid="btn-dmm-hold"]')
            page.click('[data-testid="btn-dmm-hold"]')
            page.click('[data-testid="btn-dmm-hold"]')
            page.click('[data-testid="btn-dmm-tool"]')

            page.click('[data-testid="tab-diagram"]')
            page.wait_for_selector('[data-testid="btn-diagram-format"]')
            page.wait_for_selector('[data-testid="btn-diagram-copy"]')
            page.click('[data-testid="btn-diagram-format"]')
            page.click('[data-testid="tab-code"]')

            # 7. Test Catalog empty-state clear + Add + Undo button + localStorage save
            initial_status = page.locator('[data-testid="statusbar"]').inner_text()
            search_box = page.locator('[data-testid="catalog-search"]')
            search_box.fill("NONEXISTENT_PART_XYZ")
            time.sleep(0.05)
            page.wait_for_selector('[data-testid="btn-catalog-clear"]', state="visible")
            page.click('[data-testid="btn-catalog-clear"]')
            time.sleep(0.05)
            search_box.fill("SX1276")
            time.sleep(0.1)
            page.locator('[data-testid="catalog-list"] button').first.click()
            search_box.fill("")
            after_add_status = page.locator('[data-testid="statusbar"]').inner_text()
            assert after_add_status != initial_status, "Adding part did not update part count"
            page.click('[data-testid="btn-undo"]')
            time.sleep(0.1)

            # 8. Switch to pico-micropython-hub and verify live NeoPixel + OLED + 0 ERC errors
            page.click('[data-testid="btn-templates"]')
            page.wait_for_selector('[data-testid="template-gallery-modal"]')
            page.click('[data-testid="tpl-load-pico-micropython-hub"]')
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(0.9)
            pico_oled_pixels = page.evaluate("""() => {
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
            assert pico_oled_pixels > 20, f"Pico MicroPython OLED rendered too few pixels: {pico_oled_pixels}"
            pico_status = page.locator('[data-testid="statusbar"]').inner_text()
            assert "0 err" in pico_status, f"Expected 0 ERC errors on pico-micropython-hub, got: {pico_status}"
            shot_pico = os.path.join(ARTIFACT_DIR, "e2e_v3_pico.png")
            page.screenshot(path=shot_pico)

            # 9. Test Template Gallery search filter + capture multi-mcu-lora and analog-555-astable visual builds
            page.click('[data-testid="btn-templates"]')
            page.wait_for_selector('[data-testid="template-gallery-modal"]')
            page.fill('[data-testid="tpl-search"]', "LoRa")
            time.sleep(0.05)
            page.wait_for_selector('[data-testid="tpl-load-multi-mcu-lora"]', state="visible")
            page.click('[data-testid="tpl-load-multi-mcu-lora"]')
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(0.6)
            page.click('[data-testid="tab-bus"]')
            time.sleep(0.15)
            shot_lora = os.path.join(ARTIFACT_DIR, "e2e_v4_lora.png")
            page.screenshot(path=shot_lora)

            page.click('[data-testid="btn-templates"]')
            page.wait_for_selector('[data-testid="template-gallery-modal"]')
            page.click('[data-testid="tpl-load-analog-555-astable"]')
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(0.5)
            page.click('[data-testid="tab-scope"]')
            time.sleep(0.2)
            shot_555 = os.path.join(ARTIFACT_DIR, "e2e_v4_555.png")
            page.screenshot(path=shot_555)

            # Switch to esp32-weather-station for compact laptop check
            page.click('[data-testid="btn-templates"]')
            page.wait_for_selector('[data-testid="template-gallery-modal"]')
            page.click('[data-testid="tpl-load-esp32-weather-station"]')

            # 10. Test compact 1024x768 laptop viewport + single-row TopBar height
            page.set_viewport_size({"width": 1024, "height": 768})
            page.click('[data-testid="btn-sim-run"]')
            time.sleep(0.4)
            topbar_h_1024 = page.locator('[data-testid="topbar"]').bounding_box()["height"]
            assert topbar_h_1024 <= 52, f"TopBar wrapped/too tall at 1024x768: {topbar_h_1024}px"
            lang_box = page.locator('[data-testid="btn-lang-toggle"]').bounding_box()
            assert lang_box is not None and (lang_box["x"] + lang_box["width"]) <= 1024, (
                f"Rightmost TopBar button clipped past 1024px viewport: {lang_box}"
            )
            page.click('[data-testid="tab-scope"]')
            time.sleep(0.25)
            shot_laptop = os.path.join(ARTIFACT_DIR, "e2e_v3_laptop_1024.png")
            page.screenshot(path=shot_laptop)

            browser.close()

        assert len(external_urls) == 0, f"Forbidden external URLs requested (MEB violation): {external_urls}"
        assert len(bad_responses) == 0, f"HTTP errors detected: {bad_responses}"
        assert len(page_errors) == 0, f"Uncaught page errors: {page_errors}"
        assert len(console_errors) == 0, f"Console errors detected: {console_errors}"
        print(
            f"E2E_OK oled_lit_pixels={oled_has_pixels} pico_oled={pico_oled_pixels} "
            f"topbar_h_1440={topbar_h_1440:.1f} topbar_h_1024={topbar_h_1024:.1f} "
            f"screenshots=[{shot_desktop}, {shot_pico}, {shot_lora}, {shot_555}, {shot_laptop}]"
        )
    finally:
        httpd.shutdown()

if __name__ == "__main__":
    main()
