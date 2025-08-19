// Basic JS dungeon crawler using 32x32 tiles

const TILE_SIZE = 32; // tileset-dungeon is 32px tiles
const CANVAS_WIDTH = 512; // 16 tiles wide
const CANVAS_HEIGHT = 384; // 12 tiles high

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
  const map = new Array(height).fill(0).map(() => new Array(width).fill(1)); // 1=wall,0=floor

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
        map[y][x] = 0;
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
      if (map[y][x] === 0) { start = { x, y }; y = height; break; }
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

  const player = {
    x: start.x * TILE_SIZE + TILE_SIZE / 2,
    y: start.y * TILE_SIZE + TILE_SIZE / 2,
    radius: 10,
    speed: 120, // px/sec
    frame: 0,
    frameTime: 0,
  };

  const monsters = [];
  // place a few bats and slimes on floor tiles
  for (let y = 0; y < mapHeight; y++) {
    for (let x = 0; x < mapWidth; x++) {
      if (map[y][x] !== 0) continue;
      if (Math.random() < 0.02) monsters.push({ type: 'bat', x: x * TILE_SIZE + 16, y: y * TILE_SIZE + 16, phase: Math.random() * Math.PI * 2 });
      else if (Math.random() < 0.015) monsters.push({ type: 'slime', x: x * TILE_SIZE + 16, y: y * TILE_SIZE + 16, wobble: Math.random() * Math.PI * 2 });
    }
  }

  function isWall(px, py) {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= mapWidth || ty >= mapHeight) return true;
    return map[ty][tx] === 1;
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

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // Update
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft') || keys.has('a')) dx -= 1;
    if (keys.has('ArrowRight') || keys.has('d')) dx += 1;
    if (keys.has('ArrowUp') || keys.has('w')) dy -= 1;
    if (keys.has('ArrowDown') || keys.has('s')) dy += 1;
    if (dx !== 0 && dy !== 0) { const inv = 1 / Math.sqrt(2); dx *= inv; dy *= inv; }
    moveWithCollision(player, dx * player.speed, dy * player.speed, dt);

    player.frameTime += dt;
    if (player.frameTime > 0.15) {
      player.frame = (player.frame + 1) % 4; // knight has 4 frames in first row
      player.frameTime = 0;
    }

    // Monsters simple motion
    for (const m of monsters) {
      if (m.type === 'bat') {
        m.phase += dt * 2;
        m.y += Math.sin(m.phase) * 10 * dt;
      } else if (m.type === 'slime') {
        m.wobble += dt * 2;
      }
    }

    // Render
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Draw map: use a couple of tiles indices: assume 0 floor at tile index 1, wall index 28 etc
    // We will pick representative floor and wall from the tileset visually: floor near top-left, wall bricks below.
    const floorIndex = 1; // visually decent floor
    const wallIndex = 28; // wall block
    for (let y = 0; y < mapHeight; y++) {
      for (let x = 0; x < mapWidth; x++) {
        const dxp = x * TILE_SIZE;
        const dyp = y * TILE_SIZE;
        drawTile(tilesImg, map[y][x] === 1 ? wallIndex : floorIndex, dxp, dyp);
      }
    }

    // Draw player using 27x22 frames packed in a grid; animate across first row
    const kCols = knightFrames.cols;
    const kIndex = player.frame; // use frames 0..3 from first row
    const drawW = 28;
    const drawH = Math.round(drawW * (knightFrames.h / knightFrames.w));
    drawSpriteFrame(
      knightImg,
      knightFrames.w,
      knightFrames.h,
      kIndex,
      player.x - drawW / 2,
      player.y - drawH / 2,
      drawW,
      drawH
    );

    // Draw monsters
    for (const m of monsters) {
      if (m.type === 'bat') {
        // bat.png 64x32: 16x16 frames in a 4x2 grid; use only first-row 4 frames (0..3)
        const batFrameW = 16;
        const batFrameH = 16;
        const frame = Math.floor((now / 100) % 4); // 4-frame loop
        const index = frame; // row 0
        drawSpriteFrame(batImg, batFrameW, batFrameH, index, m.x - 16, m.y - 16, 32, 32);
      } else {
        // slime.png 96x96: 24x24 frames in a 4x4 grid; use first row (4 frames)
        const slimeFrameW = 24;
        const slimeFrameH = 24;
        const slimeCols = Math.floor(slimeImg.width / slimeFrameW); // 4
        const frame = Math.floor((now / 200) % slimeCols); // 0..3
        const index = frame; // row 0
        drawSpriteFrame(slimeImg, slimeFrameW, slimeFrameH, index, m.x - 16, m.y - 16, 32, 32);
      }
    }

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
}

main();


