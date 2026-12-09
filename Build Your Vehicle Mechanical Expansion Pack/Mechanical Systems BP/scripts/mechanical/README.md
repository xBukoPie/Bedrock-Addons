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
pattern as the original pack. Values save as the player changes them and persist per
placed block in the expansion's world dynamic-property store.

| Component | Setting | Range | Default |
| --- | --- | ---: | ---: |
| Power Source | Power output | 0–200, step 5 | 100 |
| Rotary Motor | Target speed | 1–30 | 10 |
| Rotary Motor | Rated torque | 5–40 | 20 |
| Rotary Device | Load torque | 0–40 | 8 |
| Control Console | Send activation command | On / Off | On |

All values are abstract game units, not real-world engineering specifications.
The test bench remains an inspection tool and does not need a settings form.

Settings are currently keyed to the component's world placement record. This persists across ordinary world saves and placement-record refreshes, but it does not yet follow a component into a ByV physics assembly. That requires a supported way to map ByV's assembled component records back to expansion component identities; the original pack's internal assembly data is private and must be isolated behind a compatibility adapter rather than assumed to be a stable public API. The assembled-object component picker and assembly-safe configuration persistence remain pending.\n\nMechanical ports now declare the faces on which they connect. Horizontal port faces rotate with the component's stored facing; vertical faces remain vertical. A link is created only when the two ports face one another, their kinds and channels match, and their directions are compatible.\n\nSettings are read by the tick runtime. Lowering power below motor demand prevents startup;
disabling the console removes the command; increasing device load beyond motor rated torque
causes the motor to report an overload. Motor target speed and torque rating are configurable.

## BYV assembled-object compatibility

The expansion subscribes to entity interaction and walks the BYV rideable hierarchy
to locate `rc_bv:block_batch` entities. Its isolated compatibility reader supports
the observed BYV v1 JSON and v2/v3 compact batch encodings. Only batch cells whose
block type is registered by this expansion are shown in the BYV-style component picker.

Settings for an assembled component are stored in the corresponding BYV batch
entity's `mechanical_systems:assembly_configs` dynamic property. The key uses the
component type and its BYV-local cell coordinates, not the temporary entity ID or
display slot. Entity dynamic properties are saved with ordinary world saves, so
settings can survive a world save/reload while the same BYV batch entity remains.

**Compatibility boundary:** BYV's batch format and entity hierarchy are private
implementation details, not a supported public API. The reader is isolated and
fails closed on malformed or unknown data. If BYV rebuilds or splits a batch entity,
the new entity may not inherit this expansion-owned property. Transfer of settings
through batch rebuilds, merges/splits, and disassembly is not yet guaranteed. The
adapter does not write to BYV's `rc_bv:batch` data and does not modify original pack files.
