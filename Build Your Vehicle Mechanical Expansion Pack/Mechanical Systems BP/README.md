# Mechanical Systems BP

Behavior Pack for the Build Your Vehicle Mechanical Expansion Pack.

## Placed mechanical components

The first in-world component set contains four separate blocks:

- **Power Source** — provides a power output interface.
- **Rotary Motor** — accepts power and control inputs and exposes a rotational mechanical output.
- **Rotary Device** — accepts a rotational mechanical input.
- **Control Console** — exposes a command control output.

Place components so their blocks touch face-to-face. Adjacent compatible ports are automatically represented as logical links. Interacting with a component reports its adjacent component count and link types.

The **Interface Test Bench** inspects all indexed components in the current dimension and reports total component and connection counts.

## Obtaining the blocks

```mcfunction
/give @s mechanical_systems:power_source
/give @s mechanical_systems:rotary_motor
/give @s mechanical_systems:rotary_device
/give @s mechanical_systems:control_console
/give @s mechanical_systems:interface_test_bench
```

## Current behavior and limitations

- Component placements are indexed using a versioned world dynamic property, so the index survives world restarts.
- Breaking a component removes its entry from the index.
- The current connection rule is face adjacency. Port orientation and connector geometry are not modeled yet.
- The index is deliberately bounded by the Bedrock world dynamic-property string limit. A chunked storage backend will be needed before scaling to large builds.
- Links are logical only. No power, torque, rotation, motion, or control signals are simulated.
- The graph is rebuilt from the persisted component index when inspected; it is not yet a continuously running machine simulation.

## Tests

Run the framework tests from this directory:

```sh
npm test
```

The tests use Node's built-in test runner and do not require Minecraft to be installed. In-world validation still requires launching a Bedrock world with both the original add-on and this expansion enabled.

## Compatibility boundary

This pack depends on the original Build Your Vehicle behavior pack but does not modify its files or assume access to private runtime APIs. The placed blocks and their persistence are owned by this expansion.
