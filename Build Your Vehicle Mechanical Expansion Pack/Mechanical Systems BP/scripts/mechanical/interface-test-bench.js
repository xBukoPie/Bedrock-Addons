import { ConnectionGraph } from "./connection-graph.js";

export function buildInterfaceTestGraph(registry) {
  const graph = new ConnectionGraph();

  graph.addNode("bench:power", "mechanical_systems:power_source", registry);
  graph.addNode("bench:motor", "mechanical_systems:rotary_motor", registry);
  graph.addNode("bench:rotary_device", "mechanical_systems:rotary_device", registry);
  graph.addNode("bench:console", "mechanical_systems:control_console", registry);

  const connections = [
    { from: "bench:power", fromPort: "power_out", to: "bench:motor", toPort: "power_in" },
    { from: "bench:motor", fromPort: "rotation_out", to: "bench:rotary_device", toPort: "rotation_in" },
    { from: "bench:console", fromPort: "command_out", to: "bench:motor", toPort: "control_in" }
  ];

  const results = connections.map((connection) => graph.connect(connection));
  return {
    graph,
    nodeCount: graph.size,
    connectionCount: graph.getConnections().length,
    successfulConnections: results.filter(Boolean).length
  };
}

export function createInterfaceTestBenchComponent(registry) {
  return {
    onPlayerInteract(event) {
      const player = event.player;
      if (!player) return;

      try {
        const result = buildInterfaceTestGraph(registry);
        player.sendMessage(
          `[Mechanical Systems] Interface test: ${result.nodeCount} components, ${result.successfulConnections}/3 connections valid. Logical connectivity only; power and motion are not simulated yet.`
        );
      } catch (error) {
        player.sendMessage(`[Mechanical Systems] Interface test failed: ${error.message}`);
      }
    }
  };
}
