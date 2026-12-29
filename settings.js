export const defaults = {
    friendNotifications: true,
    allTablesNotifications: false,
    preGameNotifications: true,
    mutedFriends: []
};

export const sitePattern = 'https://hanab.live/*';

export async function focusTab(tabId) {
    try {
        const tab = await chrome.tabs.get(tabId);
        if (!tab.url?.startsWith('https://hanab.live/')) return false;
        await chrome.tabs.update(tabId, { active: true });
        await chrome.windows.update(tab.windowId, { focused: true });
        return true;
    } catch {
        // The tab or its window closed between the alert and the click.
        return false;
    }
}
