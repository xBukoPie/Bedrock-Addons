const PROPERTY_PREFIX = "mechanical_systems:component_config:";
const NEXT_ID_PROPERTY = "mechanical_systems:next_component_identity";
const MAX_ID = 4095;

export class ComponentConfigStore {
  #world;
  constructor(world) {
    if (!world || typeof world.getDynamicProperty !== "function" || typeof world.setDynamicProperty !== "function") {
      throw new TypeError("A world dynamic-property provider is required.");
    }
    this.#world = world;
  }

  allocate(defaults = {}) {
    let candidate = this.#world.getDynamicProperty(NEXT_ID_PROPERTY);
    if (!Number.isInteger(candidate) || candidate < 1 || candidate > MAX_ID) candidate = 1;

    for (let attempts = 0; attempts < MAX_ID; attempts++) {
      const key = propertyKey(candidate);
      if (this.#world.getDynamicProperty(key) === undefined) {
        this.#world.setDynamicProperty(key, JSON.stringify(validateConfig(defaults)));
        this.#world.setDynamicProperty(NEXT_ID_PROPERTY, candidate === MAX_ID ? 1 : candidate + 1);
        return candidate;
      }
      candidate = candidate === MAX_ID ? 1 : candidate + 1;
    }
    throw new Error("No free component identity slots remain.");
  }

  getConfig(id, defaults = {}) {
    const stored = this.#read(id);
    return Object.freeze({ ...defaults, ...stored });
  }

  updateConfig(id, patch) {
    const current = this.#read(id);
    if (current === null) throw new Error("The component identity is not registered.");
    const updated = { ...current, ...validateConfig(patch) };
    this.#world.setDynamicProperty(propertyKey(id), JSON.stringify(updated));
    return Object.freeze({ ...updated });
  }

  has(id) {
    return this.#world.getDynamicProperty(propertyKey(id)) !== undefined;
  }

  remove(id) {
    const key = propertyKey(id);
    if (this.#world.getDynamicProperty(key) === undefined) return false;
    this.#world.setDynamicProperty(key, undefined);
    return true;
  }

  #read(id) {
    const raw = this.#world.getDynamicProperty(propertyKey(id));
    if (raw === undefined) return null;
    if (typeof raw !== "string") throw new Error("Component config storage has an unexpected data type.");
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error("Component config storage contains invalid JSON."); }
    return validateConfig(parsed);
  }
}

export function encodeComponentIdentity(id) {
  const value = normalizeId(id);
  const number = Number(value);
  return { a: Math.floor(number / 256), b: Math.floor(number / 16) % 16, c: number % 16 };
}

export function decodeComponentIdentity(a, b, c) {
  if (![a, b, c].every((value) => Number.isInteger(value) && value >= 0 && value <= 15)) return 0;
  return a * 256 + b * 16 + c;
}

function propertyKey(id) {
  return PROPERTY_PREFIX + normalizeId(id);
}

function normalizeId(id) {
  const value = Number(id);
  if (!Number.isInteger(value) || value < 1 || value > MAX_ID) {
    throw new TypeError("Component identity must be an integer from 1 to 4095.");
  }
  return String(value);
}

function validateConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new TypeError("Component settings must be an object.");
  }
  const result = {};
  for (const [key, value] of Object.entries(config)) {
    if (typeof value !== "boolean" && (typeof value !== "number" || !Number.isFinite(value))) {
      throw new TypeError(`Setting ${key} must be a finite number or boolean.`);
    }
    result[key] = value;
  }
  return result;
}
