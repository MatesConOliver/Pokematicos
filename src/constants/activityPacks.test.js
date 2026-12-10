import { PREDEFINED_ACTIVITY_PACKS } from "./activityPacks.js";

describe("PREDEFINED_ACTIVITY_PACKS", () => {
  test("is empty so Bulk Upload only uses Paste JSON", () => {
    expect(PREDEFINED_ACTIVITY_PACKS).toEqual({});
  });
});
