"""Verify the deployed workspace using a fresh public sign-in session."""
import os
import re
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def verify(browser, origin):
    local = urlsplit(origin).hostname in ("localhost", "127.0.0.1")
    context = browser.new_context(ignore_https_errors=local, viewport={"width": 1440, "height": 900})
    page = context.new_page()
    page.set_default_timeout(20000)
    page.goto(origin + "/concepts/?view=folio&lang=zh-CN&screen=tasks&status=pending#mail")
    page.get_by_role("button", name="Enter demo").click()
    nav = page.get_by_role("navigation", name="主导航")
    avatar = page.get_by_label("账户菜单", exact=True)
    logout = page.get_by_role("button", name="退出登录", exact=True)
    logouts = []
    page.on("request", lambda req: logouts.append(req.method) if urlsplit(req.url).path == "/logout" else None)

    def check_screen(screen):
        expect(nav.locator("[aria-current=page]")).to_have_attribute("data-open-" + screen, "true")
        expect(page.locator(".lx-shell")).to_have_class(re.compile(r"\blx-queue\b"))
        expect(page.locator(".lx-gallery, .lx-compare-designs")).to_have_count(0)
        expect(avatar).to_be_visible()
        expect(logout).to_be_hidden()
        query = parse_qs(urlsplit(page.url).query)
        assert query["view"] == ["queue"] and "compare" not in query
        return query

    assert check_screen("tasks")["status"] == ["pending"]
    for path, screen in (("?compare=1&lang=zh-CN", "home"), ("?view=flow&screen=room&lang=zh-CN#plan", "room")):
        page.goto(origin + "/concepts/" + path)
        check_screen(screen)
        assert urlsplit(page.url).fragment == urlsplit(path).fragment
        page.reload()
        check_screen(screen)

    for language, account, name in (("es", "Menú de cuenta", "Cerrar sesión"), ("en", "Account menu", "Sign out"),
                                    ("zh-TW", "帳戶選單", "登出"), ("zh-CN", "账户菜单", "退出登录")):
        page.goto(origin + "/concepts/?view=queue&lang=" + language)
        profile = page.get_by_label(account, exact=True)
        sign_out = page.get_by_role("button", name=name, exact=True)
        for width in (1440, 390, 381, 320):
            page.set_viewport_size({"width": width, "height": 850})
            expect(profile).to_be_visible()
            expect(sign_out).to_be_hidden()
            profile.click()
            expect(sign_out).to_be_visible()
            button, trigger, brand, tools = [element.bounding_box() for element in (
                sign_out, profile, page.locator(".lx-logo-button"), page.locator(".lx-top-tools"))]
            assert brand["x"] + brand["width"] <= tools["x"] + 1
            assert tools["x"] <= trigger["x"] and trigger["x"] + trigger["width"] <= width
            assert 0 <= button["x"] and button["x"] + button["width"] <= width
            assert button["y"] >= trigger["y"] + trigger["height"]
            profile.click()
            expect(sign_out).to_be_hidden()

    avatar.focus()
    avatar.press("Enter")
    page.keyboard.press("Tab")
    expect(logout).to_be_focused()
    page.keyboard.press("Escape")
    expect(avatar).to_be_focused()
    expect(logout).to_be_hidden()
    avatar.click()
    page.locator("main h1").first.click()
    expect(logout).to_be_hidden()

    page.set_viewport_size({"width": 1280, "height": 850})
    for screen in ("home", "projects", "tasks", "room", "needs", "suppliers", "quotes", "dashboard", "logs"):
        nav.locator("[data-open-" + screen + "]").click()
        check_screen(screen)
        expect(page.locator("main h1").first).to_be_visible()
    page.go_back()
    check_screen("dashboard")
    page.go_forward()
    check_screen("logs")

    avatar.click()
    assert logouts == []
    with page.expect_response(lambda r: urlsplit(r.url).path == "/logout") as exiting:
        logout.click()
    assert exiting.value.request.method == "POST" and exiting.value.status == 303
    assert logouts == ["POST"]
    expect(page.get_by_role("button", name="Enter demo")).to_be_visible()
    assert context.request.get(origin + "/api/ui-demo?catalog=1").status == 401
    page.go_back(wait_until="domcontentloaded")
    expect(page.get_by_role("button", name="Enter demo")).to_be_visible()
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")) as browser:
            verify(browser, sys.argv[1].rstrip("/"))
    print("Verified navigation, the four-language avatar menu and session expiry after sign-out.")
