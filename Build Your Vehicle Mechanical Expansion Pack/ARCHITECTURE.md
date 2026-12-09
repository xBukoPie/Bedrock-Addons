# Mechanical Systems Expansion — Architecture

## Product direction
A modular mechanical construction expansion for Build Your Vehicle v2.0. Military
engineering is one application of the framework, alongside industrial machinery,
transportation, and general contraptions.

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
channels match, and directions are compatible. Connections are logical relationships
only in this milestone.

## Current prototype
The BP contains a JavaScript registry and connection graph. Four abstract component
types demonstrate the interface model: Rotary Motor, Rotary Device, Control Console,
and Power Source. The RP contains localization scaffolding only.

## Compatibility
- BP depends on the original Build Your Vehicle BP UUID.
- RP depends on the original Build Your Vehicle RP UUID.
- The extension uses its own pack and module UUIDs.
- The extension does not edit, copy, or import private implementation files from the
  original pack.

## Known technical constraints
The original add-on's private runtime APIs are not presumed reusable. Integration must
use documented Bedrock APIs or an explicitly exposed extension interface. Before
connecting the graph to in-world entities, confirm target engine and Script API versions
in a Bedrock test world.
