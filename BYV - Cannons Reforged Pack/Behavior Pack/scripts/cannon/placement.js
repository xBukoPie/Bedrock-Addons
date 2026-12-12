const PART_IDS = new Set([
  "bvc:steel_sliding_breech",
  "bvc:steel_cannon_chamber",
  "bvc:steel_cannon_barrel",
  "bvc:steel_cannon_end",
]);

export const FACING_VECTORS = Object.freeze({
  north: { x: 0, y: 0, z: -1 },
  south: { x: 0, y: 0, z: 1 },
  east: { x: 1, y: 0, z: 0 },
  west: { x: -1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  down: { x: 0, y: -1, z: 0 },
});

const NEIGHBORS = Object.freeze([
  { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 1 },
  { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 },
]);

export function getConnectedFacing({ position, readNeighbor }) {
  if (!position || typeof readNeighbor !== "function") return undefined;

  for (const delta of NEIGHBORS) {
    let neighbor;
    try {
      neighbor = readNeighbor({
        x: position.x + delta.x,
        y: position.y + delta.y,
        z: position.z + delta.z,
      });
    } catch {
      continue;
    }

    if (!neighbor || !PART_IDS.has(neighbor.typeId)) continue;
    const vector = FACING_VECTORS[neighbor.facing];
    if (!vector) continue;

    const alignment = delta.x * vector.x + delta.y * vector.y + delta.z * vector.z;
    if (Math.abs(alignment) === 1) return neighbor.facing;
  }

  return undefined;
}
