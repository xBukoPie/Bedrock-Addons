import { decodeComponentIdentity, encodeComponentIdentity } from "./component-config-store.js";

const HIGH_STATE = "mechanical_systems:identity_hi";
const LOW_STATE = "mechanical_systems:identity_lo";

export function readComponentIdentity(permutation) {
  if (!permutation || typeof permutation.getState !== "function") return 0;
  try {
    const high = permutation.getState(HIGH_STATE) ?? permutation.getState("identity_hi");
    const low = permutation.getState(LOW_STATE) ?? permutation.getState("identity_lo");
    return decodeComponentIdentity(high, low);
  } catch {
    return 0;
  }
}

export function readComponentIdentityFromStates(states) {
  if (!states || typeof states !== "object") return 0;
  return decodeComponentIdentity(
    states[HIGH_STATE] ?? states.identity_hi,
    states[LOW_STATE] ?? states.identity_lo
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
  const nextPermutation = permutation
    .withState(HIGH_STATE, encoded.high)
    .withState(LOW_STATE, encoded.low);
  block.setPermutation(nextPermutation);
  return id;
}
