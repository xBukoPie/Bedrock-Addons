# BYV Cannons Reforged

An independent recreation and improvement of the cannon systems used with Build Your Vehicle.

## Design constraints

- The Steel Sliding Breech remains a conventional single block.
- Cannon parts follow the linear placement pattern: breech, optional chambers, barrels, and an optional muzzle end.
- Barrel count feeds a tunable in-game travel budget.
- This pack owns its cannon blocks, assembly, loading, firing, projectile, and configuration systems.
- The original Build Your Vehicle pack and existing BYV Cannons Extension are dependencies/reference material only; neither is modified.

## Current milestone

The four cannon blocks use separate top, side, and bottom textures. English localization is provided for every cannon block, the round item, and the projectile. Hold a Cannon Round and interact with a valid breech to load it. Interact normally with a loaded breech to fire; sneak-interact to unload and return the round to inventory.

Firing creates an independent custom projectile entity. Script-managed movement uses the assembly's barrel-count range budget, checks block and entity impacts, applies in-game damage on entity impact, and removes the projectile at impact or range exhaustion. The projectile has no gravity and does not use real-world ballistic calculations.

The blocks still use placeholder full-cube geometry. Distinct 3D cannon-part models and BYV moving-contraption integration remain future milestones.

## Development

Run `npm test` from this directory.

## Compatibility

Target Bedrock 1.26.50+ and `@minecraft/server` 2.10.0. The behavior pack depends on the original BYV behavior pack; the resource pack depends on the original BYV resource pack.
