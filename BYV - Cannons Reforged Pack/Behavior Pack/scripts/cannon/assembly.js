export const MAX_ASSEMBLY_SCAN = 40;

const PARTS = Object.freeze({
  breech: "bvc:steel_sliding_breech",
  chamber: "bvc:steel_cannon_chamber",
  barrel: "bvc:steel_cannon_barrel",
  muzzle: "bvc:steel_cannon_end",
});

const DIRECTIONS = Object.freeze({
  north: { x: 0, y: 0, z: -1 },
  south: { x: 0, y: 0, z: 1 },
  east: { x: 1, y: 0, z: 0 },
  west: { x: -1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  down: { x: 0, y: -1, z: 0 },
});

function offset(origin, direction, distance) {
  return {
    x: origin.x + direction.x * distance,
    y: origin.y + direction.y * distance,
    z: origin.z + direction.z * distance,
  };
}

/**
 * Inspect a conventional, single-block breech assembly along its facing axis.
 * `readTypeId(position)` is injected so the scanner remains runtime-independent.
 * Valid order: breech -> zero or more chambers -> one or more barrels -> optional muzzle.
 */
export function inspectCannon({ breechPosition, facing, readTypeId, maxBarrels = 30, maxChambers = 6 }) {
  if (!breechPosition || typeof readTypeId !== "function") {
    return { valid: false, reason: "invalid-input", chambers: 0, barrels: 0 };
  }
  const direction = DIRECTIONS[facing];
  if (!direction) return { valid: false, reason: "invalid-facing", chambers: 0, barrels: 0 };

  const breechType = readTypeId(breechPosition);
  if (breechType !== PARTS.breech) {
    return { valid: false, reason: "missing-breech", chambers: 0, barrels: 0 };
  }

  let chambers = 0;
  let barrels = 0;
  let phase = "chambers";
  let muzzlePosition = null;
  let lastPartPosition = breechPosition;

  for (let distance = 1; distance <= MAX_ASSEMBLY_SCAN; distance += 1) {
    const position = offset(breechPosition, direction, distance);
    const typeId = readTypeId(position);

    if (typeId === "bvc:unavailable") {
      return { valid: false, reason: "unavailable-assembly-area", chambers, barrels, lastPartPosition };
    }

    if (typeId === PARTS.chamber && phase === "barrels") {
      return { valid: false, reason: "chamber-after-barrel", chambers, barrels, lastPartPosition };
    }

    if (typeId === PARTS.chamber && phase === "chambers") {
      chambers += 1;
      lastPartPosition = position;
      if (chambers > maxChambers) {
        return { valid: false, reason: "too-many-chambers", chambers, barrels, lastPartPosition };
      }
      continue;
    }

    if (typeId === PARTS.barrel && (phase === "chambers" || phase === "barrels")) {
      phase = "barrels";
      barrels += 1;
      lastPartPosition = position;
      if (barrels > maxBarrels) {
        return { valid: false, reason: "too-many-barrels", chambers, barrels, lastPartPosition };
      }
      continue;
    }

    if (typeId === PARTS.muzzle && phase === "barrels" && barrels > 0) {
      muzzlePosition = position;
      return { valid: true, reason: null, chambers, barrels, muzzlePosition, lastPartPosition };
    }

    if (barrels > 0) {
      return { valid: true, reason: null, chambers, barrels, muzzlePosition: null, lastPartPosition };
    }

    return { valid: false, reason: typeId === "minecraft:air" ? "incomplete-assembly" : "unexpected-part", chambers, barrels, lastPartPosition };
  }

  return barrels > 0
    ? { valid: true, reason: null, chambers, barrels, muzzlePosition: null, lastPartPosition }
    : { valid: false, reason: "scan-limit-reached", chambers, barrels, lastPartPosition };
}

export function getCannonPartIds() {
  return { ...PARTS };
}
