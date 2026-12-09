import test from "node:test";
import assert from "node:assert/strict";
import { simulateRotaryDrive, stepRotaryDrive, DEFAULT_DRIVE_PROFILE } from "../scripts/mechanical/drive-simulation.js";

test("default drive profile produces a running rotary output", () => {
  const result = simulateRotaryDrive();
  assert.equal(result.running, true);
  assert.equal(result.status, "running");
  assert.equal(result.speed, DEFAULT_DRIVE_PROFILE.ratedSpeed);
  assert.equal(result.availableTorque, DEFAULT_DRIVE_PROFILE.ratedTorque);
  assert.equal(result.deliveredTorque, DEFAULT_DRIVE_PROFILE.loadTorque);
});

test("insufficient supply prevents the motor from running", () => {
  const result = simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, supply: 20 });
  assert.equal(result.running, false);
  assert.equal(result.speed, 0);
  assert.equal(result.status, "insufficient_power");
});

test("zero command prevents the motor from running", () => {
  const result = simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, command: 0 });
  assert.equal(result.running, false);
  assert.equal(result.status, "no_control_signal");
});

test("a load above rated torque prevents the motor from running", () => {
  const result = simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, loadTorque: 25 });
  assert.equal(result.running, false);
  assert.equal(result.status, "overloaded");
});

test("partial command scales output speed", () => {
  const result = simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, command: 0.5 });
  assert.equal(result.running, true);
  assert.equal(result.speed, DEFAULT_DRIVE_PROFILE.ratedSpeed * 0.5);
});

test("invalid numeric values and zero motor demand are rejected", () => {
  assert.throws(() => simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, supply: -1 }), /non-negative/);
  assert.throws(() => simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, demand: 0 }), /greater than zero/);
  assert.throws(() => simulateRotaryDrive({ ...DEFAULT_DRIVE_PROFILE, command: 1.5 }), /between 0 and 1/);
});

test("stateful stepping ramps speed up and down over time", () => {
  const starting = stepRotaryDrive({ speed: 0 }, DEFAULT_DRIVE_PROFILE, 0.25);
  assert.equal(starting.status, "starting");
  assert.equal(starting.speed, 5);

  const running = stepRotaryDrive(starting, DEFAULT_DRIVE_PROFILE, 0.25);
  assert.equal(running.status, "running");
  assert.equal(running.speed, 10);

  const stopping = stepRotaryDrive(running, { ...DEFAULT_DRIVE_PROFILE, command: 0 }, 0.1);
  assert.equal(stopping.status, "stopping");
  assert.equal(stopping.speed, 7);
});
