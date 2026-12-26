import {WebSocketServer,WebSocket} from 'ws';
let size = 50;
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
const time = 1000/60;
const PLAYERS = 10;
const id = () => idx++;
class grid {
    constructor(x,y) {
        this.x = x;
        this.y = y;
        this.c = null;
        this.colour = null;
        this.shield = null;
        this.ebjuct = {shield: null, kill: null};
        this.object = null;
        this.oe = null;
    }
}
const a = (x,y) => x * size + y;
for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) grids.push(new grid(x, y));
const g = (x,y) => grids[a(x,y)];
const directions = [
  [1, 0], [-1, 0],
  [0, 1], [0, -1]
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
        p.spend += random(3) + 1;
        break;
    case 1:
        p.reward += random(10) + 1;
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
  }
}

function findSafeSpawn() {// for later: do reduction of pieces. first check everything. if full, land on occupied tile that is not player or object
    let best = [];
    let bestDistance = -1;

    const occupied = new Set(
        players.map(p => a(p.x, p.y))
    );

    for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
            const candidate = g(x, y);
            const key = a(x, y);

            // Exclude unsafe spawn positions.
            if (occupied.has(key)) continue;
            if (candidate.object !== null) continue;
            if (candidate.c !== null) continue;
            if (Object.values(candidate.ebjuct).some(v => v !== null)) continue;

            let minDistance = Infinity;

            // Distance from all owned tiles.
            for (const tile of grids) {
                if (tile.c === null) continue;

                const distance =
                    abs(x - tile.x) +
                    abs(y - tile.y);

                minDistance = min(minDistance, distance);
            }

            // Distance from all players.
            for (const p of players) {
                const distance =
                    abs(x - p.x) +
                    abs(y - p.y);

                minDistance = min(minDistance, distance);
            }

            if (minDistance > bestDistance) {
                bestDistance = minDistance;
                best = [{ x, y }];
            } else if (minDistance === bestDistance) {
                best.push({ x, y });
            }
        }
    }

    if (best.length === 0) return null;

    return best[random(best.length)];
}

wss.on("connection", (e) => {
    const b = players
        .filter(p => p.bot)
        .sort((a,b) => a.score - b.score)[0]
    if (b) {
        players = players.filter(p => p.id !== b.id);
        for (let i of grids) {
            if (i.c === b.id) {
                i.ebjuct.shield = null;
                i.c = null;
                i.colour = null;
            }
        }
        b.territory.clear();
        b.territoryAfter.clear();
    }
    let p = findSafeSpawn();
    const m = new player(p.x,p.y,[random(255),random(255),random(255)], 0);
    e.player = m;
    e.id = m.id;
    players.push(m);
    console.log("client connected");
    e.send(JSON.stringify({type: "id", id: e.id}));
    e.send(JSON.stringify({type: "size", siz: size}));
    e.on("message", (m) => {
        const now = Date.now();
        if (m.length > 3) {
            let d;
            try {
                d = JSON.parse(m.toString());
            } catch {
                return;
            }
            if (d.type === "join") {
                if (Number.isFinite(d.size)) {
                    e.player.siz = max(1, min(size, ceil(d.size)));
                }
            }
            return;
        }
        if (!players.includes(e.player)) return;
        if (now - e.player.lastMove < moveInterval) return;
        if (m.length === 1) {
            const b = m[0];
            const map = [-1, 0, 1, null];
            const dx = map[(b >> 2) & 3];
            const dy = map[b & 3];
            if (dx === null || dy === null) return;
            if (dx === 0 && dy === 0) return;
            movePlayer(e.player, dx, dy);
        } else if (m.length === 2) {
            const tile = g(e.player.x,e.player.y);
            if (m[0] === 0 && m[1] === 0) {
                if (e.player.score <= 1) return;
                if (tile.ebjuct.shield !== null) return;
                if (tile.c !== e.player.id) return;
                if (e.player.spend <= 0) return;
                e.player.spend--;
                tile.ebjuct.shield = 1;
            } else if (m[0] === 255 && m[1] === 255) {
                if (tile.c !== e.player.id) return;
                tile.ebjuct.shield = null;
            }
        }
        e.player.lastMove = now;
    });
    e.on("close",() => {
        console.log("client disconnected");
        killPlayer(null,e.player);
    });
    // leave malformed messages for now and let them be movements
    // 10 seconds is intentional for no messages
});

for (let i = 0; i < PLAYERS; i++) {
    let p = findSafeSpawn();
    players.push(new player(p.x,p.y,[random(255),random(255),random(255)], true));
}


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
    for (const i of players) if (abs(i.x - c.x) <= s && abs(i.y - c.y) <= s) p.push(i);
    const scores = players
        .filter(s => s)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
    for (let i of c.territory) {
        g.add(i);
    }
    return [p, [...g], scores];
}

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
    const inBounds = (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY;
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
        if (
            i.some(tile =>
            tile.x === x && tile.y === y
            )
        ) {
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
                if (
                    i.some(
                        tile =>
                        tile.x * size + tile.y === key
                    )
                ) {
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
            j.c = null;
            j.colour = null;
            j.ebjuct.shield = null;
            q.territory.delete(j);
            q.territoryAfter.delete(j);
        }
    }
}

function updateGridColours() {
  for (const p of [...players]) {
    if (!players.includes(p)) continue;

    const current = grids[a(p.x, p.y)];
    if (!current) continue;

    // Claim the player's current position.
    if (current.c !== p.id) {
      const previousOwner = players.find(
        owner => owner.id === current.c
      );

      if (previousOwner) {
        let oldSection = null;

        // Find the original section before losing the tile.
        if (previousOwner.connect) {
          oldSection = getSection(previousOwner, current);
        }

        previousOwner.territory.delete(current);
        previousOwner.territoryAfter.delete(current);

        // Check whether losing this tile split the section.
        if (oldSection) {
          removeGrids(previousOwner, oldSection, current);
        }
      }

      current.c = p.id;
      p.territory.add(current);

      if (p.connect) {
        p.territoryAfter.add(current);
      }
    }

    current.colour = p.c;

    // Keep only tiles still owned by this player.
    for (const tile of p.territoryAfter) {
      if (!p.territory.has(tile) || tile.c !== p.id) {
        p.territoryAfter.delete(tile);
      }
    }

    // Automatically capture enclosed territory.
    // territoryAfter triggers capture; territory defines the boundary.
    if (p.connect && p.territoryAfter.size > 0) {
      const coords = [...p.territory];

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

          // Find the original section before taking this tile.
          if (previousOwner.connect) {
            oldSection = getSection(previousOwner, tile);
          }

          previousOwner.territory.delete(tile);
          previousOwner.territoryAfter.delete(tile);

          // Apply the cutting mechanic.
          if (oldSection) {
            removeGrids(previousOwner, oldSection, tile);
          }
        }

        // Transfer ownership.
        tile.c = p.id;
        tile.colour = p.c;

        p.territory.add(tile);
        p.territoryAfter.add(tile);

        // Kill players standing on captured tiles.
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

function killPlayer(live=null,die) {
  if (!die || !players.some(p => p.id === die.id)) return;
  for (const grid of grids) {
    if (grid.c === die.id) {
      grid.ebjuct.shield = null;
      grid.c = null;
      grid.colour = null;
    }
  }
if (live) {
  live.reward += Math.ceil(die.score / 10);
  live.kills += 1;
  live.k = 1; // start kiosking
}

die.territory.clear();
if (die.bot) {
  let pos = findSafeSpawn();
  die.x = pos.x;
  die.y = pos.y;
  die.score = 0;
  die.connect = 0;
die.ce = null;
die.territoryAfter = new Set();
die.kiosk = 0;
die.k = 0;
die.siz = 0;
die.reward = 0;
die.kills = 0;
die.spend = 0;
    die.moveInterval = 1000 / 60;
die.lastMove = Date.now();
    die.territory = new Set();
    die.territoryCount = 0;
    die.shieldedTiles = 0; // for later when setting killing traps.
} else {
  players = players.filter(p => p.id !== die.id);
  let pos = findSafeSpawn();
  players.push(new player(pos.x, pos.y, [Math.floor(Math.random()*255), Math.floor(Math.random()*255), Math.floor(Math.random()*255)], 1));
  setTimeout(() => {
    for (const client of wss.clients) {
      if (client.player?.id === die.id) {
        client.close();
        break;
      }
    }
  },10000); // let players have 10 seconds to still send messages.
}

}

function checkCollisions() {
  const positions = new Map();

  // Group players by their current position.
  for (const p of players) {
    const key = p.x * size + p.y;

    if (!positions.has(key)) {
      positions.set(key, []);
    }

    positions.get(key).push(p);
  }

  // Determine all collisions before applying any deaths.
  const deaths = [];

  for (const group of positions.values()) {
    if (group.length < 2) continue;

    // Highest score wins; ties go to the newest (highest ID).
    group.sort((a, b) => b.score - a.score || b.id - a.id);

    const winner = group[0];

    for (let i = 1; i < group.length; i++) {
      deaths.push({
        winner,
        loser: group[i]
      });
    }
  }

  // Track players already killed so each player dies at most once.
  const deadIds = new Set();

  for (const { winner, loser } of deaths) {
    if (deadIds.has(loser.id)) continue;

    // Ignore players already removed from the active player list.
    if (!players.some(p => p.id === loser.id)) continue;

    // Don't award points to a winner who has already died.
    if (deadIds.has(winner.id)) continue;
    if (!players.some(p => p.id === winner.id)) continue;

    deadIds.add(loser.id);
    killPlayer(winner, loser);
  }
}
// Main game loop: 60 ticks per second.
setInterval(() => {
    const now = Date.now();

    for (const p of [...players]) {
        if (!players.includes(p)) continue;

        // Expire connect mode.
        if (p.connect === 1 && now >= p.ce) {
            p.connect = 0;
            p.ce = null;
            p.territoryAfter.clear();
        }

        // Redeem kiosk.
        if (p.score <= 100) {
            p.kiosk = 0;
            p.k = 0;
        }

        // Accumulate kiosk while active.
        if (p.k && p.score > 100) {
            p.kiosk += p.score / 10000;
        }

        // Update territory count.
        p.territoryCount = p.territory.size;

        // Calculate score.
        p.score = Math.ceil(
            p.reward +
            p.territoryCount -
            p.kiosk
        );

        // Kill inactive players.
        if (now - p.lastMove > 60000) {
            killPlayer(null, p);
        }
    }

    // Resolve collisions.
    checkCollisions();

    // Update territory and capture enclosed areas.
    updateGridColours();

}, 1000 / 60);


// Send game updates: 20 times per second.
setInterval(() => {
    for (const client of wss.clients) {
        if (
            client.readyState === WebSocket.OPEN &&
            client.player &&
            players.includes(client.player)
        ) {
            client.send(JSON.stringify({
                type: "update",
                data: buildView(client.player)
            }));
        }
    }
}, 1000 / 20);


// Bot movement: 10 times per second.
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


// Statistics and object spawning: every 5 seconds.
setInterval(() => {
    const now = Date.now();

    // Display statistics.
    const scores = players.map(p => p.score);

    console.log(
        "players:",
        players.length,
        "max:",
        scores.length ? Math.max(...scores) : 0,
        "min:",
        scores.length ? Math.min(...scores) : 0
    );

    console.log(
        process.memoryUsage().heapUsed / 1000 / 1000,
        "MB"
    );

    // Find available object spawn positions.
    const positions = new Set(
        players.map(p => a(p.x, p.y))
    );

    const available = grids.filter(tile =>
        tile.c === null &&
        tile.object === null &&
        !positions.has(a(tile.x, tile.y)) &&
        Object.values(tile.ebjuct).every(value => value === null)
    );

    // Spawn a random object if a suitable position exists.
    if (available.length > 0) {
        const tile = available[random(available.length)];

        tile.object = random(5);
        tile.oe = now + 60000;

        console.log(
            "object spawned at",
            tile.x,
            tile.y,
            "type",
            tile.object
        );
    }

    // Remove expired objects.
    for (const tile of grids) {
        if (tile.object !== null && now >= tile.oe) {
            tile.object = null;
            tile.oe = null;
        }
    }

}, 5000);