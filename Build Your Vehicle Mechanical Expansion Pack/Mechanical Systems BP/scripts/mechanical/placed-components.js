import { ConnectionGraph } from "./connection-graph.js";
import { createPlacedComponentRecord } from "./placed-component-store.js";
import { evaluateAssemblyReadiness } from "./assembly-readiness.js";

const FORWARD_NEIGHBORS = Object.freeze([
  Object.freeze({ x: 1, y: 0, z: 0 }),
  Object.freeze({ x: 0, y: 1, z: 0 }),
  Object.freeze({ x: 0, y: 0, z: 1 })
]);

export function buildPlacedComponentGraph(records, registry, dimensionId) {
  const graph = new ConnectionGraph();
  const placed = records.filter((record) =>
    record.dimensionId === dimensionId && registry.has(record.typeId)
  );
  const byLocation = new Map();

  for (const record of placed) {
    graph.addNode(record.instanceId, record.typeId, registry);
    byLocation.set(locationKey(record.location), record);
  }

  // Inspect only the three positive axes. Every face-adjacent pair is visited
  // exactly once, avoiding the previous all-pairs O(n²) scan.
  for (const record of placed) {
    for (const offset of FORWARD_NEIGHBORS) {
      const neighborLocation = {
        x: record.location.x + offset.x,
        y: record.location.y + offset.y,
        z: record.location.z + offset.z
      };
      const neighbor = byLocation.get(locationKey(neighborLocation));
      if (neighbor) connectCompatiblePorts(record, neighbor, registry, graph);
    }
  }

  return { graph, placedCount: placed.length };
}

export function areFaceAdjacent(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) === 1;
}

export function createPlacedComponentBlockComponent(typeId, registry, store, openSettings) {
  return {
    onPlace(event) {
      try {
        store.upsert(createPlacedComponentRecord(typeId, event.dimension.id, event.block.location));
      } catch (error) {
        console.warn(`[Mechanical Systems] Could not register placed component: ${error.message}`);
      }
    },

    onBreak(event) {
      try {
        const record = createPlacedComponentRecord(typeId, event.dimension.id, event.block.location);
        store.remove(record.instanceId);
      } catch (error) {
        console.warn(`[Mechanical Systems] Could not remove placed component: ${error.message}`);
      }
    },

    onPlayerInteract(event) {
      if (!event.player) return;
      try {
        const record = createPlacedComponentRecord(typeId, event.dimension.id, event.block.location);
        store.upsert(record);
        if (typeof openSettings === "function") {
          openSettings(event.player, record, store);
          return;
        }
        const { graph } = buildPlacedComponentGraph(store.getAll(), registry, event.dimension.id);
        sendComponentReport(event.player, record, registry, graph);
      } catch (error) {
        event.player.sendMessage(`[Mechanical Systems] Component inspection failed: ${error.message}`);
      }
    }
  };
}

export function createInterfaceTestBenchComponent(registry, store, simulationRuntime) {
  return {
    onPlayerInteract(event) {
      if (!event.player) return;
      try {
        const records = store.getAll();
        const { graph, placedCount } = buildPlacedComponentGraph(records, registry, event.dimension.id);
        const connections = graph.getConnections();
        const byKind = countByKind(connections);
        const runtimeStates = simulationRuntime?.getStatesForDimension(event.dimension.id) ?? [];
        const fallbackReadiness = evaluateAssemblyReadiness(records, graph, event.dimension.id);
        const readiness = runtimeStates.length
          ? {
              powerConnected: runtimeStates.some((state) => state.powerConnected),
              controlConnected: runtimeStates.some((state) => state.controlConnected),
              mechanicalConnected: runtimeStates.some((state) => state.mechanicalConnected),
              driveChainReady: runtimeStates.some((state) => state.complete)
            }
          : fallbackReadiness;
        const simulationSummary = runtimeStates.length
          ? " Live drive states: " + runtimeStates.map((state, index) => `motor ${index + 1} ${state.status}, speed ${state.speed.toFixed(1)} game units, delivered torque ${state.deliveredTorque.toFixed(1)} game units`).join("; ") + "."
          : " Live drive states: waiting for the next simulation tick or no motors are placed.";
        event.player.sendMessage(
          `[Mechanical Systems] Current-dimension assembly index: ${placedCount} placed components, ${connections.length} compatible face-adjacent links. Power: ${byKind.power}; mechanical: ${byKind.mechanical}; control: ${byKind.control}; structural: ${byKind.structural}. Drive chain: ${readiness.driveChainReady ? "READY" : "INCOMPLETE"} (power ${readiness.powerConnected ? "OK" : "missing"}, control ${readiness.controlConnected ? "OK" : "missing"}, mechanical ${readiness.mechanicalConnected ? "OK" : "missing"}).${simulationSummary} This is an abstract game-unit simulation, not physical movement.`
        );
      } catch (error) {
        event.player.sendMessage(`[Mechanical Systems] Assembly inspection failed: ${error.message}`);
      }
    }
  };
}

function connectCompatiblePorts(a, b, registry, graph) {
  const aPorts = registry.get(a.typeId).ports;
  const bPorts = registry.get(b.typeId).ports;

  for (const aPort of aPorts) {
    for (const bPort of bPorts) {
      if (aPort.kind !== bPort.kind || aPort.channel !== bPort.channel) continue;
      try {
        graph.connect({
          from: a.instanceId,
          fromPort: aPort.id,
          to: b.instanceId,
          toPort: bPort.id
        });
      } catch {
        // Matching interface kinds can still have incompatible directions.
      }
    }
  }
}

function sendComponentReport(player, record, registry, graph) {
  const definition = registry.get(record.typeId);
  const connections = graph.getConnections(record.instanceId);
  const byKind = countByKind(connections);
  const adjacentIds = new Set(connections.map((edge) =>
    edge.from === record.instanceId ? edge.to : edge.from
  ));
  player.sendMessage(
    `[Mechanical Systems] ${definition.displayName}: ${adjacentIds.size} adjacent component(s), ${connections.length} compatible interface link(s). Power ${byKind.power}, mechanical ${byKind.mechanical}, control ${byKind.control}, structural ${byKind.structural}.`
  );
}

function countByKind(connections) {
  const counts = { power: 0, mechanical: 0, control: 0, structural: 0 };
  for (const connection of connections) counts[connection.kind]++;
  return counts;
}

function locationKey(location) {
  return `${location.x},${location.y},${location.z}`;
}
