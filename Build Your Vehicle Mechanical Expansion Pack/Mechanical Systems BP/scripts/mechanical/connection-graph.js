/**
 * Validated logical connection graph for pack-owned machine components.
 * Connections express compatibility only; they do not transmit force, energy,
 * or signals until those systems are implemented.
 */
export class ConnectionGraph {
  #nodes = new Map();
  #connections = new Map();

  addNode(instanceId, typeId, registry) {
    if (typeof instanceId !== "string" || instanceId.length === 0) throw new TypeError("instanceId is required.");
    if (this.#nodes.has(instanceId)) throw new Error(`Machine component already exists: ${instanceId}`);
    const definition = registry.get(typeId);
    if (!definition) throw new Error(`Unknown component type: ${typeId}`);
    this.#nodes.set(instanceId,{instanceId,typeId,definition});
  }

  connect(connection) {
    const {from,fromPort,to,toPort} = connection ?? {};
    const source = this.#nodes.get(from);
    const target = this.#nodes.get(to);
    if (!source || !target) throw new Error("Both connected components must exist in this graph.");
    if (from === to) throw new Error("A component cannot connect to itself.");
    const a = source.definition.ports.find(port=>port.id===fromPort);
    const b = target.definition.ports.find(port=>port.id===toPort);
    if (!a || !b) throw new Error("The requested port does not exist.");
    if (a.kind !== b.kind || a.channel !== b.channel) throw new Error("Ports must have the same interface kind and channel.");
    if (!directionsCanConnect(a.direction,b.direction)) throw new Error("Port directions are incompatible.");
    const key = [from,fromPort,to,toPort].join("|");
    if (this.#connections.has(key)) return false;
    this.#connections.set(key,Object.freeze({from,fromPort,to,toPort,kind:a.kind}));
    return true;
  }

  removeNode(instanceId) {
    if (!this.#nodes.delete(instanceId)) return false;
    for (const [key,edge] of this.#connections) {
      if (edge.from===instanceId || edge.to===instanceId) this.#connections.delete(key);
    }
    return true;
  }

  getConnections(instanceId=undefined) {
    const edges = [...this.#connections.values()];
    return instanceId ? edges.filter(edge=>edge.from===instanceId || edge.to===instanceId) : edges;
  }
  get size() { return this.#nodes.size; }
}

function directionsCanConnect(a,b) {
  return (a==="output" && b==="input") || (a==="input" && b==="output") ||
    a==="bidirectional" || b==="bidirectional";
}
