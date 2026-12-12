# BYV Cannons Reforged

An independent recreation and improvement of the cannon systems used with Build Your Vehicle.

## Design constraints

- The Steel Sliding Breech remains a conventional single block.
- Cannon parts follow the established linear placement pattern: breech, optional chambers, barrels, and an optional muzzle end.
- Barrel count is captured by assembly inspection and feeds a separate, tunable in-game range progression model.
- The pack owns its own cannon blocks, assembly, loading, firing, projectile, and configuration systems.
- The original Build Your Vehicle pack and the existing BYV Cannons Extension are dependencies/reference material only; neither is modified by this project.

## Current milestone

The pack has Behavior/Resource Pack manifests, four placeable cannon blocks, a breech interaction that inspects the assembly, a configurable barrel-length progression model, and pure Node.js unit tests. Each cannon part now has a dedicated original 16×16 texture registered in the resource-pack terrain atlas. The blocks still use placeholder full-cube geometry; distinct 3D models, loading, firing, projectile flight, and BYV moving-contraption integration remain future milestones.

## Range tuning

The initial range profile is intentionally provisional: each valid barrel section adds a fixed in-game travel budget, up to the supported assembly limit. These values are game-balance settings, not real-world performance calculations, and will need tuning in the game.

## Development

Run the framework tests from this directory:

```sh
npm test
```

The core modules are independent of the Minecraft runtime so their rules can be verified without a game session.

## Compatibility

Target Bedrock 1.26.50+ and `@minecraft/server` 2.10.0. The behavior pack depends on the original BYV behavior pack. Its resource pack depends on the original BYV resource pack.
