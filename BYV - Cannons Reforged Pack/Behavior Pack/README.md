# Behavior Pack

Owns cannon assembly inspection, gameplay logic, and runtime integration. Runtime integration will use public Bedrock APIs and a narrow BYV compatibility layer; it will not write to BYV-owned dynamic properties.

The first milestone contains pure modules under `scripts/cannon/` and a startup entry point. Placeable blocks, item definitions, loading, and firing are subsequent milestones.
