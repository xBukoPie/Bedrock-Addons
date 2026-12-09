import { buildPlacedComponentGraph } from "./placed-components.js";
import { stepRotaryDrive, DEFAULT_DRIVE_PROFILE } from "./drive-simulation.js";

const MOTOR_TYPE = "mechanical_systems:rotary_motor";
const POWER_TYPE = "mechanical_systems:power_source";
const CONTROL_TYPE = "mechanical_systems:control_console";
const DEVICE_TYPE = "mechanical_systems:rotary_device";

const PORTS = Object.freeze({
  power: "power_in",
  control: "control_in",
  mechanical: "rotation_out"
});

/**
 * Bedrock tick adapter. The simulation itself remains pure and independently
 * testable; this class only discovers assemblies and advances their states.
 */
export class MechanicalSimulationRuntime {
  #store;
  #registry;
  #states = new Map();

  constructor(store, registry) {
    if (!store || typeof store.getAll !== "function") throw new TypeError("A placed-component store is required.");
    if (!registry || typeof registry.get !== "function") throw new TypeError("A component registry is required.");
    this.#store = store;
    this.#registry = registry;
  }

  tick(deltaSeconds = 0.25) {
    const records = this.#store.getAll();
    const dimensions = new Set(records.map((record) => record.dimensionId));
    const activeMotorIds = new Set();
    const snapshots = [];

    for (const dimensionId of dimensions) {
      const { graph } = buildPlacedComponentGraph(records, this.#registry, dimensionId);
      const dimensionRecords = records.filter((record) => record.dimensionId === dimensionId);
      const byId = new Map(dimensionRecords.map((record) => [record.instanceId, record]));

      for (const motor of dimensionRecords.filter((record) => record.typeId === MOTOR_TYPE)) {
        activeMotorIds.add(motor.instanceId);
        const links = graph.getConnections(motor.instanceId);
        const hasPower = hasLinkedType(links, motor.instanceId, PORTS.power, POWER_TYPE, byId, "power_out");
        const hasControl = hasLinkedType(links, motor.instanceId, PORTS.control, CONTROL_TYPE, byId, "command_out");
        const hasDevice = hasLinkedType(links, motor.instanceId, PORTS.mechanical, DEVICE_TYPE, byId, "rotation_in");
        const complete = hasPower && hasControl && hasDevice;
        const profile = {
          ...DEFAULT_DRIVE_PROFILE,
          supply: hasPower ? DEFAULT_DRIVE_PROFILE.supply : 0,
          command: hasControl ? DEFAULT_DRIVE_PROFILE.command : 0,
          loadTorque: hasDevice ? DEFAULT_DRIVE_PROFILE.loadTorque : 0
        };
        const previous = this.#states.get(motor.instanceId) ?? { speed: 0 };
        const state = stepRotaryDrive(previous, profile, deltaSeconds);
        this.#states.set(motor.instanceId, Object.freeze({
          motorInstanceId: motor.instanceId,
          dimensionId,
          hasPower,
          hasControl,
          hasDevice,
          complete,
          ...state
        }));
        snapshots.push(this.#states.get(motor.instanceId));
      }
    }

    for (const motorId of this.#states.keys()) {
      if (!activeMotorIds.has(motorId)) this.#states.delete(motorId);
    }
    return snapshots;
  }

  getStatesForDimension(dimensionId) {
    return [...this.#states.values()].filter((state) => state.dimensionId === dimensionId);
  }
}

function hasLinkedType(edges, motorId, motorPort, expectedType, recordsById, expectedPort) {
  return edges.some((edge) => {
    const motorIsSource = edge.from === motorId;
    const connectedId = motorIsSource ? edge.to : edge.from;
    const connectedPort = motorIsSource ? edge.toPort : edge.fromPort;
    const localPort = motorIsSource ? edge.fromPort : edge.toPort;
    const connected = recordsById.get(connectedId);
    return localPort === motorPort && connectedPort === expectedPort &&
      connected?.typeId === expectedType;
  });
}
