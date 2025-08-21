export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function distanceSquared(ax, ay, bx, by) {
  const dx = ax - bx; const dy = ay - by;
  return dx * dx + dy * dy;
}


