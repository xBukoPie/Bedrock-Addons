# Mechanical Systems BP — foundation prototype

## Current scope
- Pack-owned component type registry.
- Four standardized port kinds: mechanical, power, control, and structural.
- Direction and channel compatibility checks.
- Connection graph with cleanup of dangling connections when a component is removed.
- Four abstract component definitions for testing the interface contract.

## Deliberate limitations
This prototype does not simulate torque, power consumption, physical forces, or
Build Your Vehicle internal structures. A valid graph edge means only that two
declared ports are compatible.

The original add-on is treated as an external dependency. No private script modules
or internal state are imported.

## Next integration step
Verify supported Bedrock Script API events and entity/block interfaces for representing
component instances in-world. Only then connect the graph to Minecraft entities or blocks.

## Automated tests

From this directory, run:

```sh
npm test
```

The Node test suite checks registry validation, port compatibility, duplicate connections,
and graph cleanup. A GitHub Actions workflow is configured to run the suite on changes
to this behavior pack on the Developments branch.
