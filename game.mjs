import {WebSocketServer,WebSocket} from 'ws';
// add a max score as well - like whats the highest score the player has gotten in the game
let size = 100;
const wss = new WebSocketServer({ port: 8080 });
let players = [];
let grids = [];
const moveInterval = 1000 / 60;
let idx = 0;
const floor = Math.floor;
const random = (x) => floor(Math.random() * x);
const min = Math.min;
const max = Math.max;
const abs = Math.abs;
const ceil = Math.ceil;
const PLAYERS = 50;
const id = () => idx++;

// ---------- BINARY PROTOCOL ----------

function getSize(value) {
    if (typeof value === 'bigint') {
        if (value < 0n || value > 0xFFFFFFFFFFFFFFFFn)
            throw new RangeError('Integer out of range');
        if (value <= 0xFFn) return 1;
        if (value <= 0xFFFFn) return 2;
        if (value <= 0xFFFFFFFFn) return 4;
        return 8;
    }

    if (!Number.isSafeInteger(value) || value < 0)
        throw new RangeError('Expected a non-negative safe integer');

    if (value <= 0xFF) return 1;
    if (value <= 0xFFFF) return 2;
    if (value <= 0xFFFFFFFF) return 4;
    return 8;
}

function send(e, data) {
    let length = 1;

    for (let i = 1; i < data.length; i++) {
        length += 1 + getSize(data[i]);
    }

    const buffer = new ArrayBuffer(length);
    const view = new DataView(buffer);

    view.setUint8(0, data[0]);

    let offset = 1;

    for (let i = 1; i < data.length; i++) {
        const value = data[i];
        const bytes = getSize(value);

        view.setUint8(offset++, bytes);

        if (bytes === 1) {
            view.setUint8(offset, Number(value));
        } else if (bytes === 2) {
            view.setUint16(offset, Number(value), true);
        } else if (bytes === 4) {
            view.setUint32(offset, Number(value), true);
        } else {
            view.setBigUint64(offset, BigInt(value), true);
        }

        offset += bytes;
    }

    e.send(buffer);
}

function decode(buffer) {
    const view = new DataView(
        buffer.buffer,
        buffer.byteOffset,
        buffer.byteLength
    );

    if (view.byteLength < 1) return null;

    const type = view.getUint8(0);
    const data = [];
    let offset = 1;

    while (offset < view.byteLength) {
        const bytes = view.getUint8(offset++);

        if (![1, 2, 4, 8].includes(bytes))
            throw new Error('Invalid integer width');

        if (offset + bytes > view.byteLength)
            throw new Error('Incomplete integer');

        let value;

        if (bytes === 1) value = view.getUint8(offset);
        else if (bytes === 2) value = view.getUint16(offset, true);
        else if (bytes === 4) value = view.getUint32(offset, true);
        else value = view.getBigUint64(offset, true);

        data.push(value);
        offset += bytes;
    }

    return { type, data };
}

// ---------- GRID AND PLAYER ----------

class grid {
    constructor(x,y) {
        this.x = x;
        this.y = y;
        this.c = null;
        this.after = null;
        this.colour = null;
        this.ebjuct = {shield: null, kill: null};
        this.object = null;
        this.oe = null;
    }
}

const a = (x,y) => x * size + y;

for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
        grids.push(new grid(x, y));
    }
}

const g = (x,y) => grids[a(x,y)];

const directions = [
    [1, 0], [-1, 0], [1,1], [-1,-1],
    [0, 1], [0, -1], [-1,1], [1,-1]
];

class player {
    constructor(x,y,c,bot) {
        this.x = x;
        this.y = y;
        this.c = c;
        this.bot = bot;
        this.connect = 0;
        this.ce = null;
        this.siz = 0;
        this.id = id();
        this.score = 0;
        this.lastMove = Date.now();
        this.multiplier = {2: false, 5: false};
        this.multiplierTimer = {2: null, 5: null};
        this.kills = 0;
        this.reward = 0;
        this.territory = new Set();
        this.territoryAfter = new Set();
        this.territoryCount = 0;
        this.shieldedTiles = 0;
        this.spend = 5;
        this.kiosk = 0;
        this.k = 0;
    }
}

function movePlayer(p,dx,dy) {
    const nx = p.x + dx;
    const ny = p.y + dy;

    if (nx < 0 || nx >= size || ny < 0 || ny >= size) return;

    const grid = g(nx,ny);

    if (
        (grid.ebjuct.shield !== null && grid.c !== p.id) ||
        grid.object === 4
    ) return;

    p.x = nx;
    p.y = ny;

    if (grid.object !== null) {
        handleObject(p, grid.object);
        grid.object = null;
        grid.oe = null;
    }
}

function handleObject(p,g) {
    switch(g) {
        case 0:
            p.spend += (random(3) + 1) * (p.multiplier[2]===true?2:1) * (p.multiplier[5]===true?5:1);
            break;
        case 1:
            p.reward += (random(10) + 1) * (p.multiplier[2]===true?2:1) * (p.multiplier[5]===true?5:1);
            break;
        case 2:
            killPlayer(null,p);
            break;
        case 3:
            p.connect = 1;
            p.ce = Date.now() + 30000;
            break;
        case 4:
            break;
        case 5:
            p.multiplier[2] = true;
            p.multiplierTimer[2] = Date.now() + 30000;
            break;
        case 6:
            p.multiplier[5] = true;
            p.multiplierTimer[5] = Date.now() + 30000;
            break;
    }
}

// ---------- SPAWNING (UNCHANGED) ----------

function findSafeSpawn() {
    const total = size * size;

    const occupied = new Uint8Array(total);
    const territory = new Uint8Array(total);
    const objects = new Uint8Array(total);
    const shields = new Uint8Array(total);

    for (const p of players) {
        occupied[a(p.x, p.y)] = 1;

        for (const tile of p.territory) {
            territory[a(tile.x, tile.y)] = 1;
        }
    }

    for (let i = 0; i < total; i++) {
        const tile = grids[i];

        if (tile.object !== null) objects[i] = 1;
        if (tile.ebjuct.shield !== null) shields[i] = 1;
    }

    for (let level = 0; level < 4; level++) {
        const excluded = new Uint8Array(total);
        const danger = [];
        const available = [];

        for (let i = 0; i < total; i++) {
            const isExcluded =
                occupied[i] ||
                territory[i] ||
                (level < 3 && objects[i]) ||
                (level < 2 && shields[i]);

            if (isExcluded) {
                excluded[i] = 1;
                danger.push(i);
            } else {
                available.push(i);
            }
        }

        if (available.length === 0) continue;

        let bestDistance = -1;
        let best = [];

        for (const pos of available) {
            const x = Math.floor(pos / size);
            const y = pos % size;

            let closestDistance = Infinity;

            for (const d of danger) {
                const dx = x - Math.floor(d / size);
                const dy = y - (d % size);

                const distance = dx * dx + dy * dy;

                if (distance < closestDistance) {
                    closestDistance = distance;

                    if (closestDistance < bestDistance) break;
                }
            }

            if (closestDistance > bestDistance) {
                bestDistance = closestDistance;
                best = [pos];
            } else if (closestDistance === bestDistance) {
                best.push(pos);
            }
        }

        const chosen = best[random(best.length)];

        return {
            x: Math.floor(chosen / size),
            y: chosen % size
        };
    }

    return {
        x: random(size),
        y: random(size)
    };
}

// ---------- CONNECTION AND CLIENT MESSAGES ----------

wss.on("connection", (e) => {
    const b = players
        .filter(p => p.bot)
        .sort((a,b) => a.score - b.score)[0];

    if (b) {
        players = players.filter(p => p.id !== b.id);

        for (let i of grids) {
            if (i.c === b.id) {
                i.ebjuct.shield = null;
                i.c = null;
                i.colour = null;
                i.after = null;
            }
        }

        b.territory.clear();
        b.territoryAfter.clear();
    }

    let p = findSafeSpawn();

    const m = new player(
        p.x,
        p.y,
        [random(255),random(255),random(255)],
        0
    );

    e.player = m;
    e.id = m.id;
    players.push(m);

    //console.log("client connected");

    // Server -> client: type 0 = ID
    send(e, [0, e.id]);

    // Server -> client: type 1 = board size
    send(e, [1, size]);

    e.on("message", (message) => {
        const now = Date.now();

        if (!players.includes(e.player)) return;

        let decoded;

        try {
            decoded = decode(message);
        } catch (err) {
            console.error("Invalid client packet:", err.message);
            return;
        }

        if (!decoded) return;

        const {type, data} = decoded;

        switch (type) {
            case 0: {
                // Client -> server: viewport size.
                if (data.length !== 1) return;

                const clientSize = Number(data[0]);

                if (!Number.isSafeInteger(clientSize)) return;

                e.player.siz = max(1, min(size, ceil(clientSize)));
                break;
            }

            case 1: {
                // Client -> server: movement and shield actions.
                if (data.length !== 1) return;
                if (now - e.player.lastMove < moveInterval) return;

                const movement = Number(data[0]);

                switch (movement) {
                    case 0:
                        movePlayer(e.player, -1, 0);
                        break;

                    case 1:
                        movePlayer(e.player, 1, 0);
                        break;

                    case 2:
                        movePlayer(e.player, 0, -1);
                        break;

                    case 3:
                        movePlayer(e.player, 0, 1);
                        break;

                    case 4: {
                        const tile = g(e.player.x,e.player.y);

                        if (e.player.score <= 1) return;
                        if (tile.ebjuct.shield !== null) return;
                        if (tile.c !== e.player.id) return;
                        if (e.player.spend <= 0) return;

                        e.player.spend--;
                        tile.ebjuct.shield = 1;
                        break;
                    }

                    case 5: {
                        const tile = g(e.player.x,e.player.y);

                        if (tile.c !== e.player.id) return;

                        tile.ebjuct.shield = null;
                        break;
                    }

                    default:
                        return;
                }

                e.player.lastMove = now;
                break;
            }

            default:
                return;
        }
    });

    e.on("close",() => {
        //console.log("client disconnected");
        killPlayer(null,e.player);
    });

    e.on("error",(err) => {
        //console.log("Error: ",err);
    });
});

// ---------- INITIAL BOTS ----------

for (let i = 0; i < PLAYERS; i++) {
    let p = findSafeSpawn();

    players.push(new player(
        p.x,
        p.y,
        [random(255),random(255),random(255)],
        true
    ));
}

// ---------- VIEW ----------

function buildView(c) {
    const g = new Set();
    const p = [];

    const s = ceil(min(size,max(1,c.siz || 10)) / 2);

    const minX = max(0, c.x - s);
    const maxX = min(size - 1, c.x + s);
    const minY = max(0, c.y - s);
    const maxY = min(size - 1, c.y + s);

    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            g.add(grids[x * size + y]);
        }
    }

    for (const i of players) {
        if (abs(i.x - c.x) <= s && abs(i.y - c.y) <= s) {
            p.push(i);
        }
    }

    const scores = players
        .filter(s => s)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);

    for (let i of c.territory) {
        g.add(i);
    }

    return [p, [...g], scores];
}

// ---------- GAME SERIALIZATION ----------

function addNullable(data, value) {
    if (value === null || value === undefined) {
        data.push(0);
    } else {
        data.push(1, value);
    }
}

function addColour(data, colour) {
    if (colour === null || colour === undefined) {
        data.push(0);
    } else {
        data.push(1, colour[0], colour[1], colour[2]);
    }
}

function addTerritory(data, territory) {
    data.push(territory.size);

    for (const tile of territory) {
        data.push(a(tile.x, tile.y));
    }
}

function addPlayer(data, p) {
    data.push(p.x, p.y);

    addColour(data, p.c);

    data.push(
        p.bot ? 1 : 0,
        p.connect,
        p.multiplier[2] === true ? 1 : 0,
        p.multiplier[5] === true ? 1 : 0
    );

    addNullable(data, p.ce);
    addNullable(data, p.multiplierTimer[2]);
    addNullable(data, p.multiplierTimer[5]);

    data.push(
        p.siz,
        p.id,
        p.score,
        p.lastMove,
        p.kills,
        p.reward
    );

    addTerritory(data, p.territory);
    addTerritory(data, p.territoryAfter);

    data.push(
        p.territoryCount,
        p.shieldedTiles,
        p.spend,
        Math.round(p.kiosk * 1000000),
        p.k
    );
}

function addGrid(data, tile) {
    data.push(tile.x, tile.y);

    addNullable(data, tile.c);
    addColour(data, tile.colour);
    addNullable(data, tile.ebjuct.shield);
    addNullable(data, tile.ebjuct.kill);
    addNullable(data, tile.object);
    addNullable(data, tile.oe);
    addNullable(data, tile.after);
}

function buildViewPacket(c) {
    const [p,g,scores] = buildView(c);
    const data = [2];

    data.push(p.length);

    for (const player of p) {
        addPlayer(data, player);
    }

    data.push(g.length);

    for (const tile of g) {
        addGrid(data, tile);
    }

    data.push(scores.length);

    for (const player of scores) {
        addPlayer(data, player);
    }

    return data;
}

// ---------- TERRITORY LOGIC (UNCHANGED) ----------

function fillHollows(c,x,y) {
    if (c.length === 0) return c;

    const f = new Set();

    for (let i of c) {
        f.add(a(i.x,i.y));
    }

    let minX = size;
    let maxX = -1;
    let minY = size;
    let maxY = -1;

    for (const tile of c) {
        minX = min(minX, tile.x);
        maxX = max(maxX, tile.x);
        minY = min(minY, tile.y);
        maxY = max(maxY, tile.y);
    }

    if (x < minX || x > maxX || y < minY || y > maxY) return c;

    const inBounds = (x, y) =>
        x >= minX && x <= maxX && y >= minY && y <= maxY;

    const outside = new Set();
    const outsideQueue = [];

    function addOutside(x, y) {
        if (!inBounds(x, y)) return;

        const key = x * size + y;

        if (f.has(key) || outside.has(key)) return;

        outside.add(key);
        outsideQueue.push({ x, y });
    }

    for (let x = minX; x <= maxX; x++) {
        addOutside(x, minY);
        addOutside(x, maxY);
    }

    for (let y = minY; y <= maxY; y++) {
        addOutside(minX, y);
        addOutside(maxX, y);
    }

    while (outsideQueue.length > 0) {
        const current = outsideQueue.shift();

        for (const [dx, dy] of directions) {
            addOutside(current.x + dx, current.y + dy);
        }
    }

    const visited = new Set();
    const hollows = [];

    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            const key = a(x,y);

            if (f.has(key)) continue;
            if (outside.has(key)) continue;
            if (visited.has(key)) continue;

            const hollow = [];
            const queue = [{x,y}];

            visited.add(key);

            while (queue.length > 0) {
                const current = queue.shift();

                hollow.push(current);

                for (const [dx, dy] of directions) {
                    const nx = current.x + dx;
                    const ny = current.y + dy;

                    if (!inBounds(nx, ny)) continue;

                    const nextKey = nx * size + ny;

                    if (f.has(nextKey)) continue;
                    if (outside.has(nextKey)) continue;
                    if (visited.has(nextKey)) continue;

                    visited.add(nextKey);
                    queue.push({ x: nx, y: ny });
                }
            }

            hollows.push(hollow);
        }
    }

    let selectedHollow = null;

    for (const i of hollows) {
        if (i.some(tile => tile.x === x && tile.y === y)) {
            selectedHollow = i;
            break;
        }
    }

    if (!selectedHollow && f.has(a(x,y))) {
        for (const [dx, dy] of directions) {
            const nx = x + dx;
            const ny = y + dy;

            if (!inBounds(nx, ny)) continue;

            const key = a(nx,ny);

            for (const i of hollows) {
                if (i.some(tile => tile.x * size + tile.y === key)) {
                    selectedHollow = i;
                    break;
                }
            }

            if (selectedHollow) break;
        }
    }

    if (!selectedHollow) return c;

    const result = [...c];

    for (const i of selectedHollow) {
        result.push({
            x: i.x,
            y: i.y
        });
    }

    return result;
}

function getSection(q, start) {
    const visited = new Set();
    const section = [];
    const stack = [start];

    visited.add(start);

    while (stack.length) {
        const current = stack.pop();

        section.push(current);

        for (const [dx, dy] of directions) {
            const nx = current.x + dx;
            const ny = current.y + dy;

            if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;

            const next = grids[a(nx,ny)];

            if (next.c !== q.id || visited.has(next)) continue;

            visited.add(next);
            stack.push(next);
        }
    }

    return section;
}

function removeGrids(q, oldSection, lostTile) {
    const allowed = new Set(oldSection);

    allowed.delete(lostTile);

    const visited = new Set();
    const sections = [];

    for (const i of allowed) {
        if (i.c !== q.id || visited.has(i)) continue;

        const section = [];
        const stack = [i];

        visited.add(i);

        while (stack.length) {
            const current = stack.pop();

            section.push(current);

            for (const [dx, dy] of directions) {
                const nx = current.x + dx;
                const ny = current.y + dy;

                if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;

                const next = grids[a(nx,ny)];

                if (
                    next.c !== q.id ||
                    !allowed.has(next) ||
                    visited.has(next)
                ) continue;

                visited.add(next);
                stack.push(next);
            }
        }

        sections.push(section);
    }

    if (sections.length < 2) return;

    function distance(section) {
        let min = Infinity;

        for (const i of section) {
            const dist = Math.max(
                Math.abs(i.x - q.x),
                Math.abs(i.y - q.y)
            );

            min = Math.min(min, dist);
        }

        return min;
    }

    sections.sort((a, b) => distance(a) - distance(b));

    for (const i of sections.slice(1)) {
        for (const j of i) {
            j.after = null;
            if (!q.territoryAfter.has(j)) continue;

            j.c = null;
            j.colour = null;
            j.ebjuct.shield = null;

            q.territory.delete(j);
            q.territoryAfter.delete(j);
            q.score --;
        }
    }
}

function updateGridColours() {
    for (const p of [...players]) {
        if (!players.includes(p)) continue;

        const current = grids[a(p.x, p.y)];

        if (!current) continue;

        if (current.c !== p.id) {
            const previousOwner = players.find(
                owner => owner.id === current.c
            );

            if (previousOwner) {
                let oldSection = null;

                if (previousOwner.connect) {
                    oldSection = getSection(previousOwner, current);
                }

                previousOwner.territory.delete(current);
                previousOwner.territoryAfter.delete(current);
                previousOwner.score --;
                current.after = null;

                if (oldSection) {
                    removeGrids(previousOwner, oldSection, current);
                }
            }

            current.c = p.id;
            p.territory.add(current);
            p.score += 1 * 
                    (p.multiplier[2]===true?2:1) * 
                    (p.multiplier[5]===true?5:1);

            if (p.connect) {
                p.territoryAfter.add(current);
                current.after = p.id;
            }
        }

        current.colour = p.c;

        for (const tile of p.territoryAfter) {
            if (!p.territory.has(tile) || tile.c !== p.id) {
                p.territoryAfter.delete(tile);
                tile.after = null;
            }
        }

        if (p.connect && p.territoryAfter.size > 0) {
            const coords = [...p.territoryAfter];

            const result = fillHollows(coords, p.x, p.y);

            for (const g of result) {
                const tile = grids[a(g.x, g.y)];

                if (!tile) continue;
                if (tile.c === p.id) continue;

                const previousOwner = players.find(
                    owner => owner.id === tile.c
                );

                if (previousOwner) {
                    let oldSection = null;

                    if (previousOwner.connect) {
                        oldSection = getSection(previousOwner, tile);
                    }

                    previousOwner.territory.delete(tile);
                    previousOwner.territoryAfter.delete(tile);
                    previousOwner.score --;
                    tile.after = null;

                    if (oldSection) {
                        removeGrids(previousOwner, oldSection, tile);
                    }
                }

                tile.c = p.id;
                tile.colour = p.c;
                tile.after = p.id;
                p.territory.add(tile);
                p.score += 1 * 
                    (p.multiplier[2]===true?2:1) * 
                    (p.multiplier[5]===true?5:1);
                p.territoryAfter.add(tile);

                for (const i of [...players]) {
                    if (i === p) continue;

                    if (i.x === g.x && i.y === g.y) {
                        killPlayer(p, i);
                    }
                }
            }
        }
    }
}

// ---------- DEATH AND COLLISIONS (UNCHANGED) ----------

function killPlayer(live = null, die) {
    const start = performance.now();

    if (!die || !players.includes(die)) return;

    const t1 = performance.now();

    for (const tile of grids) {
        if (tile.c !== die.id) continue;
        tile.after = null;
        tile.ebjuct.shield = null;
        tile.c = null;
        tile.colour = null;
    }

    const t2 = performance.now();

    if (live && players.includes(live) && live !== die) {
        live.reward += (Math.ceil(die.score / 10)) * (live.multiplier[2]===true?2:1) * (live.multiplier[5]===true?5:1);
        live.kills++;
        live.k = 1;
    }

    die.territory.clear();
    die.territoryAfter.clear();
    die.territoryCount = 0;
    die.shieldedTiles = 0;

    const t3 = performance.now();

    const pos = findSafeSpawn();

    const t4 = performance.now();

    if (die.bot) {
        die.x = pos.x;
        die.y = pos.y;
        die.score = 0;
        die.connect = 0;
        die.ce = null;
        die.multiplier = {2: null, 5: null};
        die.multiplierTimer = {2: null, 5: null};
        die.territory = new Set();
        die.territoryAfter = new Set();
        die.territoryCount = 0;
        die.shieldedTiles = 0;
        die.kiosk = 0;
        die.k = 0;
        die.siz = 0;
        die.reward = 0;
        die.kills = 0;
        die.spend = 5;
        die.lastMove = Date.now();

    } else {
        players = players.filter(p => p !== die);

        players.push(new player(
            pos.x,
            pos.y,
            [random(255), random(255), random(255)],
            true
        ));

        setTimeout(() => {
            for (const client of wss.clients) {
                if (client.player === die) {
                    client.close();
                    break;
                }
            }
        }, 10000);
    }

    const t5 = performance.now();

    //console.log({
     //   gridCleanup: (t2 - t1).toFixed(2),
   //     rewardsAndTerritory: (t3 - t2).toFixed(2),
     //   spawnCall: (t4 - t3).toFixed(2),
     //   replacement: (t5 - t4).toFixed(2),
      //  total: (t5 - start).toFixed(2)
    //});
}

function checkCollisions() {
    const start = performance.now();

    const positions = new Map();

    for (const p of players) {
        const key = p.x * size + p.y;

        if (!positions.has(key)) {
            positions.set(key, []);
        }

        positions.get(key).push(p);
    }

    const afterPositions = performance.now();

    const deaths = [];

    for (const group of positions.values()) {
        if (group.length < 2) continue;

        group.sort((a, b) =>
            b.score - a.score || b.id - a.id
        );

        const winner = group[0];

        for (let i = 1; i < group.length; i++) {
            deaths.push({
                winner,
                loser: group[i]
            });
        }
    }

    const afterDetection = performance.now();

    const deadIds = new Set();
    let killTime = 0;

    for (const { winner, loser } of deaths) {
        if (deadIds.has(loser.id)) continue;
        if (!players.some(p => p.id === loser.id)) continue;
        if (deadIds.has(winner.id)) continue;
        if (!players.some(p => p.id === winner.id)) continue;

        deadIds.add(loser.id);

        const t = performance.now();

        killPlayer(winner, loser);

        killTime += performance.now() - t;
    }

    const end = performance.now();

    if (end - start > 10) {
        //console.log({
         //   players: players.length,
       //     collisions: deaths.length,
       //     positionBuilding: (afterPositions - start).toFixed(2),
        //    collisionDetection: (afterDetection - afterPositions).toFixed(2),
       //     deathProcessing: killTime.toFixed(2),
            total: (end - start).toFixed(2)
       // });
    }
}

// ---------- MAIN GAME LOOP ----------

setInterval(() => {
    const start = performance.now();
    const now = Date.now();

    for (const p of [...players]) {
        if (!players.includes(p)) continue;

if (p.connect === 1 && now >= p.ce) {
    p.connect = 0;
    p.ce = null;

    for (const tile of p.territoryAfter) {
        if (tile.after === p.id) {
            tile.after = null;
        }
    }

    p.territoryAfter.clear();
}

if (p.multiplier[2] === true && now >= p.multiplierTimer[2]) {
    p.multiplier[2] = false;
    p.multiplierTimer[2] = null;
}
if (p.multiplier[5] === true && now >= p.multiplierTimer[5]) {
    p.multiplier[5] = false;
    p.multiplierTimer[5] = null;
}

        if (p.score <= 100) {
            p.kiosk = 0;
            p.k = 0;
        }

        if (p.k && p.score > 100) {
            p.kiosk += p.score / 10000;
        }

        p.territoryCount = p.territory.size;

        // if (now - p.lastMove > 60000) {
        //     killPlayer(null, p);
        // }
    }

    const afterPlayers = performance.now();

    checkCollisions();

    const afterCollisions = performance.now();

    updateGridColours();

    const afterTerritory = performance.now();

    const total = afterTerritory - start;

    if (total > 15) {
        //console.log({
      //      mainLoop: total.toFixed(2),
    //       playerUpdates: (afterPlayers - start).toFixed(2),
      //      collisions: (afterCollisions - afterPlayers).toFixed(2),
     //       territory: (afterTerritory - afterCollisions).toFixed(2)
     //   });
    }
}, 1000 / 60);

// ---------- BINARY GAME UPDATES ----------

let lastUpdate = performance.now();

setInterval(() => {
    const now = performance.now();
    const delay = now - lastUpdate;

    lastUpdate = now;

    if (delay > 75) {
        //console.log("WEBSOCKET UPDATE DELAY:", delay.toFixed(2), "ms");
    }

    for (const client of wss.clients) {
        if (
            client.readyState === WebSocket.OPEN
        ) {
            send(client, buildViewPacket(client.player));
        }
    }
}, 1000 / 20);

// ---------- BOT MOVEMENT ----------

setInterval(() => {
    for (const p of [...players]) {
        if (!p.bot || !players.includes(p)) continue;

        const dir = random(4);

        if (dir === 0) {
            movePlayer(p, -1, 0);
        } else if (dir === 1) {
            movePlayer(p, 1, 0);
        } else if (dir === 2) {
            movePlayer(p, 0, -1);
        } else {
            movePlayer(p, 0, 1);
        }

        p.lastMove = Date.now();
    }
}, 1000 / 10);

// ---------- STATISTICS AND OBJECT SPAWNING ----------

setInterval(() => {
    const now = Date.now();

    const scores = players.map(p => p.score);

    //console.log(
     //   "players:",
      //  players.length,
       // "max:",
       // scores.length ? Math.max(...scores) : 0,
       // "min:",
       // scores.length ? Math.min(...scores) : 0
   // );

    //console.log(
       // process.memoryUsage().heapUsed / 1000 / 1000,
    //    "MB"
    //);

    const positions = new Set(
        players.map(p => a(p.x, p.y))
    );

    const available = grids.filter(tile =>
        tile.c === null &&
        tile.object === null &&
        !positions.has(a(tile.x, tile.y)) &&
        Object.values(tile.ebjuct).every(value => value === null)
    );

    if (available.length > 0) {
        const tile = available[random(available.length)];

        tile.object = random(7);
        tile.oe = now + 60000;

        //console.log(
         //   "object spawned at",
        //    tile.x,
         //   tile.y,
       //     "type",
         //   tile.object
        //);
    }

    for (const tile of grids) {
        if (tile.object !== null && now >= tile.oe) {
            tile.object = null;
            tile.oe = null;
        }
    }
}, 5000);