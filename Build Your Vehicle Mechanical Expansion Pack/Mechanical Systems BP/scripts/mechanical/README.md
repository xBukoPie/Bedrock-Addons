# Mechanical Systems BP — foundation prototype

## Current scope
- Pack-owned component type registry.
- Four standardized port kinds: mechanical, power, control, and structural.
- Direction and channel compatibility checks.
- Persistent records for placed components.
- Face-aware port discovery across all six block directions, including per-component horizontal facing.
- A readiness evaluator for the power → motor → rotary-device chain and its control input.
- A deterministic rotary-drive simulation with abstract game units.
- A tick-driven runtime that advances motor speed gradually and independently tracks each motor assembly.
- An in-world Interface Test Bench report.

## Rotary simulation model
The first simulation accepts a power supply, motor demand, control command, rated speed,
rated torque, and load torque. It reports whether the motor can run and its resulting
speed and delivered torque.

The default profile is intentionally small and illustrative. Its values are game units,
not real-world engineering measurements. The model now advances over time using simple game-unit acceleration and deceleration.
The Bedrock adapter runs every five game ticks and updates each placed motor independently.
The model still excludes real inertia, heat, fuel, gearing, collisions, and physical movement.
It does not move Minecraft blocks or entities.

## Deliberate limitations
A valid graph edge means only that two declared ports are compatible. The drive model
runs only after the required logical links are present. It is a deterministic game simulation with a small stateful speed ramp, not a continuous
physics simulation. Power and control links are evaluated separately for each motor; a
connected rotary device supplies the modeled load.

The original add-on is treated as an external dependency. No private script modules
or internal state are imported.

## Current block identification\n\nThe block textures are temporary vanilla placeholders:\n\n| Block | Current placeholder texture | Purpose |\n| --- | --- | --- |\n| Power Source | Redstone Block | Supplies the motor with abstract power. |\n| Rotary Motor | Copper Block | Converts power and a control command into rotary output. |\n| Rotary Device | Iron Block | Represents a rotary load receiving the motor output. |\n| Control Console | Lapis Block | Provides the motor activation command. |\n| Interface Test Bench | Stone | Reports assembly links and live motor state. |\n\nThese textures are not final visual designs. Use the block names in the creative inventory\nto identify them; the placeholder materials are only visual stand-ins.\n\nIn this prototype, a Power Source supplies a fixed abstract power value and an adjacent\nControl Console supplies a constant full activation command. Neither block has a GUI,\nfuel inventory, or on/off interaction yet. The motor starts automatically when it has\npower and a control link. The rotary device adds a fixed abstract load; it does not animate.\n\n## In-world test
Enable the original Build Your Vehicle pack and both Mechanical Systems packs. Place
the Power Source, Rotary Motor, Rotary Device, and Control Console blocks so the required
interfaces are face-adjacent. Interact with the Interface Test Bench to inspect the
assembly and its simulated drive output.

## Automated tests
From this directory, run:

```sh
npm test
```

The Node test suite checks registry validation, port compatibility, persistence,
adjacency discovery, assembly readiness, and rotary simulation states. A GitHub Actions
workflow is configured to run the suite on changes to this behavior pack on the
Developments branch.


## Component settings

Interacting with a configurable component opens a Build Your Vehicle-style custom form.
The expansion uses the same `@minecraft/server-ui` custom-form and observable-control
pattern as the original pack. Values save as the player changes the controls.

| Component | Setting | Range | Default |
| --- | --- | ---: | ---: |
| Power Source | Power output | 0–200, step 5 | 100 |
| Rotary Motor | Target speed | 1–30 | 10 |
| Rotary Motor | Rated torque | 5–40 | 20 |
| Rotary Device | Load torque | 0–40 | 8 |
| Control Console | Send activation command | On / Off | On |

All values are abstract game units, not real-world engineering specifications.
The test bench remains an inspection tool and does not need a settings form.

## Stable identity across BYV assembly

Each configurable expansion block has three compact custom block states that encode
a stable component identity. BYV's observed assembly code preserves block permutation
states in its batch `localStates` records and in individual movable-block entities'
`rc_bv:bstates` property. The expansion reads those saved states without modifying
BYV's private batch data.

Settings themselves are stored in world dynamic properties, one record per component
identity. This separates the configuration from temporary BYV entity IDs, batch slots,
and local coordinates. The same identity can therefore be resolved after a BYV batch
is rebuilt, split, merged, or reconstructed as an individual movable block, provided
BYV carries the component's block states through that operation. When a component is
placed back into the world, its saved settings are copied back into the placed-component
simulation index.

The current identity space contains 4,095 IDs. Existing assemblies created before these
identity states were introduced use a temporary legacy entity-backed settings fallback;
those older records cannot be guaranteed to survive BYV entity replacement. Newly
placed components receive stable identities automatically.

**Compatibility boundary:** BYV's internal entity hierarchy, `rc_bv:batch` encoding,
and `rc_bv:bstates` property are private implementation details, not a supported public
API. The reader is isolated and fails closed on malformed or unknown data. The expansion
does not write to BYV-owned properties or modify the original pack. Runtime verification
in Minecraft is still required to confirm that the installed BYV version preserves custom
block states in every assembly, merge/split, and disassembly path.
