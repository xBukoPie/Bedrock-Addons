import test from "node:test";
import assert from "node:assert/strict";
import {getCannonDirection,getProjectileOrigin,getProjectileStep} from "../Behavior Pack/scripts/cannon/projectile_math.js";
test("six cardinal directions are supported",()=>{assert.deepEqual(getCannonDirection("north"),{x:0,y:0,z:-1});assert.deepEqual(getCannonDirection("south"),{x:0,y:0,z:1});assert.deepEqual(getCannonDirection("east"),{x:1,y:0,z:0});assert.deepEqual(getCannonDirection("west"),{x:-1,y:0,z:0});assert.deepEqual(getCannonDirection("up"),{x:0,y:1,z:0});assert.deepEqual(getCannonDirection("down"),{x:0,y:-1,z:0});});
test("unknown facing is rejected",()=>assert.equal(getCannonDirection("diagonal"),null));
test("projectile origin begins outside muzzle",()=>assert.deepEqual(getProjectileOrigin({x:4,y:5,z:6},"east"),{x:5.3,y:5.5,z:6.5}));
test("projectile advances along its direction",()=>assert.deepEqual(getProjectileStep({x:1,y:2,z:3},{x:0,y:0,z:-1},2),{x:1,y:2,z:1}));
test("invalid speed is rejected",()=>assert.equal(getProjectileStep({x:0,y:0,z:0},{x:1,y:0,z:0},0),null));
