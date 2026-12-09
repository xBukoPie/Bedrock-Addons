const VALID_FACES = new Set(["north", "south", "east", "west", "up", "down"]);

export class ComponentRegistry {
  #definitions = new Map();
  register(definition) {
    validateComponentDefinition(definition);
    if (this.#definitions.has(definition.typeId)) throw new Error(`Component type already registered: ${definition.typeId}`);
    const normalized = Object.freeze({
      typeId: definition.typeId, displayName: definition.displayName,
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
  if (typeof definition.typeId !== "string" || !/^[a-z0-9_]+:[a-z0-9_./-]+$/.test(definition.typeId)) throw new TypeError("Component typeId must use a namespaced identifier.");
  if (typeof definition.displayName !== "string" || !definition.displayName.length) throw new TypeError("Component displayName is required.");
  if (!Array.isArray(definition.ports)) throw new TypeError("Component ports must be an array.");
  const ids = new Set();
  for (const port of definition.ports) {
    if (!port || typeof port.id !== "string" || !/^[a-z0-9_]+$/.test(port.id)) throw new TypeError("Every port needs a simple, unique id.");
    if (ids.has(port.id)) throw new Error(`Duplicate port id: ${port.id}`);
    ids.add(port.id);
  }
}
function normalizePort(port) {
  if (!new Set(["mechanical", "power", "control", "structural"]).has(port.kind)) throw new TypeError(`Unsupported port kind: ${port.kind}`);
  if (!new Set(["input", "output", "bidirectional"]).has(port.direction)) throw new TypeError(`Unsupported port direction: ${port.direction}`);
  const channel = port.channel ?? "default";
  if (typeof channel !== "string" || !channel.length) throw new TypeError("Port channel must be a non-empty string.");
  const faces = port.faces === undefined ? null : [...new Set(port.faces)];
  if (faces && (!faces.length || faces.some((face) => !VALID_FACES.has(face)))) throw new TypeError(`Port ${port.id} has an invalid face list.`);
  const normalized = { id: port.id, kind: port.kind, direction: port.direction, channel };
  if (faces) normalized.faces = Object.freeze(faces);
  return Object.freeze(normalized);
}
