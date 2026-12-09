const PROPERTY_KEY = "mechanical_systems:placed_components";
const MAX_PROPERTY_LENGTH = 30000;
const VALID_FACINGS = new Set(["north", "east", "south", "west"]);

export class PlacedComponentStore {
  #world;
  constructor(world) {
    if (!world || typeof world.getDynamicProperty !== "function" || typeof world.setDynamicProperty !== "function") throw new TypeError("A world dynamic-property provider is required.");
    this.#world = world;
  }
  getAll() {
    const raw = this.#world.getDynamicProperty(PROPERTY_KEY);
    if (raw === undefined) return [];
    if (typeof raw !== "string") throw new Error("Placed component storage has an unexpected data type.");
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error("Placed component storage contains invalid JSON."); }
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.components)) throw new Error("Placed component storage has an unsupported format.");
    return parsed.components.filter(isValidRecord).map(normalizeRecord);
  }
  upsert(record) {
    if (!isValidRecord(record)) throw new TypeError("Invalid placed component record.");
    const records = this.getAll();
    const existing = records.find((item) => item.instanceId === record.instanceId);
    const next = records.filter((item) => item.instanceId !== record.instanceId);
    next.push(normalizeRecord({...record, facing:record.facing ?? existing?.facing ?? "north", config:{...(existing?.config ?? {}),...(record.config ?? {})}}));
    this.#save(next);
    return record.instanceId;
  }
  getConfig(instanceId, defaults = {}) {
    const record = this.getAll().find((item) => item.instanceId === instanceId);
    return Object.freeze({...defaults,...(record?.config ?? {})});
  }
  updateConfig(instanceId, patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("Component settings must be an object.");
    const records = this.getAll();
    const index = records.findIndex((item) => item.instanceId === instanceId);
    if (index < 0) throw new Error("The placed component no longer exists.");
    for (const [key,value] of Object.entries(patch)) {
      if (typeof value !== "boolean" && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError(`Setting ${key} must be a finite number or boolean.`);
    }
    this.#save(records.map((record,i)=>i===index?normalizeRecord({...record,config:{...(record.config ?? {}),...patch}}):record));
    return this.getConfig(instanceId);
  }
  remove(instanceId) {
    const records=this.getAll(), next=records.filter((item)=>item.instanceId!==instanceId);
    if(next.length===records.length)return false;
    this.#save(next); return true;
  }
  #save(components) {
    const serialized=JSON.stringify({version:1,components});
    if(serialized.length>MAX_PROPERTY_LENGTH)throw new Error("Placed component index is full. Remove unused components before adding more.");
    this.#world.setDynamicProperty(PROPERTY_KEY,serialized);
  }
}
export function createPlacedComponentRecord(typeId,dimensionId,location,facing) {
  if(typeof typeId!=="string"||!typeId.includes(":"))throw new TypeError("A namespaced component type is required.");
  if(typeof dimensionId!=="string"||!dimensionId.length)throw new TypeError("A dimension id is required.");
  if(!location||!Number.isInteger(location.x)||!Number.isInteger(location.y)||!Number.isInteger(location.z))throw new TypeError("A block location with integer coordinates is required.");
  if(facing!==undefined&&!VALID_FACINGS.has(facing))throw new TypeError("Component facing must be north, east, south, or west.");
  const instanceId=[dimensionId,location.x,location.y,location.z].join("|");
  return {instanceId,typeId,dimensionId,location:{x:location.x,y:location.y,z:location.z},...(facing===undefined?{}:{facing})};
}
function isValidRecord(record) {
  return Boolean(record&&typeof record.instanceId==="string"&&typeof record.typeId==="string"&&typeof record.dimensionId==="string"&&record.location&&
    (record.facing===undefined||VALID_FACINGS.has(record.facing))&&
    (record.config===undefined||(record.config&&typeof record.config==="object"&&!Array.isArray(record.config)))&&
    Number.isInteger(record.location.x)&&Number.isInteger(record.location.y)&&Number.isInteger(record.location.z));
}
function normalizeRecord(record) {
  return Object.freeze({instanceId:record.instanceId,typeId:record.typeId,dimensionId:record.dimensionId,
    location:Object.freeze({x:record.location.x,y:record.location.y,z:record.location.z}),
    facing:record.facing??"north",config:Object.freeze({... (record.config??{})})});
}
