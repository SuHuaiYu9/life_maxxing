#!/usr/bin/env python3
"""Headless-browser smoke test for every page (or one tool).

  python3 tests/smoke.py            # home, 404, and every tool not killed
  python3 tests/smoke.py <slug>     # one tool

Serves ./public at http://toolshed.test (not localhost, so analytics really send),
captures every /ingest/e request, and checks on a phone-sized viewport:
  - no console errors or page errors
  - $pageview sent with first-touch source from utm tags, and utm tags removed from the URL
  - title, meta description, canonical, h1
  - the Pro fake door: pay_click, email validation, email_submitted with $set.email
  - the feedback form: feedback event
  - the tool's own happy path from tests/tools/<slug>.json, ending in tool_used
Screenshots go to tests/artifacts/.

tests/tools/<slug>.json format:
  {"steps": [{"fill": "#total", "value": "120"}, {"select": "#unit", "value": "kg"},
             {"click": "button[type=submit]"},
             {"expect_text": "#result-value", "contains": "30"}]}
"""
import json
import mimetypes
import os
import sys

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")
ART = os.path.join(ROOT, "tests", "artifacts")
BASE = "http://toolshed.test"
MAX_PAGE_BYTES = 150 * 1024

failures = []


def fail(page_name, msg):
    failures.append(f"{page_name}: {msg}")
    print(f"  FAIL {msg}")


def ok(msg):
    print(f"  ok   {msg}")


def serve_file(route, path):
    if os.path.isdir(path):
        path = os.path.join(path, "index.html")
    if not os.path.isfile(path):
        with open(os.path.join(PUBLIC, "404.html"), "rb") as f:
            return route.fulfill(status=404, body=f.read(), content_type="text/html")
    ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
    if path.endswith(".js"):
        ctype = "text/javascript"
    with open(path, "rb") as f:
        route.fulfill(status=200, body=f.read(), content_type=ctype)


def launch(p):
    try:
        return p.chromium.launch()
    except Exception:
        return p.chromium.launch(executable_path="/usr/bin/google-chrome")


def check_page(browser, slug, path, is_tool):
    print(f"\n{path}")
    events, errors = [], []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()

    def router(route):
        url = route.request.url
        rel = url[len(BASE):].split("?")[0].split("#")[0]
        if rel == "/ingest/e":
            try:
                events.append(json.loads(route.request.post_data or "{}"))
            except json.JSONDecodeError:
                fail(path, "analytics body was not JSON")
            return route.fulfill(status=204, body="")
        if rel == "/shared/config.js":
            cfg = {"name": "Test", "domain": "toolshed.test", "posthogKey": "phc_test_key"}
            return route.fulfill(status=200, body=f"window.SITE_CONFIG = {json.dumps(cfg)};", content_type="text/javascript")
        if url.startswith(BASE):
            return serve_file(route, os.path.join(PUBLIC, rel.lstrip("/")))
        errors.append(f"external request blocked: {url}")
        return route.abort()

    page.route("**/*", router)
    expect_404 = not is_tool and path != "/"

    def on_console(m):
        if m.type != "error":
            return
        if expect_404 and "status of 404" in m.text:
            return
        errors.append(f"console {m.type}: {m.text}")

    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append(f"page error: {e}"))

    def names():
        return [e.get("event") for e in events]

    def wait_for(event, timeout=3000):
        waited = 0
        while waited < timeout and event not in names():
            page.wait_for_timeout(100)
            waited += 100
        return event in names()

    query = "?utm_source=tiktok&utm_medium=video&utm_campaign=test&utm_content=hook-a"
    page.goto(BASE + path + query, wait_until="load")

    if wait_for("$pageview"):
        pv = next(e for e in events if e["event"] == "$pageview")
        props = pv["properties"]
        if props.get("src_source") == "tiktok" and props.get("src_content") == "hook-a":
            ok("$pageview sent with first-touch source")
        else:
            fail(path, f"$pageview source wrong: {props.get('src_source')}/{props.get('src_content')}")
        if pv.get("api_key") == "phc_test_key" and pv.get("distinct_id"):
            ok("event has api_key and distinct_id")
        else:
            fail(path, "event missing api_key or distinct_id")
    else:
        fail(path, "no $pageview sent")

    if "utm_" in page.url:
        fail(path, f"utm tags left in address bar: {page.url}")
    else:
        ok("utm tags removed from address bar")

    if not page.title():
        fail(path, "missing <title>")
    if page.locator("h1").count() != 1:
        fail(path, "page should have exactly one h1")

    os.makedirs(ART, exist_ok=True)
    shot_name = slug or path.strip("/").replace("/", "_") or "home"

    if is_tool:
        size = os.path.getsize(os.path.join(PUBLIC, slug, "index.html"))
        (ok if size <= MAX_PAGE_BYTES else lambda m: fail(path, m))(f"page size {size // 1024} KB")
        if not page.locator('meta[name="description"]').get_attribute("content"):
            fail(path, "missing meta description")
        if not page.locator('link[rel="canonical"]').get_attribute("href"):
            fail(path, "missing canonical link")

        # Tool happy path
        spec_path = os.path.join(ROOT, "tests", "tools", f"{slug}.json")
        if os.path.exists(spec_path):
            with open(spec_path) as f:
                steps = json.load(f).get("steps", [])
            try:
                for st in steps:
                    if "fill" in st:
                        page.fill(st["fill"], str(st["value"]))
                    elif "select" in st:
                        page.select_option(st["select"], str(st["value"]))
                    elif "check" in st:
                        page.check(st["check"])
                    elif "click" in st:
                        page.click(st["click"])
                    elif "expect_text" in st:
                        loc = page.locator(st["expect_text"])
                        loc.wait_for(state="visible", timeout=3000)
                        text = loc.inner_text()
                        if st.get("contains") and st["contains"] not in text:
                            fail(path, f"{st['expect_text']} shows '{text}', expected to contain '{st['contains']}'")
                ok(f"happy path ran ({len(steps)} steps)")
            except Exception as e:
                fail(path, f"happy path step failed: {e}")
            if wait_for("tool_used"):
                ok("tool_used sent")
            else:
                fail(path, "tool_used not sent after the happy path")
            page.screenshot(path=os.path.join(ART, f"{shot_name}-result.png"), full_page=False)
            # A second use must not send tool_used again.
            for st in steps:
                if "click" in st:
                    page.click(st["click"])
            page.wait_for_timeout(300)
            if names().count("tool_used") == 1:
                ok("tool_used sent once per page load")
            else:
                fail(path, f"tool_used sent {names().count('tool_used')} times")
        else:
            fail(path, f"no happy-path spec at tests/tools/{slug}.json")

        # Pro fake door
        btn = page.locator(".pro-btn")
        if btn.count() == 1:
            btn.scroll_into_view_if_needed()
            btn.click()
            if wait_for("pay_click"):
                ok("pay_click sent")
            else:
                fail(path, "pay_click not sent")
            dialog = page.locator("dialog.pro-dialog")
            if dialog.is_visible():
                ok("Pro dialog opened")
                page.screenshot(path=os.path.join(ART, f"{shot_name}-pro.png"))
                dialog.locator('input[type="email"]').fill("not-an-email")
                dialog.locator('button[type="submit"]').click()
                if dialog.locator(".field-error").inner_text().strip():
                    ok("invalid email rejected with a message")
                else:
                    fail(path, "invalid email accepted silently")
                dialog.locator('input[type="email"]').fill("test@example.com")
                dialog.locator('button[type="submit"]').click()
                if wait_for("email_submitted"):
                    em = next(e for e in events if e["event"] == "email_submitted")
                    if em["properties"].get("$set", {}).get("email") == "test@example.com" and em["properties"].get("$process_person_profile") is True:
                        ok("email_submitted sent with person email")
                    else:
                        fail(path, "email_submitted missing $set.email")
                else:
                    fail(path, "email_submitted not sent")
                if dialog.locator(".pro-done").is_visible():
                    ok("confirmation shown")
                else:
                    fail(path, "no confirmation after email")
                dialog.locator(".dialog-close").click()
                if dialog.is_visible():
                    fail(path, "Pro dialog did not close")
            else:
                fail(path, "Pro dialog did not open")
        else:
            fail(path, f"expected 1 Pro button, found {btn.count()}")

    # Feedback form (all pages that have one)
    fb = page.locator("form[data-feedback]")
    if fb.count():
        area = fb.locator("textarea")
        area.scroll_into_view_if_needed()
        fb.locator('button[type="submit"]').click()
        if "feedback" in names():
            fail(path, "empty feedback was sent")
        area.fill("Please add a dark mode")
        fb.locator('button[type="submit"]').click()
        if wait_for("feedback"):
            ok("feedback sent")
        else:
            fail(path, "feedback not sent")

    page.evaluate("window.scrollTo(0, 0)")
    page.screenshot(path=os.path.join(ART, f"{shot_name}-top.png"))
    # Simulate the tab being hidden (what happens when someone switches app or closes the tab).
    page.evaluate("""() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    if wait_for("$pageleave", timeout=1500):
        leave = next(e for e in events if e["event"] == "$pageleave")
        ok(f"$pageleave sent when the tab is hidden ({leave['properties'].get('engaged_seconds')}s engaged)")
    else:
        fail(path, "$pageleave not sent when leaving the page")
    ctx.close()

    for e in errors:
        fail(path, e)
    if not errors:
        ok("no console or page errors")


def main():
    with open(os.path.join(ROOT, "tools.json")) as f:
        tools = [t for t in json.load(f) if t.get("status") != "killed"]
    only = sys.argv[1] if len(sys.argv) > 1 else None
    if only and only not in {t["slug"] for t in tools}:
        print(f"no tool '{only}' in tools.json")
        return 1

    with sync_playwright() as p:
        browser = launch(p)
        if not only:
            check_page(browser, None, "/", False)
            check_page(browser, None, "/does-not-exist/", False)
        for t in tools:
            if only and t["slug"] != only:
                continue
            check_page(browser, t["slug"], f"/{t['slug']}/", True)
        browser.close()

    print()
    if failures:
        print(f"{len(failures)} failure(s):")
        for f_ in failures:
            print(f"  - {f_}")
        return 1
    print("All smoke checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
