const list = new Intl.ListFormat('en');

function describe(table) {
    const name = table.tableName.trim() || `Table #${table.tableId}`;
    const count = table.players.length;
    return `${name} (${count} player${count === 1 ? '' : 's'})`;
}

function open(table) {
    return table && !table.joined && !table.full && !table.hasPassword;
}

export function lobbyAlert(table, settings) {
    const friends = table.friends.filter(name => !settings.mutedFriends.includes(name));
    if (settings.friendNotifications && friends.length) {
        return {
            title: 'Friend activity on hanab.live',
            message: `${list.format(friends)} joined a table\n${describe(table)}`,
            priority: 1
        };
    }
    if (settings.allTablesNotifications && open(table)) {
        return { title: 'Open table on hanab.live', message: describe(table), priority: 0 };
    }
}

// Name/count edits may update an existing alert. Only a new arrival or a
// newly available table should bring a dismissed notification back.
export function shouldCreate(table, previous, settings) {
    if (previous?.joined) return false;
    const friendJoined = settings.friendNotifications && table.friends.some(name =>
        !settings.mutedFriends.includes(name) && !previous?.players.includes(name)
    );
    return friendJoined || (settings.allTablesNotifications && open(table) && !open(previous));
}

export function preGameAlert(table, previous) {
    if (!previous?.joined) return;
    const joined = table.players.filter(name => !previous.players.includes(name));
    const left = previous.players.filter(name => !table.players.includes(name));
    const changes = [];
    if (joined.length) changes.push(`${list.format(joined)} joined`);
    if (left.length) changes.push(`${list.format(left)} left`);
    if (!changes.length) return;
    return {
        title: 'Pre-game activity on hanab.live',
        message: `${changes.join(', ')}\n${describe(table)}`,
        priority: 1
    };
}

export function isVisible(table, url) {
    if (!url) return false;
    const { pathname, hash } = new URL(url);
    const path = pathname.replace(/\/$/, '');
    if (table.joined) return path === `/pre-game/${table.tableId}`;
    return path === '/lobby' && !hash.startsWith('#history');
}
