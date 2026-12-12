import test from "node:test";
import assert from "node:assert/strict";
import {getFacingTowardPlayer} from "../Behavior Pack/scripts/cannon/placement.js";
test("placement faces toward the player",()=>{
 assert.equal(getFacingTowardPlayer({x:0,y:0,z:1}),"north");
 assert.equal(getFacingTowardPlayer({x:0,y:0,z:-1}),"south");
 assert.equal(getFacingTowardPlayer({x:1,y:0,z:0}),"west");
 assert.equal(getFacingTowardPlayer({x:-1,y:0,z:0}),"east");
 assert.equal(getFacingTowardPlayer({x:0,y:1,z:0}),"down");
 assert.equal(getFacingTowardPlayer({x:0,y:-1,z:0}),"up");
});
test("placement uses the dominant view axis",()=>{
 assert.equal(getFacingTowardPlayer({x:.2,y:.1,z:.9}),"north");
 assert.equal(getFacingTowardPlayer({x:0,y:0,z:0}),undefined);
});
