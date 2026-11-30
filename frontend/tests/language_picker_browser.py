"""Run with Python Playwright and a local frontend: python language_picker_browser.py http://localhost:3000"""
import sys

from playwright.sync_api import expect, sync_playwright


LABELS = {"en": "English", "zh-CN": "简体中文", "zh-TW": "繁體中文", "es": "Español"}


def centered_text(element, axis):
    box = element.evaluate("""node => {
        const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
        const range = new Range();
        range.selectNodeContents(text);
        const label = range.getBoundingClientRect(), row = node.getBoundingClientRect();
        return {width: label.width, left: label.left - row.left, right: row.right - label.right,
                center: (row.left + row.right) / 2};
    }""")
    assert box["width"] > 0 and min(box["left"], box["right"]) > 0, box
    assert abs(box["left"] - box["right"]) <= 0.1, box
    assert abs(box["center"] - axis) <= 0.1, box


def verify_picker(page):
    trigger = page.get_by_role("combobox", name="Language", exact=True)
    menu = page.get_by_role("listbox", name="Language", exact=True)
    for width in (1280, 390):
        page.set_viewport_size({"width": width, "height": 800})
        for locale, label in LABELS.items():
            trigger.click()
            menu.get_by_role("option", name=label, exact=True).click()
            expect(page.locator("html")).to_have_attribute("lang", locale)
            expect(trigger).to_have_text(label)
            trigger.click()
            expect(menu.get_by_role("option", selected=True)).to_have_text(label)
            expect(menu.get_by_role("option")).to_have_count(len(LABELS))
            box = trigger.bounding_box()
            axis = box["x"] + box["width"] / 2
            centered_text(trigger, axis)
            for option in menu.get_by_role("option").all():
                centered_text(option, axis)
            page.keyboard.press("Escape")
            expect(menu).to_be_hidden()
        trigger.focus()
        page.keyboard.press("Space")
        page.keyboard.press("Home")
        page.keyboard.press("ArrowDown")
        page.keyboard.press("Enter")
        expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
        trigger.click()
        page.keyboard.press("End")
        page.keyboard.press("Escape")
        expect(trigger).to_have_text(LABELS["zh-CN"])
        trigger.click()
        page.mouse.click(1, 1)
        expect(menu).to_be_hidden()


def verify_touch(page):
    page.get_by_role("combobox", name="Language").tap()
    page.get_by_role("option", name=LABELS["es"]).tap()
    expect(page.locator("html")).to_have_attribute("lang", "es")


if __name__ == "__main__":
    origin = sys.argv[1].rstrip("/")
    with sync_playwright() as playwright:
        for engine in (playwright.chromium, playwright.firefox, playwright.webkit):
            with engine.launch() as browser:
                tab = browser.new_page()
                tab.goto(origin + "/concepts/?compare=1&lang=zh-CN")
                verify_picker(tab)
                if engine.name != "firefox":
                    mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
                    mobile.goto(origin + "/concepts/?compare=1&lang=zh-CN")
                    verify_touch(mobile)
                print(engine.name, "passed")
