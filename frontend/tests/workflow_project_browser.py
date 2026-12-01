"""Exercise project selection against a local demo backend with a built frontend."""
import argparse
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def query(url, key):
    return parse_qs(urlsplit(url).query).get(key, [None])[0]


def verify_workflows(browser, origin):
    base = origin.rstrip("/") + "/concepts/?view=queue&lang=en"
    with browser.new_context() as tab:
        page = tab.new_page()
        page.goto(base)
        page.locator("nav [data-open-needs]").click()
        picker = page.locator("dialog[data-project-picker]")
        email = page.locator('[data-needs-text="email"]')
        next_button = page.locator("[data-order-next]")
        back_button = page.locator("[data-step-back]")
        email.fill("Please quote 2 MET-WTH-2430 tables.")
        expect(back_button).to_have_count(0)
        next_button.click()
        expect(picker).to_be_visible()
        expect(picker.locator("select")).to_have_value("")
        page.keyboard.press("Escape")
        expect(email).to_have_value("Please quote 2 MET-WTH-2430 tables.")

        page.locator("nav [data-open-room]").click()
        page.locator('[data-room="diner"]').click()
        page.locator(".lx-start-layout").click()
        expect(picker).to_be_visible()
        picker.locator("[data-project-select]").select_option("P-2402")
        picker.locator("[data-project-continue]").click()
        layout = page.locator(".lx-editor-grid")
        expect(layout).to_be_visible()
        assert query(page.url, "project") == "P-2402"
        expect(back_button).to_have_count(0)

        page.go_back()
        expect(page.locator('[data-room="diner"]')).to_have_attribute("aria-pressed", "true")
        expect(back_button).to_have_count(0)
        page.locator('[data-room-step="2"]').click()
        expect(layout).to_be_visible()
        expect(picker).to_have_count(0)
        assert query(page.url, "project") == "P-2402"

        page.locator("[data-room-quote]").click()
        expect(page.locator('[data-room-step="3"]')).to_have_attribute("aria-current", "step")
        expect(back_button).to_have_count(0)
        next_button.click()
        expect(page.locator('[data-room-step="4"]')).to_have_attribute("aria-current", "step")
        expect(back_button).to_have_count(0)
        page.locator('[data-room-step="2"]').click()
        expect(layout).to_be_visible()

        page.locator("nav [data-open-home]").click()
        page.reload()
        page.locator("nav [data-open-room]").click()
        expect(page.locator(".lx-room-head")).to_be_visible()
        assert query(page.url, "project") is None
        expect(page.locator(".lx-room-title .lx-project-link")).to_have_count(0)
        page.locator(".lx-start-layout").click()
        expect(picker.locator("select")).to_have_value("")
        expect(picker.locator("[data-project-new]")).to_be_visible()
        page.keyboard.press("Escape")
        page.goto(base+"&screen=room&project=P-2402&step=setup")
        expect(page.locator(".lx-room-title .lx-project-link")).to_have_text("Northline Hotel")
        page.goto(base+"&screen=room&step=setup")
        page.locator(".lx-start-layout").click()
        expect(picker.locator("select")).to_have_value("")
        page.keyboard.press("Escape")
        page.locator("nav [data-open-needs]").click()
        expect(page.locator("[data-current-project]")).to_have_attribute("data-current-project", "P-2402")
        expect(back_button).to_have_count(0)
        email.fill("Please quote 2 MET-WTH-2430 tables.")
        page.locator(".so-file-under summary").click()
        page.locator("[data-needs-subject]").fill("Kitchen renovation")
        pattern = "**/api/ui-demo?action=import"
        page.route(pattern, lambda route: route.fulfill(status=503, json={"error": "Try again"}), times=1)
        next_button.click()
        expect(page.locator(".so-workflow [role=alert]")).to_have_text("Try again")
        expect(picker).to_have_count(0)
        imports = []
        page.on("request", lambda req: imports.append(req.post_data_json) if query(req.url, "action") == "import" else None)
        with page.expect_response(lambda res: query(res.url, "action") == "import") as saved:
            next_button.evaluate("button => { button.click(); button.click(); }")
        assert saved.value.ok and saved.value.json()["project"] == "P-2402"
        expect(page.locator(".so-recognition")).to_be_visible()
        expect(back_button).to_have_count(0)
        assert len(imports) == 1 and imports[0]["project"] == "P-2402"

        request_title = page.get_by_role("heading", level=1, name="Purchase Request", exact=True)
        expect(request_title).to_be_visible()
        page.locator("[data-add-all]").click(timeout=22000)
        for step in (2, 3, 4):
            next_button.click(timeout=45000)
            expect(page.locator("[data-order-step][aria-current=step]")).to_have_attribute("data-order-step", str(step))
            if step < 4:
                expect(request_title).to_be_visible()
        quote_title = page.get_by_role("heading", level=1, name="Kitchen renovation", exact=True)
        expect(quote_title).to_be_visible()
        expect(request_title).to_have_count(0)
        expect(page.locator("nav [data-open-quotes]")).to_have_attribute("aria-current", "page")
        page.reload()
        expect(quote_title).to_be_visible()
        expect(request_title).to_have_count(0)
        page.locator('[data-order-step="3"]').click()
        expect(request_title).to_be_visible()
        expect(page.locator("nav [data-open-needs]")).to_have_attribute("aria-current", "page")

        page.locator("nav [data-open-projects]").click()
        page.locator('[data-project-id="P-2401"]').click()
        expect(back_button).to_be_visible()
        page.locator("[data-project-overview]").get_by_role("button", name="Room Studio").click()
        page.locator(".lx-start-layout").click()
        expect(layout).to_be_visible()
        assert query(page.url, "project") == "P-2401"
        page.locator("nav [data-open-needs]").click()
        expect(page.locator("[data-current-project]")).to_have_attribute("data-current-project", "P-2401")
        page.goto(base + "&screen=room&project=missing-project")
        page.locator(".lx-start-layout").click()
        expect(picker).to_be_visible()
        expect(picker.locator("select")).to_have_value("")

    with browser.new_context() as tab:
        page = tab.new_page()
        page.goto(base + "&screen=needs")
        page.locator('[data-needs-text="email"]').fill("Please quote 1 MET-WTH-2430.")
        page.locator("[data-order-next]").click()
        picker = page.locator("dialog[data-project-picker]")
        picker.locator("[data-project-new]").click()
        picker.locator("[data-project-name]").fill("Kitchen addition")
        with page.expect_response(lambda res: query(res.url, "action") == "import") as saved:
            picker.locator("[data-project-continue]").click()
        assert saved.value.ok
        project = saved.value.json()["project"]
        expect(page.locator(".so-recognition")).to_be_visible()
        page.go_back()
        expect(page.locator("[data-current-project]")).to_have_attribute("data-current-project", project)
        page.locator("nav [data-open-room]").click()
        page.locator(".lx-start-layout").click()
        expect(page.locator(".lx-editor-grid")).to_be_visible()
        assert query(page.url, "project") == project


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", help="Local demo backend, e.g. http://127.0.0.1:5000")
    parser.add_argument("--browser-path", help="Optional Chromium executable")
    options = parser.parse_args()
    with sync_playwright() as pw, pw.chromium.launch(executable_path=options.browser_path) as browser:
        verify_workflows(browser, options.origin)
        print("Room Studio and Purchase Request project flows passed.")
