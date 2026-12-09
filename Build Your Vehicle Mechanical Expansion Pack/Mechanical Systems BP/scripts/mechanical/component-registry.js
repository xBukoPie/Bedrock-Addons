/**
 * Pack-owned component type registry. It does not access private state from
 * the Build Your Vehicle add-on.
 */
export class ComponentRegistry {
  #definitions = new Map();

  register(definition) {
    validateComponentDefinition(definition);
    if (this.#definitions.has(definition.typeId)) {
      throw new Error(`Component type already registered: ${definition.typeId}`);
    }
    const normalized = Object.freeze({
      typeId: definition.typeId,
      displayName: definition.displayName,
      ports: Object.freeze(definition.ports.map(normalizePort))
    });
    this.#definitions.set(normalized.typeId, normalized);
    return normalized;
  }

  get(typeId) { return this.#definitions.get(typeId); }
  has(typeId) { return this.#definitions.has(typeId); }
  get size() { return this.#definitions.size; }
  values() { return this.#definitions.values(); }
}

function validateComponentDefinition(definition) {
  if (!definition || typeof definition !== "object") throw new TypeError("Component definition must be an object.");
  if (typeof definition.typeId !== "string" || !/^[a-z0-9_]+:[a-z0-9_./-]+$/.test(definition.typeId)) {
    throw new TypeError("Component typeId must use a namespaced identifier.");
  }
  if (typeof definition.displayName !== "string" || definition.displayName.length === 0) {
    throw new TypeError("Component displayName is required.");
  }
  if (!Array.isArray(definition.ports)) throw new TypeError("Component ports must be an array.");
}

function normalizePort(port) {
  const kinds = new Set(["mechanical", "power", "control", "structural"]);
  const directions = new Set(["input", "output", "bidirectional"]);
  if (!port || typeof port.id !== "string" || !/^[a-z0-9_]+$/.test(port.id)) {
    throw new TypeError("Every port needs a simple, unique id.");
  }
  if (!kinds.has(port.kind)) throw new TypeError(`Unsupported port kind: ${port.kind}`);
  if (!directions.has(port.direction)) throw new TypeError(`Unsupported port direction: ${port.direction}`);
  return Object.freeze({id:port.id,kind:port.kind,direction:port.direction,channel:port.channel ?? "default"});
}
