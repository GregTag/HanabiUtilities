import { defaults, focusTab, sitePattern } from './settings.js';
import { isVisible, lobbyAlert, preGameAlert, shouldCreate } from './notifications.js';

// Chrome may stop this worker between two events. Keep just the outstanding
// alerts in session memory and serialize mutations (including dismissals).
const alerts = new Map();
let pending = chrome.storage.session.get(null).then(entries => {
    for (const [id, alert] of Object.entries(entries)) alerts.set(id, alert);
});

function enqueue(task) {
    pending = pending.then(task).catch(error => console.error('Hanabi Utilities:', error));
}

async function forget(id) {
    if (alerts.delete(id)) await chrome.storage.session.remove(id);
}

async function clear(id) {
    if (!alerts.has(id)) return;
    await chrome.notifications.clear(id);
    await forget(id);
}

async function show(tabId, table, notification, allowNew) {
    const id = String(table.tableId);
    const previous = alerts.get(id);
    if (!previous && !allowNew) return;
    const unchanged = previous?.notification.message === notification.message &&
        previous.notification.title === notification.title;
    if (unchanged && previous.tabId !== tabId) return;
    const updated = unchanged || (previous && await chrome.notifications.update(id, notification));
    if (!updated) {
        if (!allowNew) return forget(id);
        await chrome.notifications.create(id, {
            type: 'basic', iconUrl: 'icon128.png', ...notification
        });
    }
    // The password, capacity or friend list may change without changing the
    // visible text. Keep them current for future preference changes.
    const alert = { tabId, table, notification };
    alerts.set(id, alert);
    await chrome.storage.session.set({ [id]: alert });
}

async function focusedPage() {
    const [tab] = await chrome.tabs.query({ url: sitePattern, active: true, lastFocusedWindow: true });
    if (tab && (await chrome.windows.get(tab.windowId)).focused) return tab.url;
}

async function handleTable(tabId, table, previous) {
    const id = String(table.tableId);
    const current = alerts.get(id);
    const [settings, url] = await Promise.all([chrome.storage.sync.get(defaults), focusedPage()]);
    if (isVisible(table, url)) return clear(id);
    if (table.joined) {
        if (!settings.preGameNotifications || !previous?.joined) return clear(id);
        const notification = preGameAlert(table, previous);
        if (notification) await show(tabId, table, notification, true);
        return;
    }
    const notification = lobbyAlert(table, settings);
    // A second tab with a different friend list should not cancel the first.
    if (!notification || previous?.joined) {
        if (current?.tabId === tabId) await clear(id);
        return;
    }
    await show(tabId, table, notification, shouldCreate(table, previous, settings));
}

async function refreshAlerts(tabId, friends) {
    const settings = await chrome.storage.sync.get(defaults);
    for (const [id, alert] of alerts) {
        if (tabId !== undefined && tabId !== alert.tabId) continue;
        const { table } = alert;
        if (table.joined) {
            if (!settings.preGameNotifications) await clear(id);
            continue;
        }
        if (friends) table.friends = table.players.filter(name => friends.includes(name));
        const notification = lobbyAlert(table, settings);
        if (notification) await show(alert.tabId, table, notification, false);
        else await clear(id);
    }
}

async function clearVisible() {
    if (!alerts.size) return;
    const url = await focusedPage();
    for (const [id, { table }] of alerts) {
        if (isVisible(table, url)) await clear(id);
    }
}

async function clearTab(tabId) {
    for (const [id, alert] of alerts) {
        if (alert.tabId === tabId) await clear(id);
    }
}

chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.origin !== 'https://hanab.live' || !sender.tab || sender.frameId !== 0) return;
    const tabId = sender.tab.id;
    switch (message.type) {
        case 'TABLE_EVENT':
            enqueue(() => handleTable(tabId, message.table, message.previous));
            break;
        case 'TABLE_REMOVED':
            enqueue(() => clear(String(message.tableId)));
            break;
        case 'SESSION_CHANGED':
            enqueue(() => clearTab(tabId));
            break;
        case 'FRIENDS_CHANGED':
            enqueue(() => refreshAlerts(tabId, message.friends));
            break;
    }
});

chrome.storage.sync.onChanged.addListener(() => enqueue(() => refreshAlerts()));
chrome.notifications.onClosed.addListener(id => enqueue(() => forget(id)));
chrome.notifications.onClicked.addListener(id => enqueue(async () => {
    const alert = alerts.get(id);
    if (!alert) return;
    await clear(id);
    await focusTab(alert.tabId);
}));

chrome.tabs.onRemoved.addListener(tabId => enqueue(() => clearTab(tabId)));
chrome.tabs.onActivated.addListener(() => enqueue(clearVisible));
chrome.windows.onFocusChanged.addListener(() => enqueue(clearVisible));
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
    // History API navigation can report 'loading' even for the same document.
    // The content script handles new sessions on hanab.live itself.
    if (change.status === 'complete' && !tab.url?.startsWith('https://hanab.live/')) {
        enqueue(() => clearTab(tabId));
    }
    if (change.url) enqueue(clearVisible);
});
