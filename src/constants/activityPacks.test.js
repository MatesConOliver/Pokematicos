import { PREDEFINED_ACTIVITY_PACKS } from "./activityPacks.js";

describe("PREDEFINED_ACTIVITY_PACKS", () => {
  test("contains only the dineroMYP4 pack with valid Dinero reward definitions", () => {
    expect(Object.keys(PREDEFINED_ACTIVITY_PACKS)).toEqual(["dineroMYP4"]);

    const pack = PREDEFINED_ACTIVITY_PACKS.dineroMYP4;
    expect(pack.id).toBe("dineroMYP4");
    expect(pack.label).toBe("Dinero 3º ESO / MYP 4 (10)");
    expect(pack.activities).toHaveLength(10);

    expect(pack.activities.map((a) => a.activityId)).toEqual([
      "H01",
      "H02",
      "H03",
      "H04",
      "H05",
      "S01",
      "S02",
      "S03",
      "S04",
      "S05",
    ]);

    for (const act of pack.activities) {
      expect(act.sourceId).toBe("Dinero");
      expect(act.sourceId.length).toBeLessThanOrEqual(6);
      expect(act.activityId.length).toBeLessThanOrEqual(6);
      expect(act.name.trim().length).toBeGreaterThan(0);
      expect(act.description.trim().length).toBeGreaterThan(0);
      expect(act.pointsAwarded).toBe(0);
      expect(act.rewardType).toBe("points");
      expect(act.cardId).toBe("");
      expect(act.isActive).toBe(true);
    }
  });
});

