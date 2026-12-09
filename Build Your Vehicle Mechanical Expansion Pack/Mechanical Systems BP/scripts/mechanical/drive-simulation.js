const DEFAULT_DRIVE_PROFILE = Object.freeze({
  supply: 100,
  demand: 40,
  command: 1,
  ratedSpeed: 10,
  ratedTorque: 20,
  loadTorque: 8
});

/**
 * Deterministic, abstract rotary-drive simulation.
 *
 * Values are game units, not real-world engineering measurements. This
 * first model intentionally excludes inertia, heat, fuel, gearing, and physics.
 */
export function simulateRotaryDrive(profile = DEFAULT_DRIVE_PROFILE) {
  const values = {
    supply: profile.supply,
    demand: profile.demand,
    command: profile.command,
    ratedSpeed: profile.ratedSpeed,
    ratedTorque: profile.ratedTorque,
    loadTorque: profile.loadTorque
  };

  for (const [name, value] of Object.entries(values)) {
    if (!Number.isFinite(value) || value < 0) {
      throw new TypeError(`${name} must be a finite, non-negative number.`);
    }
  }

  if (values.demand === 0) {
    throw new RangeError("Motor demand must be greater than zero.");
  }
  if (values.command > 1) {
    throw new RangeError("Command must be between 0 and 1.");
  }

  const powerRatio = values.supply / values.demand;
  const hasPower = powerRatio >= 1;
  const hasCommand = values.command > 0;
  const loadWithinRating = values.loadTorque <= values.ratedTorque;
  const running = hasPower && hasCommand && loadWithinRating;

  return Object.freeze({
    running,
    hasPower,
    hasCommand,
    loadWithinRating,
    powerRatio,
    speed: running ? values.ratedSpeed * values.command : 0,
    availableTorque: running ? values.ratedTorque : 0,
    deliveredTorque: running ? values.loadTorque : 0,
    status: !hasPower
      ? "insufficient_power"
      : !hasCommand
        ? "no_control_signal"
        : !loadWithinRating
          ? "overloaded"
          : "running"
  });
}

/**
 * Advances an abstract rotary drive by one simulation interval.
 * All values are game units. This is not a physical engineering model.
 */
export function stepRotaryDrive(previousState = { speed: 0 }, profile, deltaSeconds) {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
    throw new TypeError("deltaSeconds must be a finite, non-negative number.");
  }
  const target = simulateRotaryDrive(profile);
  const acceleration = profile.acceleration ?? 20;
  const deceleration = profile.deceleration ?? 30;
  for (const [name, value] of Object.entries({ acceleration, deceleration })) {
    if (!Number.isFinite(value) || value < 0) {
      throw new TypeError(`${name} must be a finite, non-negative number.`);
    }
  }
  const currentSpeed = previousState.speed ?? 0;
  if (!Number.isFinite(currentSpeed) || currentSpeed < 0) {
    throw new TypeError("previousState.speed must be a finite, non-negative number.");
  }
  const targetSpeed = target.running ? target.speed : 0;
  const rate = targetSpeed >= currentSpeed ? acceleration : deceleration;
  const change = rate * deltaSeconds;
  const speed = targetSpeed > currentSpeed
    ? Math.min(targetSpeed, currentSpeed + change)
    : Math.max(targetSpeed, currentSpeed - change);

  return Object.freeze({
    ...target,
    speed,
    atTargetSpeed: speed === targetSpeed,
    status: target.running
      ? (speed === targetSpeed ? "running" : "starting")
      : (speed > 0 ? "stopping" : target.status)
  });
}

export { DEFAULT_DRIVE_PROFILE };
