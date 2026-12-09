import { CustomForm, ObservableBoolean } from "@minecraft/server-ui";
import { createAssemblyEntityStore, componentKey } from "./assembly-component-store.js";
import { readComponentIdentityFromStates } from "./component-identity.js";
import { findBYVAssemblyEntities, readBYVBatchEntity, readBYVIndividualBlockEntity } from "./byv-compatibility.js";

/**
 * Opens the expansion-component picker for an interacted BYV vehicle, seat,
 * batch entity, or individual movable-block entity.
 */
export function openBYVAssemblyComponentPicker(player, target, registry, configStore, openSettings) {
  const entries = [];
  for (const entity of findBYVAssemblyEntities(target)) {
    if (entity.typeId === "rc_bv:block_batch") {
      for (const cell of readBYVBatchEntity(entity)) {
        if (!registry.has(cell.typeId)) continue;
        const definition = registry.get(cell.typeId);
        const configId = readComponentIdentityFromStates(cell.localStates);
        entries.push({
          entity, cell, definition,
          configId: configId && configStore.has(configId) ? configId : 0,
          instanceId: componentKey(cell),
          label: `${definition.displayName} §8(slot ${cell.slot + 1}, ${cell.x}, ${cell.y}, ${cell.z})`,
          localPosition: { x: cell.x, y: cell.y, z: cell.z },
          slot: cell.slot
        });
      }
      continue;
    }

    const part = readBYVIndividualBlockEntity(entity);
    if (!part || !registry.has(part.typeId)) continue;
    const definition = registry.get(part.typeId);
    const configId = readComponentIdentityFromStates(part.localStates);
    entries.push({
      entity, cell: null, definition,
      configId: configId && configStore.has(configId) ? configId : 0,
      instanceId: `${part.typeId}|entity:${entity.id}`,
      label: `${definition.displayName} §8(individual BYV block)`,
      localPosition: null,
      slot: null
    });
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
      const { entity, definition } = entry;
      const record = {
        instanceId: entry.instanceId,
        typeId: entry.cell?.typeId ?? definition.typeId,
        dimensionId: target.dimension?.id ?? entity.dimension?.id ?? "unknown",
        location: {
          x: Math.floor(entity.location.x),
          y: Math.floor(entity.location.y),
          z: Math.floor(entity.location.z)
        },
        facing: "north",
        assembly: true,
        configId: entry.configId || undefined,
        assemblySlot: entry.slot ?? undefined,
        localPosition: entry.localPosition ?? undefined
      };
      const store = entry.configId ? configStore : createAssemblyEntityStore(entity);
      form.button(
        entry.label,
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
