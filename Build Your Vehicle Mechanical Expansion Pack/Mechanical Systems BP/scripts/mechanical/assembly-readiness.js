const TYPES = Object.freeze({
  powerSource: "mechanical_systems:power_source",
  motor: "mechanical_systems:rotary_motor",
  rotaryDevice: "mechanical_systems:rotary_device",
  controlConsole: "mechanical_systems:control_console"
});

/**
 * Checks whether the placed assembly contains the complete logical drive
 * chain. This is a topology/readiness check, not a power or physics simulation.
 */
export function evaluateAssemblyReadiness(records, graph, dimensionId) {
  const recordsById = new Map(
    records
      .filter((record) => record.dimensionId === dimensionId)
      .map((record) => [record.instanceId, record])
  );
  const connections = graph.getConnections();

  const hasInterfaceLink = (typeA, portA, typeB, portB) =>
    connections.some((edge) => {
      const a = recordsById.get(edge.from);
      const b = recordsById.get(edge.to);
      if (!a || !b) return false;

      return (
        (a.typeId === typeA && edge.fromPort === portA &&
          b.typeId === typeB && edge.toPort === portB) ||
        (a.typeId === typeB && edge.fromPort === portB &&
          b.typeId === typeA && edge.toPort === portA)
      );
    });

  const powerConnected = hasInterfaceLink(
    TYPES.powerSource, "power_out", TYPES.motor, "power_in"
  );
  const controlConnected = hasInterfaceLink(
    TYPES.controlConsole, "command_out", TYPES.motor, "control_in"
  );
  const mechanicalConnected = hasInterfaceLink(
    TYPES.motor, "rotation_out", TYPES.rotaryDevice, "rotation_in"
  );

  return Object.freeze({
    powerConnected,
    controlConnected,
    mechanicalConnected,
    driveChainReady: powerConnected && controlConnected && mechanicalConnected
  });
}
