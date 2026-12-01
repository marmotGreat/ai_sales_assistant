"""Verify the supplied media and the return path without submitting a purchase request."""
import os
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def verify(browser, origin):
    local = urlsplit(origin).hostname in ("localhost", "127.0.0.1")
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
        expect(entry).to_have_text("演示视频")
        # Reserve the player space even when a slow or unavailable cover cannot size it.
        page.route("**/media/sales-demo.jpg", lambda route: route.abort(), times=1)
        entry.click()
        video = page.locator("main video")
        back = page.get_by_role("button", name="返回上一页")
        expect(entry).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("heading", name="演示视频", level=1)).to_be_visible()
        expect(video).to_be_visible()
        expect(draft).to_be_hidden()
        for width, height in ((1440, 900), (390, 844), (320, 568), (844, 390)):
            page.set_viewport_size({"width": width, "height": height})
            expect(back).to_be_in_viewport()
            frame, stage = video.bounding_box(), page.locator(".lx-demo-stage").bounding_box()
            assert abs(frame["x"] + frame["width"] / 2 - width / 2) <= 2
            assert abs(frame["y"] + frame["height"] / 2 - stage["y"] - stage["height"] / 2) <= 2
            assert abs(frame["width"] / frame["height"] - 1324 / 720) < .02
        assert video.evaluate("v => v.paused && !v.autoplay && v.currentTime === 0")
        first_bytes = context.request.get(origin + "/media/sales-demo.mp4", headers={"Range": "bytes=0-63"})
        assert first_bytes.status == 206 and len(first_bytes.body()) == 64
        assert first_bytes.headers["content-type"].split(";")[0] == "video/mp4"
        page.get_by_role("button", name="播放演示视频").click()
        page.wait_for_function("() => document.querySelector('video').currentTime > 0.2", timeout=45000)
        assert video.evaluate("v => v.controls && !v.paused && Math.abs(v.duration - 268.82) < 0.15")
        video.evaluate("v => { window.playedDemo = v; v.currentTime = 120; }")
        page.wait_for_function("() => !window.playedDemo.seeking && window.playedDemo.currentTime > 120", timeout=45000)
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
