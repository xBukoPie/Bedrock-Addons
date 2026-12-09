import { ConnectionGraph } from "./connection-graph.js";
import { createPlacedComponentRecord } from "./placed-component-store.js";

export function buildPlacedComponentGraph(records, registry, dimensionId) {
  const graph = new ConnectionGraph();
  const placed = records.filter((record) =>
    record.dimensionId === dimensionId && registry.has(record.typeId)
  );

  for (const record of placed) {
    graph.addNode(record.instanceId, record.typeId, registry);
  }

  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i];
      const b = placed[j];
      if (!areFaceAdjacent(a.location, b.location)) continue;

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
            // Adjacent ports that are incompatible by direction are simply not linked.
          }
        }
      }
    }
  }

  return { graph, placedCount: placed.length };
}

export function areFaceAdjacent(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) === 1;
}

export function createPlacedComponentBlockComponent(typeId, registry, store) {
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
        const { graph } = buildPlacedComponentGraph(store.getAll(), registry, event.dimension.id);
        sendComponentReport(event.player, record, registry, graph);
      } catch (error) {
        event.player.sendMessage(`[Mechanical Systems] Component inspection failed: ${error.message}`);
      }
    }
  };
}

export function createInterfaceTestBenchComponent(registry, store) {
  return {
    onPlayerInteract(event) {
      if (!event.player) return;
      try {
        const { graph, placedCount } = buildPlacedComponentGraph(store.getAll(), registry, event.dimension.id);
        const connections = graph.getConnections();
        const byKind = countByKind(connections);
        event.player.sendMessage(
          `[Mechanical Systems] Current-dimension assembly index: ${placedCount} placed components, ${connections.length} compatible face-adjacent links. Power: ${byKind.power}; mechanical: ${byKind.mechanical}; control: ${byKind.control}; structural: ${byKind.structural}. Links are logical only; no power or motion is simulated.`
        );
      } catch (error) {
        event.player.sendMessage(`[Mechanical Systems] Assembly inspection failed: ${error.message}`);
      }
    }
  };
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
