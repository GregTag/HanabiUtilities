# Hanabi Utilities

Hanabi Utilities is a Manifest V3 extension for Chrome 116 or later. It sends desktop alerts for [hanab.live](https://hanab.live/) while a signed-in tab is open. It works from the lobby, a pre-game room, or a game.

## Install or update

1. Extract the ZIP or check out this repository. No build is needed.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select the folder containing `manifest.json`.
3. If you already use an unpacked copy, update the files in the same folder and click **Reload** on its extension card. Keeping the same extension ID preserves your switches and muted names.
4. Refresh any existing hanab.live tabs once. Sign in, open the extension, and look for **Connected**.

The popup can find a connected tab when you are browsing elsewhere. Click **hanab.live** to return to it. When multiple tabs are connected, the popup prefers an active one, then the most recently accessed one.

## Alerts

| Switch | Default | When you get an alert |
| --- | --- | --- |
| Friend activity | On | An unmuted friend joins a waiting table you haven't joined. This includes password-protected tables. |
| All open tables | Off | A table becomes available with a free seat and no password. |
| Pre-game activity | On | A player joins or leaves a table you're playing at before the game starts. |

Click a friend to mute or unmute their **Friend activity** alerts. **Unmute all** resets the list. Search appears with five or more friends. Muting someone doesn't disable general open-table alerts or changes to your own table.

- The initial table list and reconnects are silent. No alerts are sent for games in progress, replays, or empty tables.
- A focused lobby suppresses lobby alerts. Watching your own pre-game room suppresses alerts for that room. Viewing history leaves alerts enabled.
- Each table has at most one desktop alert. The extension updates it in place and clears it when the table starts or disappears. Clicking an alert focuses its existing tab without joining a game.
- Changes to switches and muted friends take effect immediately.

## Troubleshooting

Use **Test alert** in the popup to check desktop delivery, even without an open lobby. If nothing appears, check Chrome's notification permission in your operating system and any focus or do-not-disturb settings. If the popup shows **Refresh needed**, reload the hanab.live tab. If it shows **Disconnected**, wait for the site to reconnect or reload the site.

## Integration and tests

The current client sends JSON event frames over `wss://hanab.live/ws`. The client stores friends and tables in private application state. Its [frame format](https://github.com/Hanabi-Live/hanabi-live/blob/main/packages/data/src/functions/frames.ts) and lobby table schema can change independently of this extension.

- `inject.js` runs in the main world at document start. It observes incoming events on the site's existing socket, including replacement sockets. It uses `welcome`, `friends`, `table`, `tableRemoved` and the sign-in error. It also recognizes the older plain callback interface if present at page load.
- `content.js` validates the page messages and maintains each tab's roster and waiting tables. It updates the player baseline even when an alert is suppressed.
- `notifications.js` contains the notification and visibility rules. `background.js` handles Chrome notifications and saves outstanding alerts in session memory so they survive service worker suspension.
- `popup.html`, `popup.css`, and `popup.js` provide the interface. `settings.js` shares the existing sync preference keys and defaults with the worker.

To run the offline Chromium integration test with Python 3 and Playwright installed in a virtual environment, use the following commands.

```sh
python -m pip install "playwright>=1.49"
python -m playwright install chromium
python tests/browser.py
```

The test loads the unpacked extension in a temporary profile, serves a simulated hanab.live page, and supplies synthetic server events. It uses real Chrome storage and notification APIs. No account is needed.

See [PRIVACY.md](PRIVACY.md) for permissions and storage details. DM Sans is bundled under the [SIL Open Font License](assets/DM-Sans-LICENSE.txt).

## Version history

- **2.0** supports the current lobby protocol and reconnects, improves notification handling and adds a redesigned popup with friend search and a test alert.
- **1.5** introduced pre-game activity alerts.
- **1.4** introduced focused-page suppression.
- **1.3** added individual friend muting.
- **1.2** added in-place notification updates.
- **1.1** added notification preferences.
- **1.0** introduced friend tracking.
