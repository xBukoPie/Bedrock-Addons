import { CustomForm, ObservableBoolean } from "@minecraft/server-ui";
import { createAssemblyEntityStore, componentKey } from "./assembly-component-store.js";
import { readComponentIdentityFromStates } from "./component-identity.js";
import {
  findBYVBatchEntities,
  readBYVBatchEntity
} from "./byv-compatibility.js";

/**
 * Opens the expansion-component picker for an interacted BYV vehicle/seat.
 * Returns false when the target does not contain any registered expansion parts.
 */
export function openBYVAssemblyComponentPicker(player, target, registry, configStore, openSettings) {
  const entries = [];
  for (const entity of findBYVBatchEntities(target)) {
    for (const cell of readBYVBatchEntity(entity)) {
      if (!registry.has(cell.typeId)) continue;
      const definition = registry.get(cell.typeId);
      const configId = readComponentIdentityFromStates(cell.localStates);\n      entries.push({ entity, cell, definition, configId: configId && configStore.has(configId) ? configId : 0 });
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
        assembly: true,\n        configId: entry.configId || undefined,
        assemblySlot: cell.slot,
        localPosition: { x: cell.x, y: cell.y, z: cell.z }
      };
      const store = entry.configId ? configStore : createAssemblyEntityStore(entity);
      form.button(
        `${definition.displayName} §8(slot ${cell.slot + 1}, ${cell.x}, ${cell.y}, ${cell.z})`,
        () => {
          try { form.close(); } catch {}
          openSettings(player, record, store);
        },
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
