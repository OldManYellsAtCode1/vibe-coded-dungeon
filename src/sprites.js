export function drawTile(ctx, img, tileIndex, dx, dy, tileSize = 32) {
  const tilesPerRow = img.width / tileSize;
  const sx = (tileIndex % tilesPerRow) * tileSize;
  const sy = Math.floor(tileIndex / tilesPerRow) * tileSize;
  ctx.drawImage(img, sx, sy, tileSize, tileSize, dx, dy, tileSize, tileSize);
}

export function drawSpriteFrame(ctx, img, frameWidth, frameHeight, frameIndex, dx, dy, dw = frameWidth, dh = frameHeight) {
  const cols = Math.floor(img.width / frameWidth);
  const sx = (frameIndex % cols) * frameWidth;
  const sy = Math.floor(frameIndex / cols) * frameHeight;
  ctx.drawImage(img, sx, sy, frameWidth, frameHeight, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
}

export function drawSpriteAnchored(ctx, options) {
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


