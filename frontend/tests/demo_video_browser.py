"""Verify the supplied media and the return path without submitting a purchase request."""
import os
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def verify(browser, origin):
    local = urlsplit(origin).hostname in ("localhost", "127.0.0.1")
    with browser.new_context(ignore_https_errors=local, viewport={"width": 1360, "height": 900}) as guest:
        page = guest.new_page()
        private_requests = []
        page.on("request", lambda req: private_requests.append(req.url) if "/api/" in req.url else None)
        page.goto(origin + "/concepts/demo?lang=zh-CN")
        expect(page.get_by_role("heading", name="产品导览", level=1)).to_be_visible()
        expect(page.locator("[data-tour-module]")).to_have_count(9)
        expect(page.locator("header").first).to_contain_text("AI Sale Agent")
        expect(page.locator("[data-open-home], [data-video-back]")).to_have_count(0)
        for code, language, title in (("en","English","Product Tour"), ("zh-TW","繁體中文","產品導覽"),
                                      ("es","Español","Visita al producto"), ("zh-CN","简体中文","产品导览")):
            page.get_by_role("combobox", name="Language").click()
            page.get_by_role("option", name=language, exact=True).click()
            expect(page.get_by_role("heading", name=title, level=1)).to_be_visible()
        page.get_by_role("button", name="展开全部").click()
        expect(page.locator("dt", has_text="对管理员的帮助")).to_have_count(9)
        expect(page.locator("dt", has_text="对销售的帮助")).to_have_count(9)
        assert not private_requests
        assert not guest.cookies()
    with browser.new_context(ignore_https_errors=local, viewport={"width": 1440, "height": 900}) as context:
        page = context.new_page()
        base = origin + "/concepts/?view=queue&lang=zh-CN"
        page.goto(base + "&screen=needs")
        if urlsplit(page.url).path == "/login":
            page.get_by_role("button", name="Enter demo").click()
        draft = page.locator('[data-needs-text="email"]')
        draft.fill("Please quote two prep tables.")
        previous_url = page.url
        entry = page.locator("nav [data-open-logs] + [data-open-video]")
        expect(entry).to_have_text("产品导览")
        entry.click()
        video = page.locator("main video")
        back = page.get_by_role("button", name="返回上一页")
        expect(entry).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("heading", name="产品导览", level=1)).to_be_visible()
        expect(video).to_be_visible()
        expect(draft).to_be_hidden()
        for width, height in ((1440, 900), (390, 844), (320, 568), (844, 390)):
            page.set_viewport_size({"width": width, "height": height})
            expect(back).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert video.bounding_box()["width"] > 100
        assert video.evaluate("v => v.paused && !v.autoplay && v.currentTime === 0")
        first_bytes = context.request.get(origin + "/media/sales-demo.mp4", headers={"Range": "bytes=0-63"})
        assert first_bytes.status == 206 and len(first_bytes.body()) == 64
        assert first_bytes.headers["content-type"].split(";")[0] == "video/mp4"
        page.get_by_role("button", name="播放总览", exact=False).click()
        page.wait_for_function("() => document.querySelector('video').currentTime > 0.2", timeout=45000)
        assert video.evaluate("v => v.controls && !v.paused && Math.abs(v.duration - 25.1) < 0.15")
        video.evaluate("v => { window.playedDemo = v; v.currentTime = 12; }")
        page.wait_for_function("() => !window.playedDemo.seeking && window.playedDemo.currentTime > 12", timeout=45000)
        back.click()
        expect(draft).to_have_value("Please quote two prep tables.")
        assert page.url == previous_url
        assert page.evaluate("!window.playedDemo.isConnected && window.playedDemo.paused")
        page.go_forward()
        expect(back).to_be_visible()
        assert video.evaluate("v => v.paused && v.currentTime === 0")
        page.go_back()
        expect(draft).to_be_visible()

        page.goto(base + "&demo=video")
        page.reload()
        expect(back).to_be_visible()
        back.click()
        expect(page.locator('nav [data-open-home]')).to_have_attribute("aria-current", "page")
        expect(video).to_have_count(0)


if __name__ == "__main__":
    with sync_playwright() as pw, pw.chromium.launch(executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")) as browser:
        verify(browser, sys.argv[1].rstrip("/"))
    print("Verified demo video playback, range seeking, responsive centering and return to the previous draft.")
