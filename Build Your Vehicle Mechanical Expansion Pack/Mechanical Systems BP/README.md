# Mechanical Systems BP

Behavior Pack for the Build Your Vehicle Mechanical Expansion Pack.

## Current prototype

The pack registers four reusable component definitions and validates compatible logical connections between their ports. It also adds an **Interface Test Bench** block. Interact with the block in a Bedrock world to run an in-world interface test:

- Power Source → Rotary Motor (power)
- Control Console → Rotary Motor (control)
- Rotary Motor → Rotary Device (rotation)

The test builds a temporary graph and reports the result to the interacting player. It validates custom block-component registration, the interaction callback, component registration, and connection compatibility.

This is deliberately not a physics or power simulation. No force, energy, rotation, or control signal is transmitted yet. The test graph is recreated on each interaction and is not persisted.

## Obtaining the test block

Use the following command in a world with this behavior pack enabled:

```mcfunction
/give @s mechanical_systems:interface_test_bench
```

Place the block and interact with it.

## Tests

Run the framework tests from this directory:

```sh
npm test
```

The tests use Node's built-in test runner and do not require Minecraft to be installed. In-world validation still requires launching a Bedrock world with both the original add-on and this expansion enabled.

## Compatibility boundary

This pack depends on the original Build Your Vehicle behavior pack but does not modify its files or assume access to private runtime APIs. The test bench currently uses only the expansion's own registry, graph, and documented Bedrock custom block component API.
