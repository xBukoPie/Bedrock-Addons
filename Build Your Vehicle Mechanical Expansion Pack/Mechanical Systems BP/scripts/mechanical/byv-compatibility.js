const PROPERTY_KEY = "rc_bv:batch";
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const DECODE = new Map([...ALPHABET].map((char, index) => [char, index]));
const MAX_CELLS = 64;

/**
 * Read-only decoder for BYV's observed v1 JSON, v2 compact, and v3 compact
 * batch representations. This is deliberately isolated from the rest of the
 * expansion pack because the source format belongs to BYV, not this pack.
 */
export function decodeBYVBatch(raw) {
  if (typeof raw !== "string" || raw.length === 0) return [];
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!parsed || typeof parsed !== "object") return [];

  if (parsed.v !== 2 && parsed.v !== 3) {
    return Array.isArray(parsed.c) ? normalizeLegacyCells(parsed.c) : [];
  }
  if (typeof parsed.c !== "string" || !Array.isArray(parsed.p)) return [];
  return parsed.v === 2
    ? decodeV2(parsed.c, parsed.p)
    : decodeV3(parsed.c, parsed.p);
}

export function readBYVBatchEntity(entity) {
  if (!entity?.isValid || entity.typeId !== "rc_bv:block_batch") return [];
  try {
    return decodeBYVBatch(entity.getDynamicProperty(PROPERTY_KEY));
  } catch {
    return [];
  }
}

/**
 * BYV's assembled seat uses a rideable hierarchy. Walk that hierarchy without
 * depending on BYV's private seat entity identifier or physics implementation.
 */
export function findBYVAssemblyEntities(root, maxDepth = 3) {
  if (!root?.isValid) return [];
  const queue = [{ entity: root, depth: 0 }];
  const visited = new Set();
  const entities = [];

  while (queue.length) {
    const { entity, depth } = queue.shift();
    if (!entity?.isValid || visited.has(entity.id)) continue;
    visited.add(entity.id);
    entities.push(entity);
    if (depth >= maxDepth) continue;

    try {
      const riders = entity.getComponent("minecraft:rideable")?.getRiders() ?? [];
      for (const rider of riders) {
        if (rider?.isValid && !visited.has(rider.id)) {
          queue.push({ entity: rider, depth: depth + 1 });
        }
      }
    } catch {
      // Entities without a readable rideable component are valid leaves.
    }
  }
  return entities;
}

export function findBYVBatchEntities(root, maxDepth = 3) {
  return findBYVAssemblyEntities(root, maxDepth)
    .filter((entity) => entity.typeId === "rc_bv:block_batch");
}

export function readBYVIndividualBlockEntity(entity) {
  if (!entity?.isValid || entity.typeId === "rc_bv:block_batch") return null;
  try {
    const originalType = entity.getDynamicProperty("rc_bv:original_type");
    const inventoryType = entity.getComponent?.("minecraft:inventory")?.container?.getItem(0)?.typeId;
    const typeId = typeof originalType === "string" && originalType.length
      ? originalType
      : inventoryType;
    const rawStates = entity.getDynamicProperty("rc_bv:bstates");
    if (typeof typeId !== "string" || !typeId.startsWith("mechanical_systems:")) return null;
    let localStates = {};
    if (typeof rawStates === "string" && rawStates.length) {
      const parsed = JSON.parse(rawStates);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      localStates = parsed;
    }
    return { typeId, localStates };
  } catch {
    return null;
  }
}

function normalizeLegacyCells(cells) {
  const result = [];
  for (const cell of cells) {
    if (!Array.isArray(cell) || typeof cell[4] !== "string") continue;
    const slot = Number(cell[0]);
    const x = Number(cell[1]), y = Number(cell[2]), z = Number(cell[3]);
    if (!Number.isInteger(slot) || slot < 0 || slot >= 24 ||
        !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    result.push({
      slot, x, y, z, typeId: cell[4],
      glued: cell[5] === 2 ? "honey" : cell[5] === 1 ? "glue" : "none",
      localStates: isRecord(cell[6]) ? cell[6] : null,
      tag: Number(cell[7]) || 0,
      variant: Number.isFinite(cell[8]) ? cell[8] | 0 : undefined
    });
    if (result.length >= MAX_CELLS) break;
  }
  return result.sort((a, b) => a.slot - b.slot);
}

function decodeV2(data, palette) {
  const result = [];
  for (let offset = 0; offset + 7 <= data.length && result.length < MAX_CELLS;) {
    const slot = digit(data[offset]);
    const packed = readPacked(data, offset + 1, 4);
    const paletteIndex = digit(data[offset + 5]);
    const flags = digit(data[offset + 6]);
    offset += 7;
    if (slot < 0 || packed < 0 || paletteIndex < 0 || flags < 0) break;

    let tag = 0, variant;
    if (flags & 4) tag = digit(data[offset++]);
    if (flags & 8) {
      variant = readPacked(data, offset, 2);
      offset += 2;
    }
    const coords = unpackCoords(packed);
    const cell = makeCell(slot, coords, palette[paletteIndex], flags & 3, tag, variant);
    if (cell) result.push(cell);
  }
  return result.sort((a, b) => a.slot - b.slot);
}

function decodeV3(data, palette) {
  const result = [];
  const header = digit(data[0]);
  if (header < 0) return result;
  const explicitSlots = (header & 1) !== 0;
  const sharedGlue = (header & 2) !== 0;
  let offset = 1, sharedGlueValue = 0;
  if (sharedGlue) {
    sharedGlueValue = digit(data[offset++]);
    if (sharedGlueValue < 0 || sharedGlueValue > 2) return [];
  }

  let x = 0, y = 0, z = 0;
  for (let index = 0; offset < data.length && result.length < MAX_CELLS; index++) {
    const slot = explicitSlots ? digit(data[offset++]) : index;
    if (slot < 0 || slot >= 24) break;

    if (index === 0 || data[offset] === undefined) {
      const packed = readPacked(data, offset, 4);
      offset += 4;
      if (packed < 0) break;
      ({ x, y, z } = unpackCoords(packed));
    } else {
      const delta = digit(data[offset++]);
      if (delta < 0) break;
      if (delta < 27) {
        x += delta % 3 - 1;
        y += Math.floor(delta / 3) % 3 - 1;
        z += Math.floor(delta / 9) - 1;
      } else if (delta >= 59 && delta <= 61) {
        const dx = digit(data[offset++]), dz = digit(data[offset++]);
        if (dx < 0 || dz < 0) break;
        x += dx - 32;
        y += delta - 60;
        z += dz - 32;
      } else if (delta === 63) {
        const packed = readPacked(data, offset, 4);
        offset += 4;
        if (packed < 0) break;
        ({ x, y, z } = unpackCoords(packed));
      } else {
        break;
      }
    }

    let paletteIndex = 0, glue = sharedGlueValue, tag = 0, variant;
    if (!sharedGlue) {
      paletteIndex = digit(data[offset++]);
      const flags = digit(data[offset++]);
      if (paletteIndex < 0 || flags < 0) break;
      glue = flags & 3;
      if (flags & 4) tag = digit(data[offset++]);
      if (flags & 8) {
        variant = readPacked(data, offset, 2);
        offset += 2;
      }
    }
    const cell = makeCell(slot, { x, y, z }, palette[paletteIndex], glue, tag, variant);
    if (cell) result.push(cell);
  }
  return result.sort((a, b) => a.slot - b.slot);
}

function makeCell(slot, coords, paletteEntry, glue, tag, variant) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 24 ||
      !coords || !Array.isArray(paletteEntry) || typeof paletteEntry[0] !== "string") return null;
  return {
    slot, x: coords.x, y: coords.y, z: coords.z,
    typeId: paletteEntry[0],
    glued: glue === 2 ? "honey" : glue === 1 ? "glue" : "none",
    localStates: isRecord(paletteEntry[1]) ? paletteEntry[1] : null,
    tag: tag || 0,
    ...(Number.isFinite(variant) ? { variant: variant | 0 } : {})
  };
}

function unpackCoords(value) {
  return {
    x: value % 129 - 64,
    y: Math.floor(value / 129) % 129 - 64,
    z: Math.floor(value / 16641) - 64
  };
}
function readPacked(data, offset, length) {
  let value = 0;
  for (let i = 0; i < length; i++) {
    const digitValue = digit(data[offset + i]);
    if (digitValue < 0) return -1;
    value = value * 64 + digitValue;
  }
  return value;
}
function digit(char) {
  return typeof char === "string" ? (DECODE.get(char) ?? -1) : -1;
}
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
