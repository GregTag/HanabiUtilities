# Hanabi Utilities privacy policy

Updated December 29, 2026

Hanabi Utilities runs in Chrome. The extension has no backend, advertising, analytics or remote assets. It does not send lobby data to the developer or other third parties.

## What the extension reads

On hanab.live, the extension observes incoming lobby events on the site's existing connection. It uses your username to check whether you're seated, your friend list to identify friends, and table names, IDs, player lists, capacity, game phase and password-protection flags to decide when to notify you. It does not read passwords, record chat, send game commands or create another connection to the server.

The extension checks which hanab.live tab and window are focused so it can suppress alerts for a page you are viewing. Clicking a table notification brings the corresponding tab forward. Desktop alerts can display player and table names, including on a lock screen if your system allows that.

## Storage

- Each open page keeps its comparison data in memory. A fresh connection replaces the previous roster and table list.
- Chrome's session storage holds the source tab ID, table details and message for each outstanding table alert. This lets Chrome suspend and restart the extension's service worker. Entries are removed as alerts are cleared or dismissed. Session storage is cleared on browser restart.
- Chrome's sync storage holds the three notification switches and any friend names you mute. If you enable Chrome Sync, Google may synchronize these preferences across your signed-in browsers. The extension does not save your full friend list or table history in sync storage.

## Permissions and control

Access is limited to `https://hanab.live/*`, Chrome notifications and extension storage. The toolbar popup lets you change the switches, mute individual friends or clear the mute list. Close all hanab.live tabs to stop monitoring. You can disable or remove the extension at `chrome://extensions`.

For questions or to report a problem, visit the [project repository](https://github.com/GregTag/HanabiUtilities).
