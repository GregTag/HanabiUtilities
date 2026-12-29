import { defaults, focusTab, sitePattern } from './settings.js';

const $ = selector => document.querySelector(selector);
const toggles = document.querySelectorAll('[data-setting]');
const search = $('#search input');
const list = $('#friends-container');
let settings;
let site = {};
let checking = 0;

const states = {
    absent: ['Not connected', 'Open hanab.live and sign in to see your friends.'],
    signedOut: ['Signed out', 'Sign in to hanab.live to see your friends.'],
    connecting: ['Connecting…', 'Waiting for the lobby to connect…'],
    disconnected: ['Disconnected', 'Waiting for hanab.live to reconnect.'],
    reload: ['Refresh needed', 'Refresh your hanab.live tab to start tracking.'],
    connected: ['Connected', 'Add friends on hanab.live to see them here.']
};

function feedback(text) {
    $('#feedback').textContent = text;
    $('#feedback').hidden = !text;
}

async function save(key, value) {
    const previous = settings[key];
    settings[key] = value;
    renderPreferences();
    feedback('');
    try {
        await chrome.storage.sync.set({ [key]: value });
    } catch {
        settings[key] = previous;
        renderPreferences();
        feedback('Couldn’t save this change. Please try again.');
    }
}

function renderPreferences() {
    for (const toggle of toggles) {
        const on = settings[toggle.dataset.setting];
        toggle.disabled = false;
        toggle.setAttribute('aria-checked', String(on));
        toggle.classList.toggle('active', on);
    }
    $('#reset-filters-btn').hidden = !site.friends?.some(name => settings.mutedFriends.includes(name));
    for (const row of list.children) {
        const name = row.querySelector('.friend-name').textContent;
        const muted = settings.mutedFriends.includes(name);
        row.classList.toggle('muted', muted);
        row.setAttribute('aria-label', `Mute ${name}`);
        row.setAttribute('aria-pressed', String(muted));
        row.title = `${muted ? 'Unmute' : 'Mute'} ${name}`;
        row.querySelector('use').setAttribute('href', muted ? '#muted' : '#bell');
    }
}

function friendRow(name) {
    const row = $('#friend').content.firstElementChild.cloneNode(true);
    row.querySelector('.friend-name').textContent = name;
    const avatar = row.querySelector('.avatar');
    avatar.textContent = Array.from(name)[0].toLocaleUpperCase();
    avatar.dataset.color = name.codePointAt(0) % 5;
    row.addEventListener('click', () => {
        const muted = settings.mutedFriends;
        save('mutedFriends', muted.includes(name)
            ? muted.filter(friend => friend !== name)
            : [...muted, name]);
    });
    return row;
}

function filterFriends() {
    const query = search.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const row of list.children) {
        const name = row.querySelector('.friend-name').textContent;
        row.hidden = !name.toLocaleLowerCase().includes(query);
        if (!row.hidden) matches++;
    }
    $('#no-results').hidden = matches > 0;
}

function renderSite() {
    const { status, friends } = site;
    const [label, hint] = states[status];
    $('#site-status').textContent = label;
    $('#site-status').dataset.state = status;
    $('#site-link').hidden = !friends.length;
    $('#friends-count').hidden = status !== 'connected';
    $('#friends-count').textContent = friends.length;
    $('#roster').hidden = !friends.length;
    $('#empty').hidden = Boolean(friends.length);
    $('#hint').textContent = hint;
    $('#open-site span').textContent = site.id ? 'Go to hanab.live' : 'Open hanab.live';
    $('#search').hidden = friends.length < 5;
    if ($('#search').hidden) search.value = '';
    list.replaceChildren(...friends.map(friendRow));
    filterFriends();
    renderPreferences();
}

// Prefer an active connected tab, then the most recently used connected tab.
// A tab opened before installation won't have a content script until reloaded.
async function updateSite() {
    const request = ++checking;
    const tabs = await chrome.tabs.query({ url: sitePattern });
    tabs.sort((a, b) => Number(b.active) - Number(a.active) || (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
    const results = await Promise.all(tabs.map(async ({ id }) => {
        try {
            const state = await chrome.tabs.sendMessage(id, { type: 'GET_STATUS' });
            if (state) return { id, ...state };
        } catch { /* Tab is loading or predates the extension. */ }
        return { id, status: 'reload', friends: [] };
    }));
    if (request !== checking) return;
    const next = results.find(item => item.status === 'connected') ??
        results[0] ?? { status: 'absent', friends: [] };
    next.friends.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    if (site.id === next.id && site.status === next.status &&
        site.friends.length === next.friends.length &&
        site.friends.every((name, i) => name === next.friends[i])) return;
    site = next;
    renderSite();
}

async function init() {
    settings = await chrome.storage.sync.get(defaults);
    renderPreferences();
    for (const toggle of toggles) {
        const key = toggle.dataset.setting;
        toggle.addEventListener('click', () => save(key, !settings[key]));
    }
    $('#reset-filters-btn').addEventListener('click', () => save('mutedFriends', []));
    search.addEventListener('input', filterFriends);
    for (const button of document.querySelectorAll('.open-site')) {
        button.addEventListener('click', async () => {
            if (!site.id || !await focusTab(site.id)) {
                await chrome.tabs.create({ url: 'https://hanab.live/' });
            }
        });
    }

    chrome.storage.sync.onChanged.addListener(changes => {
        for (const key of Object.keys(defaults)) {
            if (changes[key]) settings[key] = changes[key].newValue ?? defaults[key];
        }
        renderPreferences();
    });
    chrome.runtime.onMessage.addListener(message => {
        if (['SESSION_CHANGED', 'FRIENDS_CHANGED'].includes(message.type)) updateSite();
    });
    chrome.tabs.onRemoved.addListener(id => {
        if (id === site.id) updateSite();
    });
    chrome.tabs.onUpdated.addListener((id, change, tab) => {
        if (change.status && (id === site.id || tab.url?.startsWith('https://hanab.live/'))) updateSite();
    });
    await updateSite();
}

$('#test-alert').addEventListener('click', async () => {
    const button = $('#test-alert');
    button.disabled = true;
    feedback('');
    try {
        await chrome.notifications.create('test', {
            type: 'basic', iconUrl: 'icon128.png',
            title: 'Hanabi Utilities', message: 'Test alert received. Desktop notifications are working.'
        });
        button.querySelector('span').textContent = 'Alert sent';
        setTimeout(() => {
            button.querySelector('span').textContent = 'Test alert';
            button.disabled = false;
        }, 2000);
    } catch {
        button.disabled = false;
        feedback('Couldn’t send a test alert. Check Chrome’s notification permissions.');
    }
});

init().catch(() => feedback('Couldn’t load your settings. Close the popup and try again.'));
