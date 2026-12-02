"""Exercise the inquiry-to-quotation tour from its share link and the sales workspace."""
import argparse
import json
import os
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import TimeoutError as BrowserTimeout, expect, sync_playwright


COPY = json.loads((Path(__file__).resolve().parents[2] / "shared/tour-scenario-one.json").read_text(encoding="utf-8"))
NAMES = {"en": "English", "zh-CN": "简体中文", "zh-TW": "繁體中文", "es": "Español"}
MEDIA = "/media/scenario-1/"
WORKSPACE = "/concepts/?view=queue&lang=en"


def verify_chapter(page, locale):
    content = COPY[locale]
    expect(page.get_by_role("heading", level=1)).to_have_text(content["title"])
    chapter = page.locator("article.tour-scenario-story")
    expect(chapter.get_by_role("heading", level=2)).to_have_text([
        content["introHeading"], content["stepsHeading"], content["benefitsHeading"], content["videoHeading"]
    ])
    expect(chapter.locator("header p")).to_have_text(content["introduction"])
    expect(chapter.locator("ol > li > p")).to_have_text([step["text"] for step in content["steps"]])
    conditional = next(step for step in content["steps"] if "followUp" in step)
    expect(chapter.locator("ol li ul > li")).to_have_text(conditional["followUp"])
    expect(chapter.locator("ul.tour-scenario-benefits > li")).to_have_text(content["benefits"])
    expect(chapter.locator("video")).to_have_attribute("src", re.compile(re.escape(MEDIA + "inquiry-to-quote.mp4") + "$"))
    assert urlsplit(page.url).fragment == "scene-1"


def verify_playback_and_languages(page):
    verify_chapter(page, "en")
    video = page.locator("article video")
    page.get_by_role("button", name=COPY["en"]["videoHeading"], exact=True).click()
    page.wait_for_function("document.querySelector('article video').currentTime > 0.1", timeout=45000)
    assert video.evaluate("v => v.controls && v.videoWidth === 1324 && Math.abs(v.duration - 168.35) < 0.15")
    video.evaluate("v => { v.pause(); v.currentTime = 90; }")
    page.wait_for_function("!document.querySelector('article video').seeking", timeout=45000)
    for locale, name in NAMES.items():
        if locale != "en":
            page.get_by_role("combobox", name="Language", exact=True).click()
            page.get_by_role("option", name=name, exact=True).click()
        verify_chapter(page, locale)
        assert parse_qs(urlsplit(page.url).query).get("lang", ["en"]) == [locale]
        try:
            page.wait_for_function("""lang => {
                const active = Array.from(document.querySelector('article video').textTracks)
                    .filter(track => track.mode === 'showing');
                return active.length === 1 && active[0].language === lang &&
                    active[0].cues?.length === 18 && active[0].activeCues?.length > 0;
            }""", arg=locale, timeout=10000)
        except BrowserTimeout as error:
            tracks = video.evaluate("v => Array.from(v.textTracks, t => [t.language, t.mode, t.cues?.length, t.activeCues?.length])")
            raise AssertionError(f"Expected active {locale} subtitles at 90 seconds, got {tracks}") from error
        assert video.evaluate("v => v.paused && Math.abs(v.currentTime - 90) < 0.1")


def verify_standalone(browser, share_url):
    url = urlsplit(share_url)
    with browser.new_context(viewport={"width": 1280, "height": 840}) as context:
        private_requests = []

        def block_platform(route):
            path = urlsplit(route.request.url).path
            share_path = url.path.rstrip("/")
            if share_path and (path.rstrip("/") == share_path or path.startswith(share_path + "/")):
                route.continue_()
                return
            private_requests.append(path)
            route.abort()

        for path in ("api/**", "concepts/**", "login*", "operator-login*", "logout*"):
            context.route("**/" + path, block_platform)
        page = context.new_page()
        page.goto(share_url.split("?")[0].split("#")[0] + "?lang=en#scene-1", wait_until="domcontentloaded")
        verify_playback_and_languages(page)
        expect(page.locator("[data-video-back]")).to_have_count(0)
        page.set_viewport_size({"width": 390, "height": 844})
        page.reload(wait_until="domcontentloaded")
        verify_chapter(page, "es")
        expect(page.locator("main select")).to_have_value("1")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not private_requests, private_requests
        assert not context.cookies(), "The standalone tour set a cookie."
        media_base = page.locator("article video").evaluate("v => new URL('.', v.src).href")
        for name, mime in (("poster.jpg", "image/jpeg"), ("es.vtt", "text/vtt"), ("inquiry-to-quote.mp4", "video/mp4")):
            response = context.request.get(media_base + name, headers={"Range": "bytes=0-63"})
            assert response.status == 206 and len(response.body()) == 64, (name, response.status)
            assert response.headers["content-type"].split(";")[0] == mime


def verify_workspace(browser, origin):
    with browser.new_context(viewport={"width": 1280, "height": 840}) as context:
        page = context.new_page()
        page.goto(origin + WORKSPACE, wait_until="domcontentloaded")
        if urlsplit(page.url).path == "/login":
            page.get_by_role("button", name="Enter demo").click()
        page.locator("nav [data-open-video]").click()
        page.locator('nav a[href="#scene-1"]').first.click()
        verify_playback_and_languages(page)
        page.goto(origin + "/concepts/?view=queue&demo=video&lang=zh-CN#scene-1", wait_until="domcontentloaded")
        verify_chapter(page, "zh-CN")
        page.locator("[data-video-back]").click()
        expect(page.locator("article video")).to_have_count(0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    parser.add_argument("--share-url", help="Absolute link to the separately hosted tour")
    parser.add_argument("--standalone-only", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")
        with pw.chromium.launch(executable_path=executable) as browser:
            origin = args.origin.rstrip("/")
            verify_standalone(browser, args.share_url or origin + "/product-tour/")
            print("Standalone share link, four subtitle tracks, playback and seeking verified.", flush=True)
            if not args.standalone_only:
                verify_workspace(browser, origin)
                print("Workspace entry, deep link, language switching and return verified.", flush=True)
