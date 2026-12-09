# Mechanical Systems Expansion — Architecture

## Product direction
A modular mechanical construction expansion for Build Your Vehicle v2.0. The shared framework
supports industrial machinery, transportation, and general contraptions.

## Architectural principles
1. System-first: implement reusable systems before individual machines.
2. Standardized interfaces: components declare capabilities and connection ports.
3. Separation of concerns: structure, motion, power, control, and presentation remain distinct.
4. Compatibility: depend on the original add-on without modifying its files or assuming
   access to its private implementation.
5. Incremental validation: every foundation milestone must have a small testable example.

## System boundaries
- Structure: component identity, assembly membership, and attachment constraints.
- Motion: movement requests and motion state; physical integration is a separate adapter.
- Power: source, demand, distribution, and limits; no energy is simulated yet.
- Control: commands, state changes, and player-facing inputs.
- Presentation: geometry, textures, animations, and localization.

## Port contract
A port declares an id, kind, direction, and channel. Supported kinds are mechanical,
power, control, and structural. Directions are input, output, or bidirectional.
Channel defaults to the standard channel.

A connection is valid only when both components exist, named ports exist, kinds and
channels match, and directions are compatible. A connection is a logical relationship
only; it does not yet transmit force, energy, or signals.

## Current in-world component prototype
The Behavior Pack defines four component types and four corresponding placeable blocks:
Power Source, Rotary Motor, Rotary Device, and Control Console. Each block registers
placement, break, and interaction callbacks through the stable Bedrock custom block
component API.

Placed component identities are stored in a versioned world dynamic property. The index
survives world restarts and removes entries when the corresponding block-break callback
runs. The current prototype uses one bounded JSON property; it must be replaced by a
chunked or otherwise scalable store before large builds are supported.

The graph builder currently treats face-adjacent blocks in the same dimension as potential
connections. It validates compatible ports and directions. It does not yet account for
port orientation, connector geometry, or assembly ownership. The Interface Test Bench
reports the indexed components and compatible links in the current dimension.

## Current limitations
- No power, torque, rotation, motion, or control signals are simulated.
- No continuous simulation loop exists.
- Face adjacency is a temporary connection rule; explicit connector faces and orientation
  are a future refinement.
- The persisted component index has a conservative size cap and needs scalable storage.
- No in-world Minecraft validation has been completed.

## Next technical milestones
1. Validate block registration, placement, breaking, and persistence in a real Bedrock world.
2. Replace face-adjacency inference with explicit, oriented connector interfaces.
3. Introduce persistent assembly identities and safe graph reconstruction.
4. Add a power supply/demand model before attempting motion simulation.
5. Define a narrow adapter boundary for any future interaction with Build Your Vehicle
   movable structures, using only documented or explicitly exposed interfaces.

## Compatibility
- BP depends on the original Build Your Vehicle BP UUID.
- RP depends on the original Build Your Vehicle RP UUID.
- The extension uses its own pack and module UUIDs.
- The extension does not edit, copy, or import private implementation files from the
  original pack.

## Technical constraints
The target manifest declares Bedrock 1.26.50 and stable `@minecraft/server` 2.10.0.
Custom block components are registered during `system.beforeEvents.startup`. World
dynamic properties provide the initial persistent index. The actual target game build,
world loading, block rendering, and callback behavior still require in-world validation.
