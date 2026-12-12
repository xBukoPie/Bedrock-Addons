import test from "node:test";
import assert from "node:assert/strict";
import {getCannonProfile,getRangeForBarrelCount} from "../Behavior Pack/scripts/cannon/range.js";

test("additional barrel sections increase range and speed",()=>{
 const short=getCannonProfile(1,0),long=getCannonProfile(4,0);
 assert.ok(long.range>short.range);
 assert.ok(long.speed>short.speed);
});
test("chamber sections also increase range and speed",()=>{
 const none=getCannonProfile(3,0),chambered=getCannonProfile(3,4);
 assert.ok(chambered.range>none.range);
 assert.ok(chambered.speed>none.speed);
});
test("barrel and chamber counts are independently capped",()=>{
 const max=getCannonProfile(999,999);
 assert.equal(max.barrels,30);
 assert.equal(max.chambers,6);
 assert.equal(max.range,340);
 assert.equal(max.speed,5.5);
});
test("invalid and negative counts safely produce base profile",()=>{
 const base=getCannonProfile(Number.NaN,-4);
 assert.equal(base.range,28);
 assert.equal(base.speed,1.05);
});
test("legacy range helper remains available",()=>{
 assert.equal(getRangeForBarrelCount(3),52);
});
