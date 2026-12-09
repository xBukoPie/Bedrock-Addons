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

export { DEFAULT_DRIVE_PROFILE };
