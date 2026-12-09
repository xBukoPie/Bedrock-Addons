# Mechanical Systems Expansion — Architecture

## Product direction
A modular mechanical construction expansion for Build Your Vehicle v2.0. Industrial machinery,
transportation, general contraptions, and fictional military engineering are possible applications
of the shared mechanical framework.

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

## Current prototype
The Behavior Pack contains:
- A component type registry with four abstract types: Rotary Motor, Rotary Device,
  Control Console, and Power Source.
- A connection graph that validates compatible ports and removes dangling connections.
- An Interface Test Bench custom block. Interacting with it creates a temporary four-node
  graph and validates power, control, and rotational interface connections.

The test bench confirms that the expansion can register and respond to its own custom
Bedrock block component. It does not yet represent placed machine components, persist
assemblies, simulate power, or move blocks/entities. Its graph is rebuilt on every use.

## Next technical milestones
1. Convert the abstract component types into placed, identifiable in-world components.
2. Persist component identity and assembly membership safely across world reloads.
3. Add power demand/supply accounting before attempting motion simulation.
4. Define a narrow adapter boundary for any future interaction with Build Your Vehicle
   movable structures, using only documented or explicitly exposed interfaces.
5. Add motion and control simulation after the above contracts are testable.

## Compatibility
- BP depends on the original Build Your Vehicle BP UUID.
- RP depends on the original Build Your Vehicle RP UUID.
- The extension uses its own pack and module UUIDs.
- The extension does not edit, copy, or import private implementation files from the
  original pack.

## Technical constraints
The target manifest declares Bedrock 1.26.50 and stable `@minecraft/server` 2.10.0.
The in-world test bench uses the documented stable custom block component registration
flow. The actual target game build and world loading behavior still require in-world
validation. No Minecraft playtest has been completed yet.
