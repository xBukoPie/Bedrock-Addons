import { getConnectedFacing } from "./placement.js";

export function registerPlacementComponent(registry) {
  registry.registerCustomComponent("bvc:auto_orient", {
    onPlace(event) {
      const block = event.block;
      if (!block) return;

      const facing = getConnectedFacing({
        position: block.location,
        readNeighbor(position) {
          const neighbor = block.dimension.getBlock(position);
          if (!neighbor) return undefined;
          return {
            typeId: neighbor.typeId,
            facing: neighbor.permutation.getState("minecraft:facing_direction"),
          };
        },
      });

      if (!facing) return;

      try {
        block.setPermutation(block.permutation.withState("minecraft:facing_direction", facing));
      } catch (error) {
        console.warn(`[BYV Cannons Reforged] Could not align placed cannon part: ${error}`);
      }
    },
  });
}
