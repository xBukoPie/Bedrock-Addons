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
 * Bedrock tick adapter. Component settings are read from the placed-component
 * store; the simulation calculation remains pure and independently testable.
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
        const powerSource = findLinkedComponent(links, motor.instanceId, PORTS.power, POWER_TYPE, byId, "power_out");
        const controlConsole = findLinkedComponent(links, motor.instanceId, PORTS.control, CONTROL_TYPE, byId, "command_out");
        const rotaryDevice = findLinkedComponent(links, motor.instanceId, PORTS.mechanical, DEVICE_TYPE, byId, "rotation_in");
        const powerConnected = Boolean(powerSource);
        const controlConnected = Boolean(controlConsole);
        const mechanicalConnected = Boolean(rotaryDevice);
        const complete = powerConnected && controlConnected && mechanicalConnected;

        const motorConfig = motor.config ?? {};
        const powerConfig = powerSource?.config ?? {};
        const controlConfig = controlConsole?.config ?? {};
        const deviceConfig = rotaryDevice?.config ?? {};
        const profile = {
          ...DEFAULT_DRIVE_PROFILE,
          supply: powerConnected ? (powerConfig.output ?? DEFAULT_DRIVE_PROFILE.supply) : 0,
          command: controlConnected && controlConfig.enabled !== false ? 1 : 0,
          ratedSpeed: motorConfig.ratedSpeed ?? DEFAULT_DRIVE_PROFILE.ratedSpeed,
          ratedTorque: motorConfig.ratedTorque ?? DEFAULT_DRIVE_PROFILE.ratedTorque,
          loadTorque: mechanicalConnected ? (deviceConfig.loadTorque ?? DEFAULT_DRIVE_PROFILE.loadTorque) : 0,
          acceleration: motorConfig.acceleration ?? 20,
          deceleration: motorConfig.deceleration ?? 30
        };

        const previous = this.#states.get(motor.instanceId) ?? { speed: 0 };
        const state = stepRotaryDrive(previous, profile, deltaSeconds);
        this.#states.set(motor.instanceId, Object.freeze({
          motorInstanceId: motor.instanceId,
          dimensionId,
          powerConnected,
          controlConnected,
          mechanicalConnected,
          complete,
          ...state,
          hasControl: state.hasCommand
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

function findLinkedComponent(edges, motorId, motorPort, expectedType, recordsById, expectedPort) {
  for (const edge of edges) {
    const motorIsSource = edge.from === motorId;
    const connectedId = motorIsSource ? edge.to : edge.from;
    const connectedPort = motorIsSource ? edge.toPort : edge.fromPort;
    const localPort = motorIsSource ? edge.fromPort : edge.toPort;
    const connected = recordsById.get(connectedId);
    if (localPort === motorPort && connectedPort === expectedPort && connected?.typeId === expectedType) {
      return connected;
    }
  }
  return null;
}
