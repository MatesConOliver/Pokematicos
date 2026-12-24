import {
  DEFAULT_REWARD_SCOPE,
  computeRewardProgress,
  getRewardScopeLabel,
  isGroupAllowed,
  isIndividualAllowed,
  normalizeRewardScope,
  resolveRewardProgressDisplay,
} from "./rewardScopeUtils";

describe("rewardScopeUtils", () => {
  test("normalizeRewardScope defaults missing/invalid values to individual", () => {
    expect(DEFAULT_REWARD_SCOPE).toBe("individual");
    expect(normalizeRewardScope(undefined)).toBe("individual");
    expect(normalizeRewardScope(null)).toBe("individual");
    expect(normalizeRewardScope("")).toBe("individual");
    expect(normalizeRewardScope("invalid")).toBe("individual");
    expect(normalizeRewardScope("individual")).toBe("individual");
    expect(normalizeRewardScope("group")).toBe("group");
    expect(normalizeRewardScope("both")).toBe("both");
  });

  test("isIndividualAllowed and isGroupAllowed match each scope", () => {
    expect(isIndividualAllowed("individual")).toBe(true);
    expect(isGroupAllowed("individual")).toBe(false);

    expect(isIndividualAllowed("group")).toBe(false);
    expect(isGroupAllowed("group")).toBe(true);

    expect(isIndividualAllowed("both")).toBe(true);
    expect(isGroupAllowed("both")).toBe(true);

    expect(isIndividualAllowed(undefined)).toBe(true);
    expect(isGroupAllowed(undefined)).toBe(false);
  });

  test("computeRewardProgress handles partial, exact, over-100%, negative, and zero-cost values", () => {
    expect(computeRewardProgress({ currentPoints: 12.5, cost: 50 })).toEqual({
      current: 12.5,
      needed: 50,
      percent: 25,
      isComplete: false,
      isNegative: false,
      shouldShowBar: true,
    });

    expect(computeRewardProgress({ currentPoints: 50, cost: 50 })).toEqual({
      current: 50,
      needed: 50,
      percent: 100,
      isComplete: true,
      isNegative: false,
      shouldShowBar: true,
    });

    expect(computeRewardProgress({ currentPoints: 120, cost: 50 })).toEqual({
      current: 120,
      needed: 50,
      percent: 100,
      isComplete: true,
      isNegative: false,
      shouldShowBar: true,
    });

    expect(computeRewardProgress({ currentPoints: -4, cost: 20 })).toEqual({
      current: -4,
      needed: 20,
      percent: 0,
      isComplete: false,
      isNegative: true,
      shouldShowBar: true,
    });

    expect(computeRewardProgress({ currentPoints: 10, cost: 0 })).toEqual({
      current: 10,
      needed: 0,
      percent: 0,
      isComplete: false,
      isNegative: false,
      shouldShowBar: false,
    });
  });

  test("resolveRewardProgressDisplay follows student, admin, and lock matrix", () => {
    const student = { id: "s1", currentPoints: 10 };

    // Locked reward always hides progress
    expect(
      resolveRewardProgressDisplay({ rewardScope: "both", mode: "guest", activeStudent: student, isLocked: true })
    ).toEqual({
      normalizedScope: "both",
      showProgress: false,
      defaultView: null,
      canToggle: false,
      availableViews: [],
    });

    // Guest with no student unlocked sees no progress
    for (const scope of ["individual", "group", "both"]) {
      expect(
        resolveRewardProgressDisplay({ rewardScope: scope, mode: "guest", activeStudent: null })
      ).toEqual({
        normalizedScope: scope,
        showProgress: false,
        defaultView: null,
        canToggle: false,
        availableViews: [],
      });
    }

    // Active student sees all 3 scopes; only "both" defaults to group with toggle
    expect(
      resolveRewardProgressDisplay({ rewardScope: "individual", mode: "guest", activeStudent: student })
    ).toEqual({
      normalizedScope: "individual",
      showProgress: true,
      defaultView: "individual",
      canToggle: false,
      availableViews: ["individual"],
    });
    expect(
      resolveRewardProgressDisplay({ rewardScope: "group", mode: "guest", activeStudent: student })
    ).toEqual({
      normalizedScope: "group",
      showProgress: true,
      defaultView: "group",
      canToggle: false,
      availableViews: ["group"],
    });
    expect(
      resolveRewardProgressDisplay({ rewardScope: "both", mode: "guest", activeStudent: student })
    ).toEqual({
      normalizedScope: "both",
      showProgress: true,
      defaultView: "group",
      canToggle: true,
      availableViews: ["group", "individual"],
    });

    // Admin with no student selected sees group progress ONLY for group and both
    expect(
      resolveRewardProgressDisplay({ rewardScope: "individual", mode: "admin", activeStudent: null })
    ).toEqual({
      normalizedScope: "individual",
      showProgress: false,
      defaultView: null,
      canToggle: false,
      availableViews: [],
    });
    expect(
      resolveRewardProgressDisplay({ rewardScope: "group", mode: "admin", activeStudent: null })
    ).toEqual({
      normalizedScope: "group",
      showProgress: true,
      defaultView: "group",
      canToggle: false,
      availableViews: ["group"],
    });
    expect(
      resolveRewardProgressDisplay({ rewardScope: "both", mode: "admin", activeStudent: null })
    ).toEqual({
      normalizedScope: "both",
      showProgress: true,
      defaultView: "group",
      canToggle: false,
      availableViews: ["group"],
    });

    // Admin mirroring a selected student matches student view
    expect(
      resolveRewardProgressDisplay({ rewardScope: "both", mode: "admin", activeStudent: student })
    ).toEqual({
      normalizedScope: "both",
      showProgress: true,
      defaultView: "group",
      canToggle: true,
      availableViews: ["group", "individual"],
    });
  });

  test("getRewardScopeLabel returns readable labels", () => {
    expect(getRewardScopeLabel("individual")).toBe("Individual only");
    expect(getRewardScopeLabel("group")).toBe("Group only");
    expect(getRewardScopeLabel("both")).toBe("Group & individual");
  });
});
