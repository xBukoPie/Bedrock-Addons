/**
 * Game-balance progression, not a real-world ballistics model.
 * Each additional barrel section contributes a tunable amount of in-game travel,
 * with a hard cap so unusually long builds cannot create unbounded projectiles.
 */
export const DEFAULT_RANGE_PROFILE = Object.freeze({
  baseDistance: 28,
  distancePerBarrel: 8,
  maxBarrels: 24,
  maxDistance: 220,
});

export function getRangeForBarrelCount(barrelCount, profile = DEFAULT_RANGE_PROFILE) {
  const safeCount = Number.isFinite(barrelCount) ? Math.max(0, Math.floor(barrelCount)) : 0;
  const maxBarrels = Math.max(0, Math.floor(profile.maxBarrels));
  const effectiveBarrels = Math.min(safeCount, maxBarrels);
  const rawDistance = profile.baseDistance + effectiveBarrels * profile.distancePerBarrel;
  return Math.min(profile.maxDistance, Math.max(0, rawDistance));
}
