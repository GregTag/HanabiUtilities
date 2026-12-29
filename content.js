// ISOLATED world. Each tab owns its roster and per-table baselines, even when
// the popup is closed or Chrome suspends the extension service worker.
(() => {
    'use strict';

    let status = 'signedOut';
    let friends = new Set();
    const tables = new Map();

    function send(message) {
        // An open page can outlive an extension update.
        if (chrome.runtime?.id) chrome.runtime.sendMessage(message).catch(() => {});
    }

    function isName(value) {
        return typeof value === 'string' && value.length > 0;
    }

    function isRoster(value) {
        return Array.isArray(value) && value.every(isName);
    }

    function isTableId(value) {
        return Number.isSafeInteger(value) && value > 0;
    }

    function removeTable(tableId) {
        if (tables.delete(tableId)) send({ type: 'TABLE_REMOVED', tableId });
    }

    function updateTable(data, baseline = false) {
        if (!isTableId(data?.tableId)) return;
        const { tableId, phase, tableName, players, maxPlayers, hasPassword, joined } = data;
        if (phase === 'playing' || phase === 'sharedReplay') {
            removeTable(tableId);
            return;
        }
        if (phase !== 'pregame' || typeof tableName !== 'string' || typeof joined !== 'boolean' ||
            !isRoster(players) || players.length > 5 || typeof hasPassword !== 'boolean' ||
            !Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 5) return;
        if (!players.length) {
            removeTable(tableId);
            return;
        }

        const previous = tables.get(tableId);
        const table = {
            tableId, tableName, players, hasPassword, joined,
            full: players.length >= maxPlayers,
            friends: players.filter(player => friends.has(player))
        };
        tables.set(tableId, table);
        if (baseline) return;
        // The server also broadcasts changes to spectators and other metadata.
        if (previous && previous.joined === joined && previous.tableName === tableName &&
            previous.full === table.full && previous.hasPassword === hasPassword &&
            previous.players.length === players.length &&
            players.every(name => previous.players.includes(name))) return;
        send({ type: 'TABLE_EVENT', table, previous });
    }

    function setStatus(next) {
        status = next;
        tables.clear();
        friends.clear();
        send({ type: 'SESSION_CHANGED' });
    }

    // The page can only provide lobby data. Never forward arbitrary messages,
    // settings writes, or commands across the page/extension boundary.
    window.addEventListener('message', event => {
        if (event.source !== window || event.origin !== location.origin ||
            event.data?.source !== 'hanabi-utilities') return;
        const { type, data } = event.data;
        switch (type) {
            case 'connecting':
            case 'signedOut':
                setStatus(type);
                break;
            case 'disconnected':
                if (status !== 'signedOut') setStatus(type);
                break;
            case 'welcome':
                if (!isRoster(data?.friends) || !Array.isArray(data.tables)) return;
                setStatus('connected');
                friends = new Set(data.friends);
                for (const table of data.tables) updateTable(table, true);
                break;
            case 'friends':
                if (status !== 'connected' || !isRoster(data)) return;
                if (data.length === friends.size && data.every(name => friends.has(name))) return;
                friends = new Set(data);
                for (const table of tables.values()) {
                    table.friends = table.players.filter(player => friends.has(player));
                }
                send({ type: 'FRIENDS_CHANGED', friends: [...friends] });
                break;
            case 'table':
                if (status === 'connected') updateTable(data);
                break;
            case 'tableRemoved':
                if (isTableId(data)) removeTable(data);
                break;
        }
    });

    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
        if (message.type === 'GET_STATUS') reply({ status, friends: [...friends] });
    });
})();
