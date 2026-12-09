import test from "node:test";
import assert from "node:assert/strict";
import { registerCoreComponents } from "../scripts/mechanical/core-components.js";
import { buildInterfaceTestGraph } from "../scripts/mechanical/interface-test-bench.js";

test("interface test bench connects the four core component types", () => {
  const { registry } = registerCoreComponents();
  const result = buildInterfaceTestGraph(registry);

  assert.equal(result.nodeCount, 4);
  assert.equal(result.connectionCount, 3);
  assert.equal(result.successfulConnections, 3);
});
