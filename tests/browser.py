"""Offline integration test. Run with Python Playwright and its Chromium installed."""

import json
from pathlib import Path

from playwright.sync_api import TimeoutError, expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
LOBBY = """
<script>
  function connect() {
    const ws = new WebSocket('wss://hanab.live/ws?version=test');
    ws.addEventListener('message', event => window.received = JSON.parse(event.data));
    window.globals2 = {conn: {ws, callbacks: new Map()}};
  }
  connect();
</script>
"""


def table(table_id, players, phase="pregame", private=False):
    return {
        "tableId": table_id,
        "settings": {"name": f"Table {table_id}", "maxPlayers": 5},
        "playerNames": players,
        "owner": {"username": players[0], "userId": 1 if players[0] == "Me" else 2},
        "spectators": [],
        "variantName": "No Variant",
        "phase": {"type": phase} if phase == "pregame" else {"type": phase, "progress": 10},
        "passwordProtected": private,
    }


def welcome(friend, tables):
    return {
        "username": "Me", "userId": 1, "friends": [friend], "tables": tables,
        "blocked": [], "users": [], "firstTimeUser": False, "muted": False,
        "playingAtTables": [], "spectatingAtTables": [], "settings": {},
    }


def check_extension(context):
    context.set_default_timeout(5000)
    worker = (context.service_workers or [context.wait_for_event("serviceworker")])[0]
    lobby = context.pages[0]
    sockets = []
    lobby.route_web_socket("wss://hanab.live/ws**", lambda ws: sockets.append(ws))
    lobby.route("https://hanab.live/**", lambda r: r.fulfill(content_type="text/html", body=LOBBY))
    lobby.goto("https://hanab.live/lobby")
    lobby.wait_for_function("globals2.conn.ws.readyState === WebSocket.OPEN")

    def send(event, data):
        frame = {"event": event, "data": data}
        sockets[-1].send(json.dumps(frame, separators=(",", ":")))

    # Keep the popup open in its own tab to exercise monitoring in the background.
    popup = context.new_page()
    popup.set_viewport_size({"width": 400, "height": 600})
    popup.goto(worker.url.replace("background.js", "popup.html"))
    popup.bring_to_front()

    def expect_alerts(*ids):
        expected = sorted(map(str, ids))
        try:
            popup.wait_for_function(
                """async ids => JSON.stringify(Object.keys(await chrome.notifications.getAll())
                    .sort()) === JSON.stringify(ids)""",
                arg=expected, polling=50,
            )
        except TimeoutError as error:
            actual = popup.evaluate("async () => Object.keys(await chrome.notifications.getAll())")
            raise AssertionError(f"Expected notifications {expected}, got {actual}") from error

    def expect_saved(key, value):
        popup.wait_for_function(
            """async ([key, value]) => JSON.stringify((await chrome.storage.sync.get(key))[key])
                === JSON.stringify(value)""",
            arg=[key, value],
        )

    def expect_message(table_id, text):
        popup.wait_for_function(
            """async ([id, text]) =>
                (await chrome.storage.session.get(id))[id]?.notification.message.startsWith(text)""",
            arg=[str(table_id), text],
        )

    send("error", {"code": "signInRequired"})
    expect(popup.locator("#site-status")).to_have_text("Signed out")
    # The bridge should ignore commands even if the page labels them as extension messages.
    lobby.evaluate("""window.postMessage({source: 'hanabi-utilities', type: 'SAVE_SETTINGS',
        data: {friendNotifications: false}}, location.origin)""")

    # The initial table list establishes a baseline without producing alerts.
    send("welcome", welcome("Ada", [table(1, ["Ada"])]))
    expect(popup.locator("#site-status")).to_have_text("Connected")
    expect(popup.locator("#friends-count")).to_have_text("1")
    expect(popup.get_by_role("switch", name="Friend activity")).to_be_checked()
    assert lobby.evaluate("received.event") == "welcome"
    send("friends", {"friends": ["Ada", "Lin", "Grace", "Pat", "Sal"]})
    expect(popup.locator("#friends-count")).to_have_text("5")
    search = popup.get_by_role("searchbox")
    search.fill("nobody")
    expect(popup.locator("#no-results")).to_be_visible()
    search.fill("ada")
    popup.locator(".friend-item:visible").click()
    expect_saved("mutedFriends", ["Ada"])
    popup.reload()
    expect(popup.locator(".friend-item.muted")).to_contain_text("Ada")

    # Each batch ends with a positive check so a delayed, unwanted alert is visible.
    send("table", table(2, ["Ada"]))
    send("table", table(3, ["Lin"], "sharedReplay"))
    send("table", table(4, ["Lin"]))
    expect_alerts(4)
    expect_message(4, "Lin joined")
    send("table", table(4, ["Lin", "Grace"]))
    expect_message(4, "Lin and Grace joined")
    expect_alerts(4)
    send("table", table(4, ["Lin", "Bob"], "playing"))
    expect_alerts()
    popup.locator("#reset-filters-btn").click()
    expect_saved("mutedFriends", [])
    send("table", table(5, ["Ada"]))
    expect_alerts(5)
    send("tableRemoved", {"tableId": 5})
    expect_alerts()

    popup.locator("#all-tables-toggle").click()
    expect_saved("allTablesNotifications", True)
    popup.reload()
    expect(popup.locator("#all-tables-toggle.active")).to_be_visible()
    send("table", table(6, ["Bob"], private=True))
    send("table", table(13, ["A", "B", "C", "D", "E"]))
    send("table", table(7, ["Bob"]))
    expect_alerts(7)
    popup.locator("#all-tables-toggle").click()
    expect_saved("allTablesNotifications", False)
    expect_alerts()

    # An update seen while focused must still advance the pre-game baseline.
    send("table", table(8, ["Me"]))
    lobby.evaluate("history.pushState(null, '', '/pre-game/8')")
    popup.locator("#site-link").click()
    popup.wait_for_function(
        """async () => (await chrome.tabs.query({active:true, url:"https://hanab.live/*"}))
            .length === 1""", polling=50,
    )
    send("table", table(8, ["Me", "Bob"]))
    send("table", table(9, ["Lin"]))
    expect_alerts(9)
    lobby.evaluate("history.pushState(null, '', '/lobby')")
    expect_alerts()
    send("table", table(10, ["Ada"]))
    send("friends", {"friends": ["Ada", "Lin", "Bob"]})
    expect(popup.locator("#friends-count")).to_have_text("3")
    expect_alerts()
    popup.bring_to_front()
    send("table", table(8, ["Me"]))
    expect_alerts(8)
    expect_message(8, "Bob left")

    # History covers the lobby. A different pre-game URL must not match by prefix.
    lobby.evaluate("history.pushState(null, '', '/lobby#history')")
    lobby.bring_to_front()
    send("table", table(14, ["Lin"]))
    expect_alerts(8, 14)
    lobby.evaluate("history.pushState(null, '', '/pre-game/80')")
    send("table", table(8, ["Me", "Grace"]))
    expect_message(8, "Grace joined")
    expect_alerts(8, 14)
    lobby.evaluate("history.pushState(null, '', '/pre-game/8')")
    expect_alerts(14)
    send("tableRemoved", {"tableId": 14})
    popup.bring_to_front()
    send("table", table(8, ["Me", "Lin"]))
    expect_message(8, "Lin joined, Grace left")
    popup.locator("#pre-game-toggle").click()
    expect_saved("preGameNotifications", False)
    expect_alerts()

    sockets[-1].close()
    expect(popup.locator("#site-status")).not_to_have_text("Connected")
    lobby.evaluate("connect()")
    lobby.wait_for_function("globals2.conn.ws.readyState === WebSocket.OPEN")
    send("welcome", welcome("Joe", []))
    expect(popup.locator(".friend-item")).to_contain_text("Joe")
    send("table", table(11, ["Lin"]))
    send("table", table(12, ["Joe"]))
    expect_alerts(12)
    popup.locator("#friend-notifications-toggle").click()
    expect_saved("friendNotifications", False)
    expect_alerts()

    lobby.close()
    expect(popup.locator("#site-status")).to_have_text("Not connected")
    popup.locator("#test-alert").click()
    expect_alerts("test")


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch_persistent_context(
            "", channel="chromium", headless=True,
            args=[f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}"],
        ) as browser:
            check_extension(browser)
    print("Hanabi Utilities browser checks passed.")
