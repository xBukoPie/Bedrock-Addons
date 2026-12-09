const PROPERTY_KEY = "mechanical_systems:component_configs";
const MAX_PROPERTY_LENGTH = 30000;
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
    const data = this.#read();
    let candidate = data.nextId;
    for (let attempts = 0; attempts < MAX_ID; attempts++) {
      if (!Number.isInteger(candidate) || candidate < 1 || candidate > MAX_ID) candidate = 1;
      if (!Object.hasOwn(data.configs, String(candidate))) break;
      candidate++;
    }
    if (Object.hasOwn(data.configs, String(candidate))) {
      throw new Error("No free component identity slots remain.");
    }
    data.configs[String(candidate)] = validateConfig(defaults);
    data.nextId = candidate === MAX_ID ? 1 : candidate + 1;
    this.#write(data);
    return candidate;
  }

  getConfig(id, defaults = {}) {
    const key = normalizeId(id);
    const data = this.#read();
    return Object.freeze({ ...defaults, ...(data.configs[key] ?? {}) });
  }

  updateConfig(id, patch) {
    const key = normalizeId(id);
    const data = this.#read();
    if (!Object.hasOwn(data.configs, key)) throw new Error("The component identity is not registered.");
    const validated = validateConfig(patch);
    data.configs[key] = { ...data.configs[key], ...validated };
    this.#write(data);
    return Object.freeze({ ...data.configs[key] });
  }

  has(id) {
    const key = normalizeId(id);
    return Object.hasOwn(this.#read().configs, key);
  }

  remove(id) {
    const key = normalizeId(id);
    const data = this.#read();
    if (!Object.hasOwn(data.configs, key)) return false;
    delete data.configs[key];
    this.#write(data);
    return true;
  }

  #read() {
    const raw = this.#world.getDynamicProperty(PROPERTY_KEY);
    if (raw === undefined) return { version: 1, nextId: 1, configs: {} };
    if (typeof raw !== "string") throw new Error("Component config storage has an unexpected data type.");
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error("Component config storage contains invalid JSON."); }
    if (!parsed || parsed.version !== 1 || !Number.isInteger(parsed.nextId) ||
        !parsed.configs || typeof parsed.configs !== "object" || Array.isArray(parsed.configs)) {
      throw new Error("Component config storage has an unsupported format.");
    }
    return parsed;
  }

  #write(data) {
    const serialized = JSON.stringify(data);
    if (serialized.length > MAX_PROPERTY_LENGTH) {
      throw new Error("Component config storage is full. Remove unused component records before adding more.");
    }
    this.#world.setDynamicProperty(PROPERTY_KEY, serialized);
  }
}

export function encodeComponentIdentity(id) {
  const value = normalizeId(id);
  const number = Number(value);
  return { a: Math.floor(number / 256), b: Math.floor(number / 16) % 16, c: number % 16 };
}

export function decodeComponentIdentity(high, low) {
  if (!Number.isInteger(high) || high < 0 || high > 255 ||
      !Number.isInteger(low) || low < 0 || low > 255) return 0;
  return high * 256 + low;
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
