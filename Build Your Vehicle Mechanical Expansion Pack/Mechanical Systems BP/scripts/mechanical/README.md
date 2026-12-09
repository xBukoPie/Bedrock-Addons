# Mechanical Systems BP — foundation prototype

## Current scope
- Pack-owned component type registry.
- Four standardized port kinds: mechanical, power, control, and structural.
- Direction and channel compatibility checks.
- Persistent records for placed components.
- Face-adjacency discovery across all six block directions.
- A readiness evaluator for the power → motor → rotary-device chain and its control input.
- A deterministic rotary-drive simulation with abstract game units.
- An in-world Interface Test Bench report.

## Rotary simulation model
The first simulation accepts a power supply, motor demand, control command, rated speed,
rated torque, and load torque. It reports whether the motor can run and its resulting
speed and delivered torque.

The default profile is intentionally small and illustrative. Its values are game units,
not real-world engineering measurements. The model currently excludes inertia, heat,
fuel, gearing, transient behavior, and physical movement. It does not move Minecraft
blocks or entities.

## Deliberate limitations
A valid graph edge means only that two declared ports are compatible. The drive model
runs only after the required logical links are present. It is a deterministic calculation,
not a continuous physics simulation.

The original add-on is treated as an external dependency. No private script modules
or internal state are imported.

## In-world test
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
