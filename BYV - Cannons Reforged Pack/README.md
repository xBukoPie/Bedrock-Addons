# BYV Cannons Reforged

An independent recreation and improvement of the cannon systems used with Build Your Vehicle.

## Design constraints

- The Steel Sliding Breech remains a conventional single block.
- Cannon parts follow the established linear placement pattern: breech, optional chambers, barrels, and an optional muzzle end.
- Barrel count is captured by assembly inspection and feeds a separate, tunable in-game range progression model.
- The pack owns its own cannon blocks, assembly, loading, firing, projectile, and configuration systems.
- The original Build Your Vehicle pack and the existing BYV Cannons Extension are dependencies/reference material only; neither is modified by this project.

## Current milestone

The initial code milestone establishes the pack manifests, a pure cannon assembly scanner, a pure barrel-length progression model, and Node-based unit tests. It does not yet provide placeable cannon blocks or a playable firing loop.

## Development

Run the framework tests from this directory:

```sh
npm test
```

The core modules are deliberately independent of the Minecraft runtime so their rules can be verified without a game session.

## Compatibility

Target Bedrock 1.26.50+ and `@minecraft/server` 2.10.0. The behavior pack depends on the original BYV behavior pack. Its resource pack depends on the original BYV resource pack.
