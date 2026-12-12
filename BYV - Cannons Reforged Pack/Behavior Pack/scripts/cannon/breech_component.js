import { ItemStack } from "@minecraft/server";
import { inspectCannon } from "./assembly.js";
import { getRangeForBarrelCount } from "./range.js";

const ROUND_ITEM = "bvc:cannon_round";

function getBlockTypeId(dimension, position) {
  try {
    return dimension.getBlock(position)?.typeId ?? "minecraft:air";
  } catch {
    return "bvc:unavailable";
  }
}

function getInventory(player) {
  const inventory = player.getComponent("minecraft:inventory");
  return inventory?.container;
}

function loadCannon(block, player, container, slot, heldItem) {
  if (heldItem?.typeId !== ROUND_ITEM) {
    player.sendMessage("§eHold a Cannon Round and interact to load this breech.");
    return;
  }

  const nextAmount = heldItem.amount - 1;
  container.setItem(slot, nextAmount > 0 ? new ItemStack(ROUND_ITEM, nextAmount) : undefined);
  block.setPermutation(block.permutation.withState("bvc:loaded", true));
  player.sendMessage("§aCannon loaded.");
}

function unloadCannon(block, player, container) {
  const leftover = container.addItem(new ItemStack(ROUND_ITEM, 1));
  if (leftover) {
    player.sendMessage("§cYour inventory is full. Make room before unloading.");
    return;
  }

  block.setPermutation(block.permutation.withState("bvc:loaded", false));
  player.sendMessage("§eCannon unloaded. The round was returned to your inventory.");
}

export function registerBreechComponent(blockComponentRegistry) {
  blockComponentRegistry.registerCustomComponent("bvc:cannon_breech", {
    onPlayerInteract(event) {
      const { block, player } = event;
      if (!block || !player) return;

      const facing = block.permutation.getState("minecraft:facing_direction");
      const assembly = inspectCannon({
        breechPosition: block.location,
        facing,
        readTypeId: (position) => getBlockTypeId(block.dimension, position),
      });

      if (!assembly.valid) {
        player.sendMessage(`§cCannon assembly incomplete or invalid: ${assembly.reason}.`);
        return;
      }

      const container = getInventory(player);
      if (!container) {
        player.sendMessage("§cPlayer inventory is unavailable.");
        return;
      }

      const slot = player.selectedSlotIndex;
      const heldItem = container.getItem(slot);
      const isLoaded = block.permutation.getState("bvc:loaded") === true;

      if (isLoaded) {
        if (player.isSneaking) {
          unloadCannon(block, player, container);
        } else {
          player.sendMessage("§eCannon is already loaded. Sneak-interact to unload it.");
        }
        return;
      }

      loadCannon(block, player, container, slot, heldItem);
      if (block.permutation.getState("bvc:loaded") === true) {
        const range = getRangeForBarrelCount(assembly.barrels);
        player.sendMessage(`§7Assembly ready: ${assembly.barrels} barrel section(s), ${range}-block travel budget.`);
      }
    },
  });
}
