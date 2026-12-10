// Extracted from BoG Remake 1.3.5, Abbadon.
import { system, world } from "@minecraft/server";
import { ChunkTicker } from "./chunkTickerClass.js";
export async function loadTickingAreaWithRetry(dimension, nameId, location, bounds, maxAttempts = 10, retryDelayTicks = 20) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await new ChunkTicker(dimension, nameId).load(location, true, {
                dimension,
                from: bounds.from,
                to: bounds.to,
            });
        }
        catch (err) {
            if (world.getDynamicProperty("logs") === true)
                world.sendMessage(`§eTicking area ${nameId} attempt ${attempt}/${maxAttempts} failed: ${err}`);
            if (attempt === maxAttempts)
                return null;
            await new Promise((resolve) => system.runTimeout(() => resolve(), retryDelayTicks));
        }
    }
    return null;
}
export function chunkBoundsFromBlock(x, z, minY = 0, maxY = 255) {
    const chunkX = Math.floor(x / 16) * 16;
    const chunkZ = Math.floor(z / 16) * 16;
    return {
        from: { x: chunkX, y: minY, z: chunkZ },
        to: { x: chunkX + 15, y: maxY, z: chunkZ + 15 },
    };
}
