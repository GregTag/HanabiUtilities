// MAIN world. The client keeps its lobby store private. Observe only its incoming
// lobby events, starting before the very first welcome (also sent on reconnect).
(() => {
    'use strict';

    function publish(type, data) {
        window.postMessage({ source: 'hanabi-utilities', type, data }, location.origin);
    }

    let username;

    // Leave out account settings, chat, game state, spectators and table options.
    function tableSummary(table) {
        return {
            tableId: table.tableId,
            tableName: table.settings?.name,
            maxPlayers: table.settings?.maxPlayers,
            players: table.playerNames,
            joined: Array.isArray(table.playerNames) && table.playerNames.includes(username),
            phase: table.phase?.type,
            hasPassword: table.passwordProtected
        };
    }

    function onFrame(text) {
        // Avoid decoding large game/replay frames and unrelated traffic twice.
        if (typeof text !== 'string' ||
            !/"event"\s*:\s*"(?:welcome|table|tableRemoved|friends|error)"/.test(text)) return;
        let frame;
        try {
            frame = JSON.parse(text);
        } catch {
            return;
        }
        const data = frame?.data;
        if (!data) return;
        switch (frame.event) {
            case 'welcome':
                if (typeof data.username === 'string' && data.username && Array.isArray(data.tables)) {
                    username = data.username;
                    publish('welcome', {
                        friends: data.friends,
                        tables: data.tables.filter(t => t?.phase?.type === 'pregame').map(tableSummary)
                    });
                }
                break;
            case 'friends':
                publish('friends', data.friends);
                break;
            case 'table':
                publish('table', tableSummary(data));
                break;
            case 'tableRemoved':
                publish('tableRemoved', data.tableId);
                break;
            case 'error':
                if (data.code === 'signInRequired') publish('signedOut');
                break;
        }
    }

    let currentSocket;
    function observe(socket) {
        if (!/^wss:\/\/hanab\.live\/ws(?:\?|$)/.test(socket.url)) return;

        currentSocket = socket;
        username = undefined;
        publish('connecting');
        socket.addEventListener('message', event => {
            if (socket === currentSocket) onFrame(event.data);
        });
        socket.addEventListener('close', () => {
            if (socket !== currentSocket) return;
            currentSocket = null;
            username = undefined;
            publish('disconnected');
        }, { once: true });
    }

    // Keep the native instance, prototype, constants and site handlers intact.
    window.WebSocket = new Proxy(window.WebSocket, {
        construct(target, args, newTarget) {
            const socket = Reflect.construct(target, args, newTarget);
            observe(socket);
            return socket;
        }
    });

    // Older clients expose a plain callback object and a friend array. This
    // path never touches the current client's callback Map or waits for it.
    document.addEventListener('DOMContentLoaded', () => {
        const client = window.globals2;
        const callbacks = client?.conn?.callbacks;
        if (!Array.isArray(client?.friends) || typeof callbacks?.table !== 'function') return;
        publish('welcome', { friends: client.friends, tables: [] });
        const original = callbacks.table;
        callbacks.table = function (table, ...args) {
            const result = original.call(this, table, ...args);
            if (!table) return result;
            publish('friends', client.friends);
            publish('table', {
                tableId: table.id, tableName: table.name, players: table.players,
                joined: table.joined, hasPassword: table.passwordProtected,
                phase: table.running ? 'playing' : 'pregame', maxPlayers: table.maxPlayers ?? 5
            });
            return result;
        };
    }, { once: true });
})();
