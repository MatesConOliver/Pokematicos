import { round2 } from "./helpers";

export const VALID_REWARD_SCOPES = ["individual", "group", "both"];
export const DEFAULT_REWARD_SCOPE = "individual";

/**
 * Normalizes a reward redemption scope to "individual" (default), "group", or "both".
 */
export function normalizeRewardScope(scope) {
  return VALID_REWARD_SCOPES.includes(scope) ? scope : DEFAULT_REWARD_SCOPE;
}

export function isIndividualAllowed(scope) {
  const normalized = normalizeRewardScope(scope);
  return normalized === "individual" || normalized === "both";
}

export function isGroupAllowed(scope) {
  const normalized = normalizeRewardScope(scope);
  return normalized === "group" || normalized === "both";
}

/**
 * Computes normalized progress metrics for a reward cost.
 * - Negative balances clamp bar width to 0% while keeping the real current value.
 * - Balances >= cost clamp bar width to 100% while marking isComplete = true.
 * - Cost <= 0 hides the bar (shouldShowBar = false).
 */
export function computeRewardProgress({ currentPoints = 0, cost = 0 } = {}) {
  const current = round2(Number(currentPoints) || 0);
  const needed = round2(Number(cost) || 0);

  if (needed <= 0) {
    return {
      current,
      needed,
      percent: 0,
      isComplete: false,
      isNegative: current < 0,
      shouldShowBar: false,
    };
  }

  const rawPercent = (current / needed) * 100;
  const percent = Math.min(100, Math.max(0, rawPercent));

  return {
    current,
    needed,
    percent,
    isComplete: current >= needed,
    isNegative: current < 0,
    shouldShowBar: true,
  };
}

/**
 * Resolves whether and how a reward card should display progress.
 * - Locked rewards (evolution or combo) hide progress until unlocked.
 * - When a student profile is active (unlocked PIN session or admin mirroring a selected student):
 *   - "individual": individual only (no toggle)
 *   - "group": group only (no toggle)
 *   - "both": group first by default, toggleable to individual
 * - When NO student profile is active:
 *   - Admin: group progress only for "group" and "both" rewards (no toggle)
 *   - Guest: no progress (just needed pts)
 */
export function resolveRewardProgressDisplay({
  rewardScope,
  mode = "guest",
  activeStudent = null,
  isLocked = false,
} = {}) {
  const normalized = normalizeRewardScope(rewardScope);

  if (isLocked) {
    return {
      normalizedScope: normalized,
      showProgress: false,
      defaultView: null,
      canToggle: false,
      availableViews: [],
    };
  }

  if (activeStudent) {
    if (normalized === "both") {
      return {
        normalizedScope: normalized,
        showProgress: true,
        defaultView: "group",
        canToggle: true,
        availableViews: ["group", "individual"],
      };
    }
    return {
      normalizedScope: normalized,
      showProgress: true,
      defaultView: normalized,
      canToggle: false,
      availableViews: [normalized],
    };
  }

  if (mode === "admin" && isGroupAllowed(normalized)) {
    return {
      normalizedScope: normalized,
      showProgress: true,
      defaultView: "group",
      canToggle: false,
      availableViews: ["group"],
    };
  }

  return {
    normalizedScope: normalized,
    showProgress: false,
    defaultView: null,
    canToggle: false,
    availableViews: [],
  };
}

export function getRewardScopeLabel(scope) {
  const normalized = normalizeRewardScope(scope);
  if (normalized === "group") return "Group only";
  if (normalized === "both") return "Group & individual";
  return "Individual only";
}
