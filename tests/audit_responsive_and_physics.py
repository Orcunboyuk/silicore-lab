import functools
import http.server
import os
import socketserver
import sys
import threading
import time
from playwright.sync_api import sync_playwright

DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dist"))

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

VIEWPORTS = [
    ("mobile-iphone", 375, 812, True),
    ("mobile-android", 412, 915, True),
    ("tablet-portrait", 768, 1024, True),
    ("tablet-landscape", 1024, 768, False),
    ("desktop-hd", 1440, 900, False),
]

def check_no_overflow(page, label, vw):
    metrics = page.evaluate("""() => {
        const docSw = document.documentElement.scrollWidth;
        const winW = window.innerWidth;
        const bar = document.querySelector('[data-testid="topbar"]');
        const barRect = bar ? bar.getBoundingClientRect() : null;
        const barSw = bar ? bar.scrollWidth : 0;
        const status = document.querySelector('[data-testid="statusbar"]');
        const statusSw = status ? status.scrollWidth : 0;
        return {
            docSw,
            winW,
            barH: barRect ? barRect.height : 0,
            barSw,
            statusSw,
        };
    }""")
    assert metrics["docSw"] <= metrics["winW"] + 1, (
        f"[{label}] Document horizontal overflow: scrollWidth={metrics['docSw']} > innerWidth={metrics['winW']}"
    )
    assert metrics["barSw"] <= metrics["winW"] + 2, (
        f"[{label}] TopBar horizontal overflow: scrollWidth={metrics['barSw']} > innerWidth={metrics['winW']}"
    )
    assert metrics["barH"] <= 52, f"[{label}] TopBar wrapped/too tall: {metrics['barH']}px"
    assert metrics["statusSw"] <= metrics["winW"] + 2, (
        f"[{label}] StatusBar horizontal overflow: scrollWidth={metrics['statusSw']} > innerWidth={metrics['winW']}"
    )
    return metrics

def main():
    httpd, port = start_server()
    base_url = f"http://127.0.0.1:{port}/"
    console_errors = []
    page_errors = []
    external_urls = []
    bad_responses = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            for name, vw, vh, expect_mobile_nav in VIEWPORTS:
                context = browser.new_context(viewport={"width": vw, "height": vh})
                page = context.new_page()
                page.on("console", lambda m: console_errors.append(f"[{name}] {m.text}") if m.type == "error" else None)
                page.on("pageerror", lambda e: page_errors.append(f"[{name}] {e}"))
                page.on("request", lambda r: external_urls.append(f"[{name}] {r.url}") if not (r.url.startswith("http://127.0.0.1") or r.url.startswith("data:") or r.url.startswith("blob:")) else None)
                page.on("response", lambda r: bad_responses.append(f"[{name}] {r.status} {r.url}") if r.status >= 400 else None)

                page.goto(base_url, wait_until="networkidle")
                page.wait_for_selector('[data-testid="silicore-app"]')
                page.wait_for_selector('[data-testid="topbar"]')
                time.sleep(0.25)

                m = check_no_overflow(page, f"{name}:initial", vw)

                # Start simulation on every viewport
                page.click('[data-testid="btn-sim-run"]')
                time.sleep(0.5)

                if expect_mobile_nav:
                    nav = page.locator('[data-testid="mobile-nav"]')
                    assert nav.is_visible(), f"[{name}] Expected mobile bottom nav to be visible"
                    # Switch through all 4 mobile views and verify zero overflow + visible content
                    for tab_id, content_sel in [
                        ("mobile-tab-parts", ".wb-catalog-list"),
                        ("mobile-tab-code", '[data-testid="code-editor-host"]'),
                        ("mobile-tab-instruments", '[data-testid="tab-power"]'),
                        ("mobile-tab-canvas", '[data-testid="workbench-svg"]'),
                    ]:
                        page.click(f'[data-testid="{tab_id}"]')
                        time.sleep(0.15)
                        assert page.locator(content_sel).is_visible(), f"[{name}] {content_sel} not visible after clicking {tab_id}"
                        check_no_overflow(page, f"{name}:{tab_id}", vw)

                    # Verify Power & ERC rail load meter renders cleanly on mobile
                    page.click('[data-testid="mobile-tab-instruments"]')
                    time.sleep(0.1)
                    page.click('[data-testid="tab-power"]')
                    time.sleep(0.15)
                    assert page.locator('[data-testid="power-rail-meter"]').is_visible(), f"[{name}] Power rail meter not visible"
                    check_no_overflow(page, f"{name}:power-erc", vw)

                    # Verify touch-action: none on SVG canvas + adding a non-MCU part switches to canvas & shows touch action pill
                    page.click('[data-testid="mobile-tab-parts"]')
                    time.sleep(0.12)
                    page.locator('.wb-catalog-item', has_text='LED').first.click()
                    time.sleep(0.15)
                    assert page.locator('[data-testid="workbench-svg"]').is_visible(), f"[{name}] Expected auto-switch to canvas after adding part"
                    touch_action = page.eval_on_selector('[data-testid="workbench-svg"]', 'el => getComputedStyle(el).touchAction')
                    assert touch_action == 'none', f"[{name}] Expected SVG touch-action: none, got {touch_action}"
                    assert page.locator('[data-testid="canvas-selection-actions"]').is_visible(), f"[{name}] Expected touch selection action pill"
                    page.click('[data-testid="btn-canvas-rotate"]')
                    page.click('[data-testid="btn-canvas-delete"]')
                    time.sleep(0.1)
                    check_no_overflow(page, f"{name}:mobile-add-edit-delete", vw)
                else:
                    # Tablet landscape & Desktop: both canvas and right dock visible side by side
                    canvas_box = page.locator('[data-testid="workbench-svg"]').bounding_box()
                    assert canvas_box and canvas_box["width"] >= 300, f"[{name}] Canvas too narrow: {canvas_box}"
                    page.click('[data-testid="tab-power"]')
                    time.sleep(0.15)
                    assert page.locator('[data-testid="power-rail-meter"]').is_visible(), f"[{name}] Power rail meter not visible"
                    check_no_overflow(page, f"{name}:power-erc", vw)

                print(f"PASS {name} ({vw}x{vh}): docSw={m['docSw']} barSw={m['barSw']} barH={m['barH']:.0f}px")
                context.close()
            browser.close()
    finally:
        httpd.shutdown()

    assert not console_errors, f"Console errors: {console_errors}"
    assert not page_errors, f"Page errors: {page_errors}"
    assert not external_urls, f"External CDN requests (MEB violation): {external_urls}"
    assert not bad_responses, f"HTTP >=400 responses: {bad_responses}"
    print("RESPONSIVE_AUDIT_OK: 5/5 viewports passed with 0 overflow, 0 errors, 0 external CDNs")

if __name__ == "__main__":
    main()
