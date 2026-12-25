import { WebSocketServer,WebSocket } from 'ws';
let size = 50;
const wss = new WebSocketServer({ port: 8080 });
let players = [];
let objects = new Set();
let grids = [];
let biggerGrids = [];
let idx = 0;
const floor = Math.floor;
const random = (x) => floor(Math.random() * x);
const time = 1000/60;
function id() {
  return idx++;
}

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
    this.moveInterval = 1000 / 60;
    this.lastMove = Date.now();
    this.kills = 0;
    this.reward = 0;
    this.territory = new Set();
    this.territoryAfter =  new Set();
    this.territoryCount = 0;
    this.shieldedTiles = 0; // for later when setting killing traps.
    this.spend = 5;
    this.kiosk = 0;
    this.k = 0;
  }
}

function movePlayer(player, dx, dy) {
  const nx = player.x + dx;
  const ny = player.y + dy;
  if (nx < 0 || nx >= size || ny < 0 || ny >= size) return;
  const grid = grids[nx * size + ny];
  if (grid.ebjuct.shield !== null && grid.c !== player.id || grid.object === 4) return;
  player.x = nx;
  player.y = ny;
  if (grid.object !== null) {
    handleObject(player, grid.object);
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
    // 4 i guess
  }
}

function findSafeSpawn() {
  let best = [];
  let bestDist = -1;

  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {

      let minDist = Infinity;

      for (const grid of grids) {
        if (grid.c === null) continue;

        const dist =
          Math.abs(x - grid.x) +
          Math.abs(y - grid.y);

        minDist = Math.min(minDist, dist);
      }

      for (const p of players) {
        const dist =
          Math.abs(x - p.x) +
          Math.abs(y - p.y);

        minDist = Math.min(minDist, dist);
      }

      if (minDist > bestDist) {
        bestDist = minDist;
        best = [{ x, y }];
      } else if (minDist === bestDist) {
        best.push({ x, y });
      }
    }
  }

  return best[Math.floor(Math.random() * best.length)];
}

function getMoveInterval(p) {
  let base = time;

  base *= (p.score <= 500)
    ? Math.max(1, Math.floor(p.score / 100))
    : 5;

  return base;
}

wss.on("connection", (e) => {
const bot = players
  .filter(p => p.bot)
  .sort((a, b) => a.score - b.score)[0];

if (bot) {
  players = players.filter(p => p.id !== bot.id);

  for (const grid of grids) {
    if (grid.c === bot.id) {
      grid.ebjuct.shield = null;
      grid.c = null;
      grid.colour = null;
    }
  }

  bot.territory.clear();
  bot.territoryAfter.clear();
}
  let pos = findSafeSpawn();
  const mplayer = new player(pos.x, pos.y, [Math.floor(Math.random()*255), Math.floor(Math.random()*255), Math.floor(Math.random()*255)], 0);
  e.player = mplayer;
  e.id = mplayer.id;
  players.push(mplayer);
  console.log("client connected");
  e.send(JSON.stringify({type: "id", id: e.id}));
  e.send(JSON.stringify({type: "size", siz: size}));
e.on("message", (m) => {
  const now = Date.now();
  if (m.length > 3) {
let data;

try {
  data = JSON.parse(m.toString());
} catch {
  return;
}
if (data.type === "join") {
  if (Number.isFinite(data.size)) {
    e.player.siz = Math.max(1, Math.min(size, Math.ceil(data.size)));
  }
}
    return;
  } 
  if (!players.includes(e.player)) return;
    if (now - e.player.lastMove < getMoveInterval(e.player)) {
      return;
    } 
  if (m.length === 1) {
    // Movement cooldown only


    const b = m[0];
    const map = [-1, 0, 1, null];

    const dx = map[(b >> 2) & 3];
    const dy = map[b & 3];

    if (dx === null || dy === null) return;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;

    movePlayer(e.player, dx, dy);
    

  } else if (m.length === 2) {
    const grid = grids[e.player.x * size + e.player.y];

    // Place shield
    if (m[0] === 0 && m[1] === 0) {
      if (e.player.score <= 1) return;
      if (grid.shield !== null) return;
      if (grid.c !== e.player.id) return;
if (e.player.spend <= 0) return;

e.player.spend--;
grid.ebjuct.shield = 1;

    // Remove shield (no refund)
    } else if (m[0] === 255 && m[1] === 255) {
      if (grid.c !== e.player.id) return;
      grid.ebjuct.shield = null;
    }
  }
e.player.lastMove = now;});

    e.on("close", () => {
      console.log("client disconnected");
      killPlayer(null,e.player)
  });
});

for (let i = 0; i < 10; i++) {
  let pos = findSafeSpawn();
  players.push(new player(pos.x, pos.y, [Math.floor(Math.random()*255), Math.floor(Math.random()*255), Math.floor(Math.random()*255)], 1));
}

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

  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      grids.push(new grid(i, j));
    }
  }

function buildSnapshot(c) {
  const g = new Set();
  const p = [];
  const s = Math.ceil(
  Math.min(size, Math.max(1, c.siz || 10)) / 2
);
  const minX = Math.max(0, c.x - s);
  const maxX = Math.min(size - 1, c.x + s);
  const minY = Math.max(0, c.y - s);
  const maxY = Math.min(size - 1, c.y + s);

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      g.add(grids[x * size + y]);
    }
  }

  for (const i of players) {
    if (
      Math.abs(i.x - c.x) <= s &&
      Math.abs(i.y - c.y) <= s
    ) {
      p.push(i);
    }

  }
  const scores = players
    .filter(s => s) // skip dead/no-name
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
for (const grid of c.territory) {
  g.add(grid);
}

  return [p, [...g], scores];
}

function fillHollows(coords, clickX, clickY) {
  if (coords.length === 0) return coords;

  const filled = new Set(coords.map(c => `${c.x},${c.y}`));

  const xs = coords.map(c => c.x);
  const ys = coords.map(c => c.y);

  const minX = Math.min(...xs) - 1;
  const maxX = Math.max(...xs) + 1;
  const minY = Math.min(...ys) - 1;
  const maxY = Math.max(...ys) + 1;

  const visited = new Set();
  const dirs = [
    [1, 0], [-1, 0],
    [0, 1], [0, -1]
  ];

  // Flood fill outside
  const queue = [[minX, minY]];
  visited.add(`${minX},${minY}`);

  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];

    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;

      if (
        nx < minX || nx > maxX ||
        ny < minY || ny > maxY ||
        filled.has(key) ||
        visited.has(key)
      ) continue;

      visited.add(key);
      queue.push([nx, ny]);
    }
  }

  // Find which hollow region was clicked
  let start = null;
  const clickKey = `${clickX},${clickY}`;

  if (!filled.has(clickKey) && !visited.has(clickKey)) {
    start = [clickX, clickY];
  } else if (filled.has(clickKey)) {
    // If border clicked, find an adjacent hollow
    for (const [dx, dy] of dirs) {
      const nx = clickX + dx;
      const ny = clickY + dy;
      const key = `${nx},${ny}`;

      if (!filled.has(key) && !visited.has(key)) {
        start = [nx, ny];
        break;
      }
    }
  }

  if (!start) return coords;

  // Flood fill ONLY the selected hollow
  const region = [start];
  const regionVisited = new Set([`${start[0]},${start[1]}`]);

  for (let head = 0; head < region.length; head++) {
    const [x, y] = region[head];

    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;

      if (
        nx < minX || nx > maxX ||
        ny < minY || ny > maxY ||
        filled.has(key) ||
        visited.has(key) ||
        regionVisited.has(key)
      ) continue;

      regionVisited.add(key);
      region.push([nx, ny]);
    }
  }

  // Add only selected region
  for (const [x, y] of region) {
    coords.push({ x, y });
  }

  return coords;
}


function updateGridColours() {
  for (const p of players) {
    const current = grids[p.x * size + p.y];

    // Claim the player's current position
    if (current.c !== p.id) {
      const previousOwner = players.find(owner => owner.id === current.c);

      if (previousOwner) {
        previousOwner.territory.delete(current);
        previousOwner.territoryAfter.delete(current);
      }

      current.c = p.id;
      p.territory.add(current);

      if (p.connect) {
        p.territoryAfter.add(current);
      }
    }

    current.colour = p.c;

    // Keep only tiles still owned by this player
    for (const tile of p.territoryAfter) {
      if (!p.territory.has(tile)) {
        p.territoryAfter.delete(tile);
      }
    }

    // Automatically capture enclosed territory
    if (p.connect && p.territoryAfter.size > 0) {
      const coords = [...p.territoryAfter];

      const result = fillHollows(coords, p.x, p.y);

      for (const g of result) {
        const tile = grids[g.x * size + g.y];

        if (tile.c === p.id) continue;

        const previousOwner = players.find(
          owner => owner.id === tile.c
        );

        if (previousOwner) {
          previousOwner.territory.delete(tile);
          previousOwner.territoryAfter.delete(tile);
        }

        tile.c = p.id;
        tile.colour = p.c;

        p.territory.add(tile);
        p.territoryAfter.add(tile);
        for (const i of players) {if (i == p) continue;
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

setInterval(() => {
  const now = Date.now();

  // 1. Update tile ownership.
  updateGridColours();

  // 2. Update territory counts and scores BEFORE collisions.
  for (const i of [...players]) {

    // Redeem kiosk
    if (i.score <= 100) {
      i.kiosk = 0;
      i.k = 0;
    }

    // Accumulate kiosk only while marked as kiosking
    if (i.k && i.score > 100) {
      i.kiosk += i.score / 10000;
    }

    i.territoryCount = i.territory.size;

    i.score = Math.ceil(
      i.reward +
      i.territoryCount -
      i.kiosk
    );

    // Kill inactive players.
    if (now - i.lastMove > 60000) {
      killPlayer(null, i);
    }
  }

  // 3. Resolve collisions using the updated scores.
  checkCollisions();

}, 1000 / 60);

setInterval(() => {
    wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({type: "update", data: buildSnapshot(client.player)}));
    }
  });
},1000/20);

setInterval(() => {
  for (let i of players) {
    if (i.bot) {
      let dir = Math.floor(Math.random()*4);
      if (dir === 0) {
        movePlayer(i, -1, 0);
      } else if (dir === 1) {
        movePlayer(i, 1, 0);
      } else if (dir === 2) {
        movePlayer(i, 0, -1);
      } else if (dir === 3) {
        movePlayer(i, 0, 1);
      }
      i.lastMove = Date.now();
    }
  }
}, 1000/10);

setInterval(() => {
  const scores = players.map(p => p.score);
const now = Date.now();
  console.log(
    "players:",
    players.length,
    "max:",
    Math.max(...scores),
    "min:",
    Math.min(...scores)
  );
  console.log(
  process.memoryUsage().heapUsed / 1024 / 1024,"MiB"
);
let r = grids[random(grids.length)];

// Update connect timers
for (const p of players) {
  if (p.connect === 1 && now >= p.ce) {
    p.connect = 0;
    p.ce = null;
    p.territoryAfter.clear();
  }
}

// Spawn only if NO player occupies the tile
const occupied = players.some(p => p.x === r.x && p.y === r.y);

if (!occupied) {
  r.object = random(5);
  r.oe = now + 60000;
  console.log("object spawned at", r.x, r.y, "type", r.object);
}

for (const grid of grids) {
  if (grid.object !== null && now >= grid.oe) {
    grid.object = null;
    grid.oe = null;
  }
}
// let the timers last up to 5 seconds more for now
}, 5000);