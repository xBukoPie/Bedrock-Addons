/**
 * Abstract in-game progression. Chamber and barrel counts both contribute to
 * projectile speed and travel budget; these are gameplay values, not physics data.
 */
export const DEFAULT_RANGE_PROFILE = Object.freeze({
  baseDistance: 28, distancePerBarrel: 8, distancePerChamber: 12,
  baseSpeed: 1.05, speedPerBarrel: 0.12, speedPerChamber: 0.18,
  maxBarrels: 30, maxChambers: 6, maxDistance: 420, maxSpeed: 5.5,
});
function count(value, maximum) {
  return Math.min(maximum, Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);
}
export function getCannonProfile(barrelCount, chamberCount = 0, profile = DEFAULT_RANGE_PROFILE) {
  const barrels = count(barrelCount, profile.maxBarrels);
  const chambers = count(chamberCount, profile.maxChambers);
  return {
    barrels, chambers,
    range: Math.min(profile.maxDistance, Math.max(0, profile.baseDistance + barrels * profile.distancePerBarrel + chambers * profile.distancePerChamber)),
    speed: Math.min(profile.maxSpeed, Math.max(0, profile.baseSpeed + barrels * profile.speedPerBarrel + chambers * profile.speedPerChamber)),
  };
}
export function getRangeForBarrelCount(barrelCount, profile = DEFAULT_RANGE_PROFILE) {
  return getCannonProfile(barrelCount, 0, profile).range;
}
