# Behavior Pack

Owns cannon assembly inspection, gameplay logic, and runtime integration. Runtime integration uses public Bedrock APIs and a narrow BYV compatibility boundary; it does not write to BYV-owned dynamic properties.

## Prototype blocks

- `bvc:steel_sliding_breech` — conventional single-block breech; interacting with it inspects the attached assembly.
- `bvc:steel_cannon_chamber` — optional chamber section.
- `bvc:steel_cannon_barrel` — barrel section counted by the assembly scanner.
- `bvc:steel_cannon_end` — optional muzzle/end section.

The initial blocks use a temporary iron-block appearance. Original models, textures, and collision refinements are a later asset pass.

The breech interaction reports the recognized chamber/barrel count and the current abstract in-game travel budget. This is a structure-validation prototype, not a complete loading or firing system.
