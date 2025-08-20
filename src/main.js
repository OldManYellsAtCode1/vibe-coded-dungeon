// Basic JS dungeon crawler using 32x32 tiles

const TILE_SIZE = 32; // tileset-dungeon is 32px tiles
const CANVAS_WIDTH = 512; // 16 tiles wide
const CANVAS_HEIGHT = 384; // 12 tiles high
// Map tile ids
const TILE_FLOOR = 0;
const TILE_WALL = 1;

// Combat tuning
const PLAYER_MAX_HP = 5;
const PLAYER_ATTACK_DAMAGE = 2;
const PLAYER_ATTACK_RANGE = 36; // pixels radius from player center (50% bigger)
const PLAYER_ATTACK_COOLDOWN_SEC = 0.35;
const PLAYER_ATTACK_ANIM_SEC = 0.25; // duration of attack animation
const PLAYER_ATTACK_FRAMES = 3; // number of frames in attack row

const BAT_MAX_HP = 2;
const BAT_DAMAGE = 1;
const BAT_MELEE_RANGE = 16;
const BAT_ATTACK_COOLDOWN_SEC = 0.7;

const SLIME_MAX_HP = 4;
const SLIME_DAMAGE = 1;
const SLIME_MELEE_RANGE = 18;
const SLIME_ATTACK_COOLDOWN_SEC = 0.9;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Load images
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Simple PRNG for deterministic world
function createRandom(seed) {
  let s = seed >>> 0;
  return () => {
    // xorshift32
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17; s >>>= 0;
    s ^= s << 5;  s >>>= 0;
    return (s >>> 0) / 0xFFFFFFFF;
  };
}

// Simple dungeon map with rooms and corridors
function generateMap(width, height, seed = 12345) {
  const rand = createRandom(seed);
  const map = new Array(height).fill(0).map(() => new Array(width).fill(TILE_WALL)); // TILE_WALL vs TILE_FLOOR

  const rooms = [];
  const numRooms = 10;
  for (let i = 0; i < numRooms; i++) {
    const rw = 4 + Math.floor(rand() * 5);
    const rh = 4 + Math.floor(rand() * 5);
    const rx = 1 + Math.floor(rand() * (width - rw - 2));
    const ry = 1 + Math.floor(rand() * (height - rh - 2));
    rooms.push({ x: rx, y: ry, w: rw, h: rh });
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        map[y][x] = TILE_FLOOR;
      }
    }
  }

  // Connect rooms with corridors
  rooms.sort((a, b) => a.x - b.x);
  for (let i = 0; i < rooms.length - 1; i++) {
    const a = rooms[i];
    const b = rooms[i + 1];
    const x1 = Math.floor(a.x + a.w / 2);
    const y1 = Math.floor(a.y + a.h / 2);
    const x2 = Math.floor(b.x + b.w / 2);
    const y2 = Math.floor(b.y + b.h / 2);

    // carve horizontal
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) map[y1][x] = 0;
    // carve vertical
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) map[y][x2] = 0;
  }

  // Pick a start floor tile
  let start = { x: 2, y: 2 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (map[y][x] === TILE_FLOOR) { start = { x, y }; y = height; break; }
    }
  }
  return { map, start };
}

// Keyboard input
const keys = new Set();
window.addEventListener('keydown', (e) => keys.add(e.key));
window.addEventListener('keyup', (e) => keys.delete(e.key));

// Sprite helpers
function drawTile(img, tileIndex, dx, dy) {
  const tilesPerRow = img.width / TILE_SIZE;
  const sx = (tileIndex % tilesPerRow) * TILE_SIZE;
  const sy = Math.floor(tileIndex / tilesPerRow) * TILE_SIZE;
  ctx.drawImage(img, sx, sy, TILE_SIZE, TILE_SIZE, dx, dy, TILE_SIZE, TILE_SIZE);
}
// Draw a frame from a spritesheet with known frame size
function drawSpriteFrame(img, frameWidth, frameHeight, frameIndex, dx, dy, dw = frameWidth, dh = frameHeight) {
  const cols = Math.floor(img.width / frameWidth);
  const sx = (frameIndex % cols) * frameWidth;
  const sy = Math.floor(frameIndex / cols) * frameHeight;
  ctx.drawImage(img, sx, sy, frameWidth, frameHeight, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
}
// Draw frame anchored at a given point with optional horizontal flip
function drawSpriteAnchored(options) {
  const {
    img,
    frameWidth,
    frameHeight,
    frameIndex,
    worldX,
    worldY,
    destWidth,
    destHeight,
    anchorX = frameWidth / 2,
    anchorY = frameHeight / 2,
    flipX = false,
    nudgeX = 0,
  } = options;
  const cols = Math.floor(img.width / frameWidth);
  const sx = (frameIndex % cols) * frameWidth;
  const sy = Math.floor(frameIndex / cols) * frameHeight;
  const scaleX = destWidth / frameWidth;
  const scaleY = destHeight / frameHeight;
  ctx.save();
  ctx.translate(Math.round(worldX + nudgeX), Math.round(worldY));
  ctx.scale(flipX ? -scaleX : scaleX, scaleY);
  ctx.drawImage(img, sx, sy, frameWidth, frameHeight, -anchorX, -anchorY, frameWidth, frameHeight);
  ctx.restore();
}

async function main() {
  const [tilesImg, knightImg, batImg, slimeImg] = await Promise.all([
    loadImage('assets/tileset-dungeon.png'),
    loadImage('assets/knight-sheet.png'),
    loadImage('assets/bat.png'),
    loadImage('assets/slime.png'),
  ]);

  // Knight spritesheet uses tight frames: 27x22 per cell
  const knightFrames = {
    w: 27,
    h: 22,
    cols: Math.floor(knightImg.width / 27),
    rows: Math.floor(knightImg.height / 22),
  };

  const mapWidth = Math.floor(CANVAS_WIDTH / TILE_SIZE);
  const mapHeight = Math.floor(CANVAS_HEIGHT / TILE_SIZE);

  const { map, start } = generateMap(mapWidth, mapHeight, Math.floor(Math.random() * 1e9));
  // Precompute list of floor tiles for quick random targets
  const floorTiles = [];
  for (let ty = 0; ty < mapHeight; ty++) {
    for (let tx = 0; tx < mapWidth; tx++) {
      if (map[ty][tx] === TILE_FLOOR) floorTiles.push({ tx, ty });
    }
  }

  // Track consumed collectibles (e.g. mushrooms) per tile
  const consumedCollectibleAt = new Set(); // keys like `${tx},${ty}`
  let score = 0;

  // Tile variant helpers (indices chosen for this tileset; adjust if needed)
  const FLOOR_VARIANTS = [81];
  const FLOOR_DECALS = [6, 7, 22, 23, 37, 38, 39];
  const WALL_TOP_VARIANTS = [1, 3, 72, 88];
  const WALL_BODY_VARIANTS = [33, 29, 73, 74];
  // Treat only this decal as a mushroom (healing collectible)
  const MUSHROOM_DECAL_INDICES = [23];
  // Treat this decal as a crystal (score collectible)
  const CRYSTAL_DECAL_INDICES = [37];

  function hash2(x, y) {
    let h = (x * 374761393) ^ (y * 668265263);
    h = (h ^ (h >>> 13)) >>> 0;
    return h;
  }

  function chooseFloorIndex(x, y) {
    const h = hash2(x, y);
    const base = FLOOR_VARIANTS[h % FLOOR_VARIANTS.length];
    const decal = (h >>> 8) % 5 === 0 ? FLOOR_DECALS[(h >>> 16) % FLOOR_DECALS.length] : null;
    return { base, decal };
  }

  function chooseWallIndex(x, y) {
    const belowIsFloor = y + 1 < mapHeight && map[y + 1][x] === TILE_FLOOR;
    const h = hash2(x, y);
    if (belowIsFloor) return WALL_TOP_VARIANTS[h % WALL_TOP_VARIANTS.length];
    return WALL_BODY_VARIANTS[h % WALL_BODY_VARIANTS.length];
  }

  const player = {
    x: start.x * TILE_SIZE + TILE_SIZE / 2,
    y: start.y * TILE_SIZE + TILE_SIZE / 2,
    radius: 10,
    speed: 120, // px/sec
    frame: 0,
    frameTime: 0,
    facing: 1, // 1 = right, -1 = left
    hp: PLAYER_MAX_HP,
    maxHp: PLAYER_MAX_HP,
    attackTimer: 0,
    attackAnim: 0,
    healFlash: 0,
  };

  const monsters = [];
  // place a few bats and slimes on floor tiles
  for (let y = 0; y < mapHeight; y++) {
    for (let x = 0; x < mapWidth; x++) {
      if (map[y][x] !== TILE_FLOOR) continue;
      if (Math.random() < 0.02) {
        monsters.push({
          type: 'bat',
          x: x * TILE_SIZE + 16,
          y: y * TILE_SIZE + 16,
          radius: 8,
          speed: 70,
          bobPhase: Math.random() * Math.PI * 2,
          drawYOffset: 0,
          path: [],
          targetTile: null,
          retargetAt: 0,
          hp: BAT_MAX_HP,
          maxHp: BAT_MAX_HP,
          attackTimer: 0,
          meleeRange: BAT_MELEE_RANGE,
          damage: BAT_DAMAGE,
        });
      } else if (Math.random() < 0.015) {
        monsters.push({
          type: 'slime',
          x: x * TILE_SIZE + 16,
          y: y * TILE_SIZE + 16,
          radius: 10,
          speed: 50,
          wobble: Math.random() * Math.PI * 2,
          path: [],
          targetTile: null,
          retargetAt: 0,
          hp: SLIME_MAX_HP,
          maxHp: SLIME_MAX_HP,
          attackTimer: 0,
          meleeRange: SLIME_MELEE_RANGE,
          damage: SLIME_DAMAGE,
        });
      }
    }
  }

  function isWall(px, py) {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= mapWidth || ty >= mapHeight) return true;
    return map[ty][tx] === TILE_WALL;
  }

  function moveWithCollision(entity, dx, dy, dt) {
    const nx = entity.x + dx * dt;
    const ny = entity.y + dy * dt;

    // Check collisions using circle vs grid walls
    const r = entity.radius;
    // Horizontal sweep
    if (!isWall(nx - r, entity.y) && !isWall(nx + r, entity.y)) entity.x = nx;
    // Vertical sweep
    if (!isWall(entity.x, ny - r) && !isWall(entity.x, ny + r)) entity.y = ny;
  }

  // Math helpers
  function distanceSquared(ax, ay, bx, by) {
    const dx = ax - bx; const dy = ay - by; return dx * dx + dy * dy;
  }

  // Damage helpers
  function damageMonster(monster, amount) {
    if (!monster || monster.hp <= 0) return;
    monster.hp = Math.max(0, monster.hp - amount);
    monster.hitFlash = 0.12; // seconds
    if (monster.hp === 0) monster.dead = true;
  }
  function damagePlayer(amount) {
    if (isGameOver) return;
    player.hp = Math.max(0, player.hp - amount);
    player.hitFlash = 0.12;
    if (player.hp === 0) isGameOver = true;
  }

  // Grid helpers for pathfinding
  function toTile(px, py) {
    return { tx: Math.floor(px / TILE_SIZE), ty: Math.floor(py / TILE_SIZE) };
  }
  function tileCenter(tx, ty) {
    return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
  }
  function getNeighbors(tx, ty) {
    const n = [];
    if (tx > 0 && map[ty][tx - 1] === TILE_FLOOR) n.push({ tx: tx - 1, ty });
    if (tx < mapWidth - 1 && map[ty][tx + 1] === TILE_FLOOR) n.push({ tx: tx + 1, ty });
    if (ty > 0 && map[ty - 1][tx] === TILE_FLOOR) n.push({ tx, ty: ty - 1 });
    if (ty < mapHeight - 1 && map[ty + 1][tx] === TILE_FLOOR) n.push({ tx, ty: ty + 1 });
    return n;
  }
  function findPath(startTile, goalTile) {
    // BFS on the small grid; returns array of tiles from start->goal (inclusive)
    const key = (t) => `${t.tx},${t.ty}`;
    const queue = [startTile];
    const cameFrom = new Map();
    const visited = new Set([key(startTile)]);
    while (queue.length) {
      const cur = queue.shift();
      if (cur.tx === goalTile.tx && cur.ty === goalTile.ty) {
        // reconstruct
        const path = [cur];
        let k = key(cur);
        while (cameFrom.has(k)) {
          const prev = cameFrom.get(k);
          path.push(prev);
          k = key(prev);
        }
        path.reverse();
        return path;
      }
      for (const nb of getNeighbors(cur.tx, cur.ty)) {
        const nk = key(nb);
        if (visited.has(nk)) continue;
        visited.add(nk);
        cameFrom.set(nk, cur);
        queue.push(nb);
      }
    }
    return [];
  }
  function pickRandomFloorTile() {
    if (floorTiles.length === 0) return null;
    const i = Math.floor(Math.random() * floorTiles.length);
    return floorTiles[i];
  }

  // Input → normalized movement vector
  function getMovementVectorFromKeys() {
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) dx -= 1;
    if (keys.has('ArrowRight') || keys.has('d')) dx += 1;
    if (keys.has('ArrowUp') || keys.has('w')) dy -= 1;
    if (keys.has('ArrowDown') || keys.has('s')) dy += 1;
    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.sqrt(2);
      dx *= inv; dy *= inv;
    }
    return { dx, dy };
  }

  // Update functions
  function updatePlayer(dt) {
    const { dx, dy } = getMovementVectorFromKeys();
    moveWithCollision(player, dx * player.speed, dy * player.speed, dt);
    if (dx !== 0) player.facing = dx < 0 ? -1 : 1;
    if (player.attackTimer > 0) player.attackTimer -= dt;
    if (player.attackAnim > 0) player.attackAnim -= dt;
    if (player.healFlash > 0) player.healFlash -= dt;
    player.frameTime += dt;
    if (player.frameTime > 0.15) {
      player.frame = (player.frame + 1) % 4; // 4 frames for knight
      player.frameTime = 0;
    }

    // Player attack input (Space)
    const attackPressed = keys.has(' ') || keys.has('Space');
    if (attackPressed && player.attackTimer <= 0 && !isGameOver) {
      const rangeSq = PLAYER_ATTACK_RANGE * PLAYER_ATTACK_RANGE;
      for (const m of monsters) {
        if (m.dead) continue;
        if (distanceSquared(player.x, player.y, m.x, m.y) <= rangeSq) {
          damageMonster(m, PLAYER_ATTACK_DAMAGE);
        }
      }
      player.attackTimer = PLAYER_ATTACK_COOLDOWN_SEC;
      player.attackAnim = PLAYER_ATTACK_ANIM_SEC;
    }

    // Heal when stepping on a mushroom decal (once per tile)
    const { tx, ty } = toTile(player.x, player.y);
    if (tx >= 0 && ty >= 0 && tx < mapWidth && ty < mapHeight) {
      const f = chooseFloorIndex(tx, ty);
      if (f.decal != null && MUSHROOM_DECAL_INDICES.includes(f.decal)) {
        const key = `${tx},${ty}`;
        if (!consumedCollectibleAt.has(key)) {
          if (player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 1);
            player.healFlash = 0.25;
          }
          consumedCollectibleAt.add(key);
        }
      }
      // Gain score when stepping on a crystal decal (once per tile)
      if (f.decal != null && CRYSTAL_DECAL_INDICES.includes(f.decal)) {
        const key = `${tx},${ty}`;
        if (!consumedCollectibleAt.has(key)) {
          score += 10;
          consumedCollectibleAt.add(key);
        }
      }
    }
  }

  function updateMonsters(dt) {
    const nowMs = performance.now();
    for (const m of monsters) {
      if (m.dead) continue;
      // visual motions
      if (m.type === 'bat') {
        m.bobPhase += dt * 4;
        m.drawYOffset = Math.sin(m.bobPhase) * 3;
      } else if (m.type === 'slime') {
        m.wobble += dt * 2;
      }
      if (m.hitFlash && m.hitFlash > 0) m.hitFlash -= dt;
      if (m.attackTimer && m.attackTimer > 0) m.attackTimer -= dt;

      // path assignment/retargeting
      const needTarget = !m.targetTile || !m.path || m.path.length === 0 || nowMs >= m.retargetAt;
      if (needTarget) {
        const startTile = toTile(m.x, m.y);
        let goalTile = pickRandomFloorTile();
        // Avoid same tile
        let safety = 0;
        while (goalTile && goalTile.tx === startTile.tx && goalTile.ty === startTile.ty && safety < 5) {
          goalTile = pickRandomFloorTile();
          safety++;
        }
        if (goalTile) {
          const path = findPath(startTile, goalTile);
          m.path = path;
          m.targetTile = goalTile;
          m.retargetAt = nowMs + 4000 + Math.random() * 4000; // 4-8s
        }
      }

      // follow path if present
      if (m.path && m.path.length > 0) {
        // Ensure first waypoint is current or next tile
        let waypoint = m.path[0];
        const { x: wx, y: wy } = tileCenter(waypoint.tx, waypoint.ty);
        const dx = wx - m.x;
        const dy = wy - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 3) {
          // reached this tile
          m.path.shift();
        } else {
          const inv = 1 / Math.max(1e-6, dist);
          const vx = dx * inv * m.speed;
          const vy = dy * inv * m.speed;
          moveWithCollision(m, vx, vy, dt);
        }
      }

      // Simple aggro: if close to player, walk directly toward and try melee
      const aggroRangePx = 96;
      if (distanceSquared(m.x, m.y, player.x, player.y) <= aggroRangePx * aggroRangePx && !isGameOver) {
        const dirX = player.x - m.x;
        const dirY = player.y - m.y;
        const len = Math.hypot(dirX, dirY) || 1;
        const vx = (dirX / len) * m.speed;
        const vy = (dirY / len) * m.speed;
        moveWithCollision(m, vx, vy, dt);

        // Attack if in range
        const meleeRange = m.meleeRange || 16;
        if (distanceSquared(m.x, m.y, player.x, player.y) <= meleeRange * meleeRange) {
          if (m.attackTimer <= 0) {
            damagePlayer(m.damage || 1);
            m.attackTimer = m.type === 'bat' ? BAT_ATTACK_COOLDOWN_SEC : SLIME_ATTACK_COOLDOWN_SEC;
          }
        }
      }
    }

    // Remove dead monsters
    for (let i = monsters.length - 1; i >= 0; i--) {
      if (monsters[i].dead) monsters.splice(i, 1);
    }
  }

  // Render helpers
  function drawMap() {
    for (let y = 0; y < mapHeight; y++) {
      for (let x = 0; x < mapWidth; x++) {
        const dxp = x * TILE_SIZE;
        const dyp = y * TILE_SIZE;
        const f = chooseFloorIndex(x, y);
        // Draw base floor everywhere to fill gaps
        drawTile(tilesImg, f.base, dxp, dyp);
        if (map[y][x] === TILE_FLOOR && f.decal != null) {
          const key = `${x},${y}`;
          const isMushroom = MUSHROOM_DECAL_INDICES.includes(f.decal);
          const isCrystal = CRYSTAL_DECAL_INDICES.includes(f.decal);
          const isConsumable = isMushroom || isCrystal;
          const eaten = consumedCollectibleAt.has(key);
          if (!isConsumable || (isConsumable && !eaten)) {
            drawTile(tilesImg, f.decal, dxp, dyp);
          }
        }
        if (map[y][x] === TILE_WALL) {
          const w = chooseWallIndex(x, y);
          drawTile(tilesImg, w, dxp, dyp);
        }
      }
    }
  }

  function drawPlayer() {
    const kCols = knightFrames.cols;
    const kRows = knightFrames.rows;
    // Choose frame and row based on attack state
    let row = 0;
    let col = player.frame; // 0..3 for walk/idle
    if (player.attackAnim > 0) {
      const attackRow = kRows >= 3 ? 2 : (kRows >= 2 ? 1 : 0); // prefer row 2; fallback to 1, else 0
      row = attackRow;
      const t = 1 - Math.max(0, Math.min(1, player.attackAnim / PLAYER_ATTACK_ANIM_SEC));
      const framesInRow = Math.min(PLAYER_ATTACK_FRAMES, kCols); // animate across up to configured frames
      col = Math.min(framesInRow - 1, Math.floor(t * framesInRow));
    }
    const kIndex = row * kCols + (col % kCols);
    const drawW = 36;
    const drawH = Math.round(drawW * (knightFrames.h / knightFrames.w));
    const FLIP_NUDGE_PX = -8; // small corrective nudge to counter visual asymmetry when flipped
    // Heal flash effect behind player
    if (player.healFlash && player.healFlash > 0) {
      const a = Math.min(1, player.healFlash / 0.25);
      ctx.save();
      ctx.globalAlpha = a * 0.6;
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(Math.round(player.x), Math.round(player.y + 3), 11 + (1 - a) * 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawSpriteAnchored({
      img: knightImg,
      frameWidth: knightFrames.w,
      frameHeight: knightFrames.h,
      frameIndex: kIndex,
      worldX: player.x,
      worldY: player.y,
      destWidth: drawW,
      destHeight: drawH,
      anchorX: knightFrames.w / 2,
      anchorY: knightFrames.h / 2,
      flipX: player.facing === -1,
      nudgeX: player.facing === -1 ? FLIP_NUDGE_PX : 0,
    });
  }

  function drawMonsters(now) {
    for (const m of monsters) {
      const flashAlpha = m.hitFlash && m.hitFlash > 0 ? Math.min(0.5, m.hitFlash / 0.12) : 0;
      if (m.type === 'bat') {
        const batFrameW = 16;
        const batFrameH = 16;
        const frame = Math.floor((now / 100) % 4);
        if (flashAlpha > 0) { ctx.save(); ctx.globalAlpha = 1 - flashAlpha; }
        drawSpriteFrame(batImg, batFrameW, batFrameH, frame, m.x - 16, m.y - 16 + (m.drawYOffset || 0), 32, 32);
        if (flashAlpha > 0) ctx.restore();
      } else {
        const slimeFrameW = 24;
        const slimeFrameH = 24;
        const slimeCols = Math.floor(slimeImg.width / slimeFrameW);
        const frame = Math.floor((now / 200) % slimeCols);
        const index = frame;
        // Apply wobble-based squash and stretch around slime center
        const s = Math.sin(m.wobble || 0);
        const scaleY = 1 + 0.12 * s;
        const scaleX = 1 - 0.12 * s;
        const bob = Math.sin((m.wobble || 0) * 2) * 1.5;
        ctx.save(); if (flashAlpha > 0) ctx.globalAlpha = 1 - flashAlpha;
        ctx.translate(Math.round(m.x), Math.round(m.y + bob));
        ctx.scale(scaleX, scaleY);
        drawSpriteFrame(slimeImg, slimeFrameW, slimeFrameH, index, -16, -16, 32, 32);
        ctx.restore();
      }

      // Health bar
      const barW = 24, barH = 3;
      const hx = Math.round(m.x - barW / 2);
      const hy = Math.round(m.y - 22);
      ctx.fillStyle = '#320d0d';
      ctx.fillRect(hx, hy, barW, barH);
      ctx.fillStyle = '#ef4444';
      const w = Math.round((m.hp / m.maxHp) * barW);
      ctx.fillRect(hx, hy, w, barH);
    }
  }

  // UI / HUD (inside main so it can access player)
  function drawHud() {
    // Player HP bar
    const pad = 8;
    const barW = 100, barH = 8;
    ctx.fillStyle = '#111827';
    ctx.fillRect(pad - 1, pad - 1, barW + 2, barH + 2);
    ctx.fillStyle = '#374151';
    ctx.fillRect(pad, pad, barW, barH);
    ctx.fillStyle = '#10b981';
    const hpW = Math.round((player.hp / player.maxHp) * barW);
    ctx.fillRect(pad, pad, hpW, barH);

    // Score text (top-right)
    ctx.fillStyle = '#e5e7eb';
    ctx.font = 'bold 14px ui-sans-serif, system-ui, -apple-system, Segoe UI';
    ctx.textAlign = 'right';
    ctx.fillText(`Score ${score}`, CANVAS_WIDTH - pad, pad + 12);

    if (isGameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.fillStyle = '#e5e7eb';
      ctx.font = 'bold 20px ui-sans-serif, system-ui, -apple-system, Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillText('You died - press R to restart', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
    }
  }

  function render(now) {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    drawMap();
    drawPlayer();
    drawMonsters(now);
    drawHud();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    updatePlayer(dt);
    updateMonsters(dt);
    render(now);
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}

main();

let isGameOver = false;

// Restart on R when dead
window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') {
    if (isGameOver) {
      location.reload();
    }
  }
});

