export function bfsPath(map, startTile, goalTile, isWalkable) {
  const key = (t) => `${t.tx},${t.ty}`;
  const queue = [startTile];
  const cameFrom = new Map();
  const visited = new Set([key(startTile)]);
  while (queue.length) {
    const cur = queue.shift();
    if (cur.tx === goalTile.tx && cur.ty === goalTile.ty) {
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
    const neighbors = [
      { tx: cur.tx - 1, ty: cur.ty },
      { tx: cur.tx + 1, ty: cur.ty },
      { tx: cur.tx, ty: cur.ty - 1 },
      { tx: cur.tx, ty: cur.ty + 1 },
    ];
    for (const nb of neighbors) {
      const nk = key(nb);
      if (visited.has(nk)) continue;
      if (!isWalkable(nb.tx, nb.ty)) continue;
      visited.add(nk);
      cameFrom.set(nk, cur);
      queue.push(nb);
    }
  }
  return [];
}


