import { decodeComponentIdentity, encodeComponentIdentity } from "./component-config-store.js";

const STATE_A = "mechanical_systems:identity_a";
const STATE_B = "mechanical_systems:identity_b";
const STATE_C = "mechanical_systems:identity_c";

export function readComponentIdentity(permutation) {
  if (!permutation || typeof permutation.getState !== "function") return 0;
  try {
    return decodeComponentIdentity(
      permutation.getState(STATE_A) ?? permutation.getState("identity_a"),
      permutation.getState(STATE_B) ?? permutation.getState("identity_b"),
      permutation.getState(STATE_C) ?? permutation.getState("identity_c")
    );
  } catch {
    return 0;
  }
}

export function readComponentIdentityFromStates(states) {
  if (!states || typeof states !== "object") return 0;
  return decodeComponentIdentity(
    states[STATE_A] ?? states.identity_a,
    states[STATE_B] ?? states.identity_b,
    states[STATE_C] ?? states.identity_c
  );
}

export function ensureComponentIdentity(block, configStore, initialConfig = {}) {
  if (!block?.isValid || !block.permutation || typeof block.setPermutation !== "function") {
    throw new TypeError("A valid placed component block is required.");
  }
  const permutation = block.permutation;
  const currentId = readComponentIdentity(permutation);
  if (currentId && configStore.has(currentId)) return currentId;

  const id = configStore.allocate(initialConfig);
  const encoded = encodeComponentIdentity(id);
  block.setPermutation(
    permutation
      .withState(STATE_A, encoded.a)
      .withState(STATE_B, encoded.b)
      .withState(STATE_C, encoded.c)
  );
  return id;
}
