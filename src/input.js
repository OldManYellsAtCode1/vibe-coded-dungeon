export const keys = new Set();
export function initKeyboard() {
  window.addEventListener('keydown', (e) => keys.add((e.key || '').toLowerCase()));
  window.addEventListener('keyup', (e) => keys.delete((e.key || '').toLowerCase()));
}
export function getMovementVectorFromKeys() {
  let dx = 0, dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
  if (keys.has('arrowright') || keys.has('d')) dx += 1;
  if (keys.has('arrowup') || keys.has('w')) dy -= 1;
  if (keys.has('arrowdown') || keys.has('s')) dy += 1;
  if (dx !== 0 && dy !== 0) {
    const inv = 1 / Math.sqrt(2);
    dx *= inv; dy *= inv;
  }
  return { dx, dy };
}


