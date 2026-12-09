import { CustomForm, ObservableBoolean } from "@minecraft/server-ui";
import {
  findBYVBatchEntities,
  readBYVBatchEntity
} from "./byv-compatibility.js";

/**
 * Opens the expansion-component picker for an interacted BYV vehicle/seat.
 * Returns false when the target does not contain any registered expansion parts.
 */
export function openBYVAssemblyComponentPicker(player, target, registry, openSettings) {
  const entries = [];
  for (const entity of findBYVBatchEntities(target)) {
    for (const cell of readBYVBatchEntity(entity)) {
      if (!registry.has(cell.typeId)) continue;
      const definition = registry.get(cell.typeId);
      entries.push({ entity, cell, definition });
    }
  }
  if (!entries.length) return false;

  try {
    const form = new CustomForm(player, "§l§9Mechanical Systems");
    const section = { visible: new ObservableBoolean(true) };
    form.spacer(section);
    form.label("§7Expansion components detected in this assembled vehicle. Select one to open its settings.", section);
    form.spacer(section);
    form.divider(section);
    form.header("Components", section);
    form.spacer(section);

    for (const entry of entries) {
      const { entity, cell, definition } = entry;
      const instanceId = componentKey(cell);
      const record = {
        instanceId,
        typeId: cell.typeId,
        dimensionId: target.dimension?.id ?? entity.dimension?.id ?? "unknown",
        location: { x: Math.floor(entity.location.x), y: Math.floor(entity.location.y), z: Math.floor(entity.location.z) },
        facing: "north",
        assembly: true,
        assemblySlot: cell.slot,
        localPosition: { x: cell.x, y: cell.y, z: cell.z }
      };
      const store = createAssemblyEntityStore(entity);
      form.button(
        `${definition.displayName} §8(slot ${cell.slot + 1}, ${cell.x}, ${cell.y}, ${cell.z})`,
        () => {\n          try { form.close(); } catch {}\n          openSettings(player, record, store);\n        },
        section
      );
      form.spacer(section);
    }

    form.divider(section);
    form.button("Close", () => {
      try { form.close(); } catch {}
    }, section);
    form.show().catch((error) => {
      player.sendMessage(`[Mechanical Systems] Could not open assembled-component list: ${error.message}`);
    });
    return true;
  } catch (error) {
    player.sendMessage(`[Mechanical Systems] Assembled-component inspection failed: ${error.message}`);
    return false;
  }
}

/**
 * Settings are stored on the BYV batch entity itself. Entity dynamic properties
 * survive ordinary world saves; the key is based on the cell's local position
 * and type, not its transient runtime entity ID or display slot.
 */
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

function componentKey(cell) {
  return `${cell.typeId}|${cell.x},${cell.y},${cell.z}`;
}
