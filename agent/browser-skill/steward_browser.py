#!/usr/bin/env python3
"""Steward's browser: a persistent Chromium on Steward's own computer, for websites with no API."""
import argparse, base64, json, os, subprocess, sys, time, urllib.request

PROFILE = "/mnt/session/browser"
SHOTS = "/mnt/session/outputs/screens"
STATE = os.path.join(PROFILE, "steward-state.json")
W, H = 1280, 800


def ensure_playwright():
    try:
        import playwright  # noqa: F401
    except ImportError:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "playwright"], check=True)
    marker = os.path.join(PROFILE, ".chromium-ready")
    if not os.path.exists(marker):
        r = subprocess.run([sys.executable, "-m", "playwright", "install", "chromium"], capture_output=True, text=True)
        if r.returncode != 0:
            subprocess.run([sys.executable, "-m", "playwright", "install", "--with-deps", "chromium"], check=True)
        os.makedirs(PROFILE, exist_ok=True)
        open(marker, "w").write("ok")


def load_state():
    try:
        return json.load(open(STATE))
    except Exception:
        return {}


def save_state(page):
    os.makedirs(PROFILE, exist_ok=True)
    json.dump({"url": page.url}, open(STATE, "w"))


def launch(p):
    os.makedirs(PROFILE, exist_ok=True)
    ctx = p.chromium.launch_persistent_context(PROFILE + "/profile", headless=True, viewport={"width": W, "height": H},
                                                user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    url = load_state().get("url")
    if url and page.url in ("about:blank", ""):
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
        except Exception:
            pass
    return ctx, page


def shot(page, label="page"):
    os.makedirs(SHOTS, exist_ok=True)
    path = os.path.join(SHOTS, f"{time.strftime('%H%M%S')}-{label}.png")
    page.screenshot(path=path)
    return path


def report(page, extra=""):
    path = shot(page)
    save_state(page)
    print(json.dumps({"url": page.url, "title": page.title(), "screenshot": path, **({"note": extra} if extra else {})}))


def post(url, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"content-type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())


def handoff(page, a):
    page.goto(a.url, wait_until="domcontentloaded", timeout=45000)
    end = time.time() + a.minutes * 60
    while time.time() < end:
        jpg = page.screenshot(type="jpeg", quality=60)
        try:
            res = post(a.relay, {"hand": a.hand, "e": a.exp, "k": a.key, "box": True, "frame": base64.b64encode(jpg).decode(),
                                 "url": page.url, "title": page.title(), "w": W, "h": H})
        except Exception as err:
            time.sleep(1.5)
            continue
        if not res.get("ok"):
            print(json.dumps({"stopped": res.get("error", "relay refused")}))
            return
        for ev in res.get("events", []):
            t = ev.get("type")
            try:
                if t == "click":
                    page.mouse.click(ev.get("x", 0), ev.get("y", 0))
                elif t == "type":
                    page.keyboard.type(ev.get("text") or "")      # their typing; never logged or printed
                elif t == "key":
                    page.keyboard.press(ev.get("key") or "Enter")
                elif t == "scroll":
                    page.mouse.wheel(0, ev.get("dy", 0))
                elif t == "done":
                    page.wait_for_timeout(800)
                    report(page, "They handed the browser back to you. Their session is signed in for this chat.")
                    return
            except Exception:
                pass
        if res.get("done"):
            report(page, "They handed the browser back to you.")
            return
        time.sleep(0.6)
    report(page, "The hand-off timed out after %d minutes." % a.minutes)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    o = sub.add_parser("open"); o.add_argument("url")
    sub.add_parser("shot")
    c = sub.add_parser("click"); c.add_argument("x", nargs="?", type=float); c.add_argument("y", nargs="?", type=float)
    c.add_argument("--text"); c.add_argument("--selector")
    t = sub.add_parser("type"); t.add_argument("text"); t.add_argument("--selector")
    k = sub.add_parser("key"); k.add_argument("key")
    s = sub.add_parser("scroll"); s.add_argument("dy", type=int)
    sub.add_parser("text"); sub.add_parser("links")
    h = sub.add_parser("handoff")
    for n in ("url", "relay", "hand", "key"):
        h.add_argument("--" + n, required=True)
    h.add_argument("--exp", required=True, type=int); h.add_argument("--minutes", type=int, default=20)
    a = ap.parse_args()
    ensure_playwright()
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        ctx, page = launch(p)
        try:
            if a.cmd == "open":
                page.goto(a.url if a.url.startswith("http") else "https://" + a.url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_timeout(1200); report(page)
            elif a.cmd == "shot":
                report(page)
            elif a.cmd == "click":
                if a.text: page.get_by_text(a.text, exact=False).first.click(timeout=10000)
                elif a.selector: page.locator(a.selector).first.click(timeout=10000)
                else: page.mouse.click(a.x, a.y)
                page.wait_for_timeout(1200); report(page)
            elif a.cmd == "type":
                if a.selector: page.locator(a.selector).first.fill(a.text, timeout=10000)
                else: page.keyboard.type(a.text)
                report(page)
            elif a.cmd == "key":
                page.keyboard.press(a.key); page.wait_for_timeout(1200); report(page)
            elif a.cmd == "scroll":
                page.mouse.wheel(0, a.dy); page.wait_for_timeout(600); report(page)
            elif a.cmd == "text":
                print(page.inner_text("body")[:8000]); save_state(page)
            elif a.cmd == "links":
                links = page.eval_on_selector_all("a[href]", "els => els.slice(0,200).map(e => [e.innerText.trim().slice(0,80), e.href])")
                print(json.dumps(links, indent=1)); save_state(page)
            elif a.cmd == "handoff":
                handoff(page, a)
        finally:
            ctx.close()


if __name__ == "__main__":
    main()
