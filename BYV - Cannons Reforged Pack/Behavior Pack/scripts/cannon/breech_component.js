import { inspectCannon } from "./assembly.js";
import { getRangeForBarrelCount } from "./range.js";

function getBlockTypeId(dimension, position) {
  try {
    return dimension.getBlock(position)?.typeId ?? "minecraft:air";
  } catch {
    return "bvc:unavailable";
  }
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

      const range = getRangeForBarrelCount(assembly.barrels);
      player.sendMessage(
        `§aCannon assembly recognized: ${assembly.chambers} chamber(s), ${assembly.barrels} barrel section(s). Estimated in-game travel budget: ${range} blocks.`,
      );
    },
  });
}
