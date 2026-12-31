// Cluster in screen space so zooming splits groups naturally. One marker per
// occupied cell, including when many photos share exactly the same position.
export function clusterPoints(points, project, width, height) {
  const side = Math.max(74, Math.ceil(Math.sqrt(width * height / 120)))
  const cells = new Map()
  for (const item of points) {
    const { x, y } = project(item.pos)
    if (x < -30 || x > width + 30 || y < -30 || y > height + 50) continue
    const key = Math.floor(x / side) + ':' + Math.floor(y / side)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(item)
  }
  return [...cells.values()]
}
