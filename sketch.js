let s;
let grids = [];
let id = null;
let players = [];
let leaderboard = [];
let size;

let ghost;

// ---------- BINARY PROTOCOL ----------

function getSize(value) {
    if (typeof value === "bigint") {
        if (value < 0n || value > 0xFFFFFFFFFFFFFFFFn)
            throw new RangeError("Integer out of range");

        if (value <= 0xFFn) return 1;
        if (value <= 0xFFFFn) return 2;
        if (value <= 0xFFFFFFFFn) return 4;

        return 8;
    }

    if (!Number.isSafeInteger(value) || value < 0)
        throw new RangeError("Expected a non-negative safe integer");

    if (value <= 0xFF) return 1;
    if (value <= 0xFFFF) return 2;
    if (value <= 0xFFFFFFFF) return 4;

    return 8;
}

function send(data) {
    if (!s || s.readyState !== WebSocket.OPEN) return;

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

    s.send(buffer);
}

function decode(input) {
    const view = new DataView(input);

    if (view.byteLength < 1) return null;

    const type = view.getUint8(0);
    const data = [];
    let offset = 1;

    while (offset < view.byteLength) {
        const bytes = view.getUint8(offset++);

        if (![1, 2, 4, 8].includes(bytes))
            throw new Error("Invalid integer width");

        if (offset + bytes > view.byteLength)
            throw new Error("Incomplete integer");

        let value;

        if (bytes === 1) {
            value = view.getUint8(offset);
        } else if (bytes === 2) {
            value = view.getUint16(offset, true);
        } else if (bytes === 4) {
            value = view.getUint32(offset, true);
        } else {
            value = view.getBigUint64(offset, true);

            if (value <= BigInt(Number.MAX_SAFE_INTEGER)) {
                value = Number(value);
            }
        }

        data.push(value);
        offset += bytes;
    }

    return { type, data };
}

// ---------- GAME PACKET READER ----------

function createReader(data) {
    let index = 0;

    function read() {
        if (index >= data.length) {
            throw new Error("Unexpected end of game packet");
        }

        return data[index++];
    }

    function nullable() {
        if (read() === 0) return null;
        return read();
    }

    function colour() {
        if (read() === 0) return null;

        return [
            read(),
            read(),
            read()
        ];
    }

    function territory() {
        const count = read();
        const result = new Set();

        for (let i = 0; i < count; i++) {
            result.add(read());
        }

        return result;
    }

    function player() {
        const p = {};

        p.x = read();
        p.y = read();
        p.c = colour();

        p.bot = read() === 1;
        p.connect = read();
        p.multiplier = {
            2: read() === 1,
            5: read() === 1
        };
        p.ce = nullable();
        p.multiplierTimer = {
            2: nullable(),
            5: nullable()
        };

        p.siz = read();
        p.id = read();
        p.score = read();
        p.lastMove = read();
        p.kills = read();
        p.reward = read();

        p.territory = territory();
        p.territoryAfter = territory();

        p.territoryCount = read();
        p.shieldedTiles = read();
        p.spend = read();
        p.kiosk = read() / 1000000;
        p.k = read();

        return p;
    }

    function grid() {
        const tile = {};

        tile.x = read();
        tile.y = read();

        tile.c = nullable();
        tile.colour = colour();

        tile.ebjuct = {
            shield: nullable(),
            kill: nullable()
        };

        tile.object = nullable();
        tile.oe = nullable();
        tile.after = nullable();

        return tile;
    }

    function finish() {
        if (index !== data.length) {
            throw new Error("Unexpected extra game packet data");
        }
    }

    return {
        read,
        player,
        grid,
        finish
    };
}

function decodeGame(data) {
    const reader = createReader(data);

    const playerCount = reader.read();
    const newPlayers = [];

    for (let i = 0; i < playerCount; i++) {
        newPlayers.push(reader.player());
    }

    const gridCount = reader.read();
    const newGrids = [];

    for (let i = 0; i < gridCount; i++) {
        newGrids.push(reader.grid());
    }

    const leaderboardCount = reader.read();
    const newLeaderboard = [];

    for (let i = 0; i < leaderboardCount; i++) {
        newLeaderboard.push(reader.player());
    }

    reader.finish();

    players = newPlayers;
    grids = newGrids;
    leaderboard = newLeaderboard;
}

// ---------- CONNECTION ----------

function setup() {
    createCanvas(windowWidth, windowHeight);


}


function e() {
        (async () => {
        try {
            const server = document.getElementById("server").value;
            let rr;

            if (server === "home") {
                rr = "ws://localhost:8080";
            } else if (server === "render") {
                rr = "wss://test-ixft.onrender.com";
            } else if (server === "here") {
                const r = await fetch(
                    "https://12-on-top.github.io/test/current_tunnel.txt"
                );

                if (!r.ok) throw new Error(`HTTP ${r.status}`);

                rr = (await r.text())
                    .trim()
                    .replace(/^https:/, "wss:");
            } else {
                throw new Error(`Unknown server: ${server}`);
            }

            function connect() {

                console.log("Connecting to:", rr);

                try {
                    s = new WebSocket(rr);
                    s.binaryType = "arraybuffer";
                } catch (err) {
                    console.error(err);
                    return;
                }

                s.onopen = (event) => {
                    loop()
                    console.log("Connected to server:", event);

                    // Client -> server: type 0 = viewport size.
                    send([
                        0,
                        Math.ceil(Math.max(width, height) / 50) + 2
                    ]);
                };

                s.onmessage = (event) => {
                    try {
                        const decoded = decode(event.data);

                        if (!decoded) return;

                        const { type, data } = decoded;

                        switch (type) {
                            case 0:
                                // Server -> client: player ID.
                                id = data[0];
                                break;

                            case 1:
                                // Server -> client: board size.
                                size = data[0];
                                break;

                            case 2:
                                // Server -> client: game update.
                                decodeGame(data);
                                break;
                        }
                    } catch (err) {
                        console.error("Invalid server packet:", err);
                    }
                };

                s.onerror = (event) => {
                    console.error("WebSocket error:", event);
                };

                s.onclose = (event) => {
                    console.log("Disconnected:", event.code);
                };
            }

            connect();
        } catch (err) {
            console.error(err);
        }
    })();
}
// ---------- DRAW ----------
let p;
function draw() {
    if (s && s.readyState === WebSocket.OPEN) {
if (p) {
    p.remove();
    p = null;
}
        loop();
        background(255);

        const me = players.find(p => p.id === id);

        if (me) ghost = me;

        if (!ghost) {
            fill(0);
            textAlign(CENTER, CENTER);
            text("Loading player...", width / 2, height / 2);
            return;
        }

        push();

        translate(
            width / 2 - ghost.x * 50 - 25,
            height / 2 - ghost.y * 50 - 25
        );

        for (const i of grids) {
            push();

            translate(i.x * 50, i.y * 50);

            fill(color(...(i.colour ?? [255, 255, 255])));
            if (i.after) stroke(...(i.colour ?? [255, 0, 0]))
            rect(0, 0, 50, 50);

            if (i.ebjuct.shield) {
                textAlign(CENTER);
                fill(255);
                textSize(20);
                text("X", 25, 25);
            }
            let t;
            if (i.object !== null) {
                switch (i.object) {case 0: t = "S";case 1: t = "R";break;case 2: t = "K";break;case 3: t = "C";break;case 4: t = "SS";break;case 5: t = "x2";break;case 6: t = "x5";break;default: t = i.object;}
// S is spend, R is reward, K is kill, C is connect, SS cannot go, x2 is multiplier 2, x5 is multiplier 5
                textAlign(CENTER);
                fill(0);
                textSize(20);
                text(t, 25, 25);
            }

            pop();
        }

        stroke(255);

        for (const i of players) {
            fill(color(...(i.c ?? [255, 0, 0])));

            rect(i.x * 50, i.y * 50, 50, 50);

            if (i.id === id) {
                fill(255);
                circle(i.x * 50 + 25, i.y * 50 + 25, 10);
            }
        }

        pop();

        push();

        fill(0);

        if (!me) {
            fill(255, 0, 0);
            text("YOU DIED", 10, 35);
        }

        pop();

        push();

        translate(210, 25);

        fill(255, 0, 0);
        square(0, 0, size);

        for (let i of grids) {
            if (i.c === ghost.id) {
                point(i.x, i.y);
            }
        }

        pop();

        push();

        textAlign(LEFT, TOP);
        textSize(20);
        push();
        fill(255,150);
        square(5, 5, 150);
        pop();
        text(`Score: ${ghost.score}`, 10, 10);
        text(`Kills: ${ghost.kills}`, 10, 30);
        text(`Territory: ${ghost.territoryCount}`, 10, 50);

        if (ghost.ce) {
            text(
                `Connect timer: ${((ghost.ce - Date.now()) / 1000).toFixed(1)}`,
                10,
                70
            );
        }

        if (ghost.multiplier[2]) {
            text(
                `Multiplier 2: ${((ghost.multiplierTimer[2] - Date.now()) / 1000).toFixed(1)}`,
                10,
                90
            );
        }

        if (ghost.multiplier[5]) {
            text(
                `Multiplier 5: ${((ghost.multiplierTimer[5] - Date.now()) / 1000).toFixed(1)}`,
                10,
                110
            );
        }

        text(`Spend: ${ghost.spend}`, 10, 130);

        pop();

        push();

        noStroke();

        fill(0, 0, 0, 190);
        rect(270, 8, 122, 166);

        fill(255);

        textAlign(LEFT, TOP);
        textSize(11);
        text("Leaderboard:", 276, 14);

        textSize(10);

        for (let i = 0; i < leaderboard.length; i++) {
            const entry = leaderboard[i];
            const y = 34 + i * 13;

            fill(color(...(entry.c ?? [255, 255, 255])));

            textAlign(LEFT, TOP);

            text(
                `${i + 1}. P${entry.id}${entry.id === id ? " (you)" : ""}`,
                286,
                y
            );

            textAlign(RIGHT, TOP);
            text(entry.score, 387, y);
        }

        pop();

} else {
    noLoop();
    background(255);

    if (!p) {
        p = createP(`<label for="server" style="height:70px;width:160px;font-size:50px">Choose a server:</label>
<select id="server" style="height:60px;width:160px;font-size:50px">
    <option value="home">Home</option>
    <option value="render">Render</option>
    <option value="here">Here</option>
</select><br>
<button onclick="e()" style="height:70px;width:160px;font-size:50px">Play</button>`);

        p.position(0, 0);
    }
}
}

// ---------- MOVEMENT AND SHIELDS ----------

function sendMove(movement) {
    // Client -> server: type 1 = movement.
    send([1, movement]);
}

function placeShield() {
    sendMove(4);
}

function removeShield() {
    sendMove(5);
}

function keyPressed() {
    if (key === LEFT_ARROW) {
        sendMove(0);
    } else if (key === RIGHT_ARROW) {
        sendMove(1);
    } else if (key === UP_ARROW) {
        sendMove(2);
    } else if (key === DOWN_ARROW) {
        sendMove(3);
    } else if (key === "s") {
        placeShield();
    } else if (key === "r") {
        removeShield();
    }
}

function windowResized() {
    resizeCanvas(windowWidth, windowHeight);

    // Client -> server: type 0 = updated viewport size.
    send([
        0,
        Math.ceil(Math.max(width, height) / 50) + 2
    ]);
}