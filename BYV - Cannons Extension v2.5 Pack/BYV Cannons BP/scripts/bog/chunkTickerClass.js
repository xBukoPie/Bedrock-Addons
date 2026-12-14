import { system, world, } from "@minecraft/server";
/*Heavily inspired by gameza_src's chunk loader system and Coolbep's, credit goes to them
gameza's code: https://github.com/gamezaSRC/ChunkLoader
link to gameza's github: https://github.com/gamezaSRC
discord: gameza_src
website that Coolbep's code is on: https://bedrock-resources.vercel.app/ (can't link the exact thing)
 */
system.run(() => {
    if (typeof world.getDynamicProperty("logs") !== "boolean") {
        world.setDynamicProperty("logs", false);
    }
});
function nameMaker(x, z, dimension) {
    return `NK_${x},${z},${dimension.id}`;
}
/**
 * @class chunkTicker
 * @description Manages ticking areas for the bombs of glory addon
 * @example itemUseTick.js
 * ```javascript
world.afterEvents.itemUse.subscribe((event) => {
  // Note, this chunk loading system is meant to tick one area at a time
  // it is not meant to tick more then one area at a time, if you need that rewrite it
  
    const entity = event.source;
    
    //tickingarea ID code
    const uuID = `${name}+${Math.floor(Math.random() * 101)}`;
    const nameID = `${uuID}`;

    x = Math.floor(entity.location.x / 16);
    z = Math.floor(entity.location.z / 16);
    location = { x: this.x * 16 + 8, y: 100, z: this.z * 16 + 8 }

    new chunkTicker(
      entity.dimension
      nameID
    )
    .load(
      location,
      nameID
    );

    if(entity.isSneaking) {
      new chunkTicker(
        entity.dimension,
        nameID)
        .unload();
      }
})
 */
class ChunkTicker {
    #name;
    #tickingarea;
    #dimension;
    /**
     * Requires location and dimension to do the ticking area process
     * @param {Dimension} dimensionOf Dimension
     * @param {string} nameID name of the ticking area (will have an ID version added via script)
     */
    constructor(dimensionOf, nameID) {
        this.#name = nameID;
        this.#tickingarea = world.tickingAreaManager;
        this.#dimension = dimensionOf;
    }
    /**
     * Loads a ticking area at the set location
     * @param {Vector3} locationVec - The location of the ticking area
     * @param {Boolean} nuclear - Whether to put this in the nuclear array, defaults to false
     * @param {import("@minecraft/server").TickingAreaOptions} options options for the ticking area
     * @returns {Promise<void>}
     * @throws Error if the ticking area manager is full
     */
    async load(locationVec, nuclear = false, options) {
        // If a ticking area with this name already exists, reuse it instead
        // of falling through into createTickingArea, which would throw on a
        // duplicate name and burn every retry attempt for no reason -- and
        // leave this existing area untouched and unaccounted for either way.
        const existing = this.#tickingarea.getTickingArea(this.#name);
        if (existing) {
            if (world.getDynamicProperty("logs") === true)
                world.sendMessage("ticking area " + this.#name + " already exists, reusing it");
            return existing;
        }
        if (!this.#tickingarea.hasCapacity(options)) {
            throw new Error("Ticking area manager became full");
        }
        try {
            await this.#tickingarea.createTickingArea(this.#name, options);
            if (world.getDynamicProperty("logs") === true)
                world.sendMessage("the §3ticking area " + this.#name + " has been created");
        }
        catch (err) {
            if (world.getDynamicProperty("logs") === true)
                world.sendMessage(`ticking area creation §cfailed§r, name ${this.#name}`);
            throw err;
        }
        const tickingArea = this.#tickingarea.getTickingArea(this.#name);
        if (!tickingArea) {
            throw new Error(`TickingArea ${this.#name} not found after creation`);
        }
        else if (world.getDynamicProperty("logs") === true) {
            world.sendMessage(`§lTickingArea ${this.#name} created, bbox=${JSON.stringify(tickingArea.boundingBox)}`);
        }
        return tickingArea;
    }
    /**
     * Unloads the ticking area
     * @throws Error if ticking area doesn't exist, doesn't have a name, or has more then one instance of it
     */
    async unload() {
        if (this.#tickingarea.hasTickingArea(this.#name)) {
            this.#tickingarea.removeTickingArea(this.#name);
        }
        else
            throw new Error("§4Ticking area in already doesn't exist or has more then one of it");
    }
    /**
     * Unloads all ticking areas created by the pack tickingmanager (same thing)
     * @throws Error if there are no ticking areas from the The pack tickingmanager
     */
    unloadall() {
        const tickArray = this.#tickingarea.getAllTickingAreas();
        if (tickArray === undefined || tickArray.length == 0)
            throw new Error("§4There are no ticking areas to get rid of from this TickingManager!");
        this.#tickingarea.removeAllTickingAreas();
    }
}
export { ChunkTicker };
