export function createAssemblyEntityStore(entity) {
  const read = () => {
    try {
      const raw = entity.getDynamicProperty("mechanical_systems:assembly_configs");
      if (typeof raw !== "string") return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  };
  return {
    getConfig(instanceId, defaults = {}) {
      return Object.freeze({ ...defaults, ...(read()[instanceId] ?? {}) });
    },
    updateConfig(instanceId, patch) {
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
        throw new TypeError("Component settings must be an object.");
      }
      for (const [key, value] of Object.entries(patch)) {
        if (typeof value !== "boolean" && (typeof value !== "number" || !Number.isFinite(value))) {
          throw new TypeError(`Setting ${key} must be a finite number or boolean.`);
        }
      }
      const configs = read();
      configs[instanceId] = { ...(configs[instanceId] ?? {}), ...patch };
      const serialized = JSON.stringify(configs);
      if (serialized.length > 30000) throw new Error("Assembled component settings storage is full.");
      entity.setDynamicProperty("mechanical_systems:assembly_configs", serialized);
      return Object.freeze({ ...configs[instanceId] });
    }
  };
}

export function componentKey(cell) {
  return `${cell.typeId}|${cell.x},${cell.y},${cell.z}`;
}
