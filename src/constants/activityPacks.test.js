import { PREDEFINED_ACTIVITY_PACKS } from "./activityPacks.js";
import { generateRewardCode, decodeRewardCode } from "../utils/rewardCodeUtils.js";

describe("PREDEFINED_ACTIVITY_PACKS", () => {
  test("contains only the Statistics MYP5 completed counters pack", () => {
    expect(Object.keys(PREDEFINED_ACTIVITY_PACKS)).toEqual(["estadi"]);
  });

  test("Statistics MYP5 completed pack has 5 counters totaling 10 points (2 pts each) and valid IDs", () => {
    const estadi = PREDEFINED_ACTIVITY_PACKS.estadi;
    expect(estadi.activities).toHaveLength(5);

    const totalPoints = estadi.activities.reduce((sum, a) => sum + a.pointsAwarded, 0);
    expect(totalPoints).toBe(10);

    const seen = new Set();
    for (const act of estadi.activities) {
      expect(act.sourceId).toBe("Estadi");
      expect(act.pointsAwarded).toBe(2);
      expect(act.rewardType).toBe("points");
      expect(act.isActive).toBe(true);
      expect(act.activityId.length).toBeGreaterThan(0);
      expect(act.activityId.length).toBeLessThanOrEqual(6);
      expect(seen.has(act.activityId)).toBe(false);
      seen.add(act.activityId);

      const code = generateRewardCode("student123", act.sourceId, act.activityId);
      const decoded = decodeRewardCode(code);
      expect(decoded.success).toBe(true);
      expect(decoded.sourceId).toBe(act.sourceId);
      expect(decoded.activityId).toBe(act.activityId);
    }

    expect(seen).toEqual(
      new Set([
        "cstRvC",
        "cstPsC",
        "cstRtC",
        "cstInC",
        "cstCoC",
      ])
    );
  });
});
