import {
  redeemRewardCode,
  getActivityFromCatalogue,
  hasStudentRedeemedActivity,
  recordAndAwardAchievement,
  addActivityToCatalogue,
  bulkAddActivitiesToCatalogue,
  updateActivityInCatalogue,
  getActivityCatalogue,
  deleteActivityFromCatalogue,
  reconcileAndEnrichStudentHistory,
} from "./rewardCodeService";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { generateRewardCode, decodeRewardCode } from "../utils/rewardCodeUtils";
import { todayISODate } from "../utils/dateUtils";

jest.mock("firebase/firestore", () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  deleteDoc: jest.fn(),
  writeBatch: jest.fn(),
  serverTimestamp: jest.fn(() => "SERVER_TS"),
}));

const FIXED_NOW_ISO = "2026-03-16T12:00:00.000Z";
const FIXED_TODAY = "2026-03-16";

function deepClone(value) {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map((item) => deepClone(item));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = deepClone(v);
  }
  return out;
}

function makeSnapshot(items) {
  return {
    docs: items.map((item, idx) => ({
      id: item.id || `doc_${idx}`,
      data: () => item,
    })),
  };
}

function makeDocSnap(data, id = "doc_id") {
  if (data === null || data === undefined) {
    return {
      id,
      exists: () => false,
      data: () => undefined,
    };
  }
  return {
    id,
    exists: () => true,
    data: () => deepClone(data),
  };
}

function createBatchRecorder({ failOnBatchIndex = null, error = new Error("Batch commit failed") } = {}) {
  const batches = [];

  writeBatch.mockImplementation(() => {
    const batchIndex = batches.length;
    const record = {
      index: batchIndex,
      sets: [],
      updates: [],
      deletes: [],
      committed: false,
      commitError: null,
    };
    batches.push(record);

    return {
      set: jest.fn((ref, data, options) => {
        record.sets.push({
          path: ref.path,
          data: deepClone(data),
          options: options ? deepClone(options) : undefined,
        });
      }),
      update: jest.fn((ref, data) => {
        record.updates.push({
          path: ref.path,
          data: deepClone(data),
        });
      }),
      delete: jest.fn((ref) => {
        record.deletes.push({ path: ref.path });
      }),
      commit: jest.fn(async () => {
        if (failOnBatchIndex === batchIndex) {
          record.commitError = error;
          throw error;
        }
        record.committed = true;
      }),
    };
  });

  return batches;
}

function createWriteCaptures() {
  const setCalls = [];
  const updateCalls = [];
  const deleteCalls = [];

  setDoc.mockImplementation(async (ref, data, options) => {
    setCalls.push({
      path: ref.path,
      data: deepClone(data),
      options: options ? deepClone(options) : undefined,
    });
  });
  updateDoc.mockImplementation(async (ref, data) => {
    updateCalls.push({
      path: ref.path,
      data: deepClone(data),
    });
  });
  deleteDoc.mockImplementation(async (ref) => {
    deleteCalls.push({ path: ref.path });
  });

  return { setCalls, updateCalls, deleteCalls };
}

function makeCode(studentId, sourceId, activityId) {
  return generateRewardCode(studentId, sourceId, activityId);
}

function makeComboCardFixtures() {
  const baseCard = {
    id: "card_alpha",
    title: "Alpha Fox",
    category: "points",
    imageURL: "https://example.invalid/alpha.png",
    imageURL2: "https://example.invalid/alpha2.png",
  };
  const comboPointsCard = {
    id: "combo_pts",
    title: "Alpha Duo",
    category: "points",
    points: 20,
    imageURL: "https://example.invalid/combo.png",
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "per_period",
      requirements: [{ cardId: "card_alpha", count: 1 }],
    },
  };
  const comboRewardCard = {
    id: "combo_rew",
    title: "Golden Pass",
    category: "rewards",
    points: 50,
    combo: {
      isCombo: true,
      period: "month",
      repeatMode: "once",
      requirements: [{ cardId: "card_alpha", count: 1 }],
    },
  };
  const xpCard = {
    id: "card_xp",
    title: "XP Booster",
    category: "experience",
    multiplierBonus: 0.25,
  };
  return {
    baseCard,
    comboPointsCard,
    comboRewardCard,
    xpCard,
    allCards: [baseCard, comboPointsCard, comboRewardCard, xpCard],
  };
}

function routeDocs(docMap) {
  getDoc.mockImplementation(async (ref) => {
    if (Object.prototype.hasOwnProperty.call(docMap, ref.path)) {
      const value = docMap[ref.path];
      if (value instanceof Error) throw value;
      return makeDocSnap(value, ref.path.split("/").pop());
    }
    return makeDocSnap(null, ref.path.split("/").pop());
  });
}

function routeCollections(colMap) {
  getDocs.mockImplementation(async (ref) => {
    if (Object.prototype.hasOwnProperty.call(colMap, ref.path)) {
      const value = colMap[ref.path];
      if (value instanceof Error) throw value;
      return makeSnapshot(value);
    }
    return makeSnapshot([]);
  });
}

describe("rewardCodeService", () => {
  let consoleErrorSpy;
  let consoleWarnSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    collection.mockImplementation((_db, path) => ({ path }));
    doc.mockImplementation((_db, path) => ({ path }));
    serverTimestamp.mockImplementation(() => "SERVER_TS");
    setDoc.mockResolvedValue(undefined);
    updateDoc.mockResolvedValue(undefined);
    deleteDoc.mockResolvedValue(undefined);
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  describe("redeemRewardCode", () => {
    test("returns missing required parameters when any core arg is absent", async () => {
      const valid = { db: {}, classId: "c1", studentId: "s1", codeString: "PKM-TEST" };
      for (const field of ["db", "classId", "studentId", "codeString"]) {
        const res = await redeemRewardCode({ ...valid, [field]: undefined });
        expect(res).toEqual({
          success: false,
          message: "Missing required parameters",
        });
      }
      expect(getDoc).not.toHaveBeenCalled();
    });

    test("rejects invalid or incomplete codes with decoded error", async () => {
      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_1",
        codeString: "NOT-A-VALID-CODE",
      });
      expect(res.success).toBe(false);
      expect(res.message).toBe("This code is invalid or incomplete.");
      expect(res.error).toBeTruthy();
      expect(getDoc).not.toHaveBeenCalled();
    });

    test("rejects a valid code belonging to another student", async () => {
      const code = makeCode("stu_other", "MATH", "Q1");
      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_current",
        codeString: code,
      });
      expect(res).toEqual({
        success: false,
        message: "This code belongs to another student.",
      });
      expect(getDoc).not.toHaveBeenCalled();
    });

    test("rejects when activity is not in catalogue or is inactive", async () => {
      const code = makeCode("stu_1", "MATH", "Q1");
      const decoded = decodeRewardCode(code);
      const catPath = `classes/c1/activityCatalogue/${decoded.sourceId}_${decoded.activityId}`;

      routeDocs({});
      const missingRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_1",
        codeString: code,
      });
      expect(missingRes).toEqual({
        success: false,
        message: "This activity is not registered.",
      });

      routeDocs({
        [catPath]: { name: "Old Quiz", pointsAwarded: 10, rewardType: "points", isActive: false },
      });
      const inactiveRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_1",
        codeString: code,
      });
      expect(inactiveRes).toEqual({
        success: false,
        message: "This activity is no longer available.",
      });
    });

    test("redeems a points-only activity end-to-end with real generate/decode and never calls alertFn", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const code = makeCode("stu_1", "ALG", "EX1");
      const decoded = decodeRewardCode(code);
      const batches = createBatchRecorder();
      const alertFn = jest.fn();

      routeDocs({
        [`classes/c1/activityCatalogue/${decoded.sourceId}_${decoded.activityId}`]: {
          name: "Algebra Set 1",
          description: "Linear equations",
          pointsAwarded: 12.5,
          rewardType: "points",
          isActive: true,
        },
        "classes/c1/students/stu_1": {
          currentPoints: 5,
          multiplier: 1.2,
          cards: [],
          rewardsHistory: [{ id: "old_1", type: "reward", cost: 10, name: "Sticker" }],
        },
      });

      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_1",
        codeString: code,
        alertFn,
      });

      expect(res.success).toBe(true);
      expect(res.message).toBe("Achievement successfully redeemed!");
      expect(res.achievement.effectivePointsAwarded).toBe(15);
      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(true);
      expect(batches[0].updates[0].data.currentPoints).toBe(20);
      expect(batches[0].updates[0].data.rewardsHistory).toHaveLength(2);
      expect(batches[0].updates[0].data.rewardsHistory[0]).toEqual({
        id: "old_1",
        type: "reward",
        cost: 10,
        name: "Sticker",
      });
      expect(alertFn).not.toHaveBeenCalled();
      expect(getDocs).not.toHaveBeenCalled();
    });

    test("redeems a card-only activity and a combined activity with combo grants and unlocked rewards", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard, allCards } = makeComboCardFixtures();
      const batches = createBatchRecorder();

      const cardCode = makeCode("stu_2", "GEO", "C1");
      const cardDecoded = decodeRewardCode(cardCode);

      routeDocs({
        [`classes/c1/activityCatalogue/${cardDecoded.sourceId}_${cardDecoded.activityId}`]: {
          name: "Geo Challenge",
          pointsAwarded: 0,
          rewardType: "card",
          cardId: "card_alpha",
          isActive: true,
        },
        "classes/c1/students/stu_2": {
          currentPoints: 10,
          multiplier: 1,
          cards: [],
          rewardsHistory: [],
        },
        "classes/c1/cards/card_alpha": baseCard,
      });

      const cardOnlyRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_2",
        codeString: cardCode,
        allCards: [baseCard],
      });

      expect(cardOnlyRes.success).toBe(true);
      expect(cardOnlyRes.message).toBe('Achievement redeemed! Card "Alpha Fox" added to your collection.');
      expect(cardOnlyRes.achievement.effectivePointsAwarded).toBe(0);
      expect(batches[0].updates[0].data.rewardsHistory[0].type).toBe("card");

      const bothCode = makeCode("stu_3", "STAT", "B1");
      const bothDecoded = decodeRewardCode(bothCode);

      routeDocs({
        [`classes/c1/activityCatalogue/${bothDecoded.sourceId}_${bothDecoded.activityId}`]: {
          name: "Stats Boss",
          pointsAwarded: 10,
          rewardType: "both",
          linkedCardId: "card_alpha",
          isActive: true,
        },
        "classes/c1/students/stu_3": {
          currentPoints: 100,
          multiplier: 1,
          cards: [{ id: "owned_xp", cardId: "card_xp", title: "XP Booster" }],
          rewardsHistory: [],
        },
        "classes/c1/cards/card_alpha": baseCard,
      });

      const bothRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_3",
        codeString: bothCode,
        allCards,
      });

      expect(bothRes.success).toBe(true);
      expect(bothRes.message).toBe(
        'Achievement redeemed! Card "Alpha Fox" added and combo unlocked: "Alpha Duo"; reward unlocked: "Golden Pass"!'
      );
      expect(bothRes.achievement.effectivePointsAwarded).toBe(12.5);
      expect(bothRes.achievement.comboCards).toHaveLength(1);
      expect(bothRes.achievement.comboCards[0].pointsGranted).toBe(25);
      expect(bothRes.achievement.unlockedComboRewards).toHaveLength(1);
      expect(bothRes.achievement.unlockedComboRewards[0].cardId).toBe("combo_rew");
      expect(batches[1].updates[0].data.currentPoints).toBe(137.5);
      expect(batches[1].updates[0].data.comboClaims.combo_pts.everClaimed).toBe(true);
      expect(batches[1].updates[0].data.comboClaims.combo_rew.everClaimed).toBe(true);
    });

    test("blocks duplicate redemption when points-only or when card is already owned", async () => {
      const code = makeCode("stu_1", "MATH", "DUP");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Duplicate Quiz",
          pointsAwarded: 10,
          rewardType: "points",
          isActive: true,
        },
        [`classes/c1/students/stu_1/achievements/${compId}`]: { sourceId: decoded.sourceId },
      });

      const ptsRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_1",
        codeString: code,
      });
      expect(ptsRes).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(updateDoc).not.toHaveBeenCalled();

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Duplicate Card Quiz",
          pointsAwarded: 10,
          rewardType: "both",
          cardId: "card_alpha",
          isActive: true,
        },
        [`classes/c1/students/stu_1/achievements/${compId}`]: { sourceId: decoded.sourceId },
        "classes/c1/students/stu_1": {
          cards: [{ id: "own_1", cardId: "card_alpha", title: "Alpha Fox" }],
          rewardsHistory: [],
        },
      });

      const cardOwnedRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_1",
        codeString: code,
      });
      expect(cardOwnedRes).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("recovers missing card for already-redeemed activity with 0 base points and triggers combo grants", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard, allCards } = makeComboCardFixtures();
      const captures = createWriteCaptures();
      const code = makeCode("stu_rec", "MATH", "REC1");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Recovery Quiz",
          pointsAwarded: 30,
          rewardType: "both",
          cardId: "card_alpha",
          isActive: true,
        },
        [`classes/c1/students/stu_rec/achievements/${compId}`]: { sourceId: decoded.sourceId },
        "classes/c1/students/stu_rec": {
          currentPoints: 50,
          multiplier: 1,
          cards: [{ id: "existing_1", cardId: "other_card", title: "Other" }],
          comboClaims: {
            old_combo: { everClaimed: true, lastPeriodKey: "2026-01", periodKeys: ["2026-01"] },
          },
          rewardsHistory: [
            { id: "h_other", type: "reward", cost: 5, name: "Pen" },
            { id: "h_rec", name: "Recovery Quiz", pointsAwarded: 30 },
          ],
        },
        "classes/c1/cards/card_alpha": baseCard,
      });
      routeCollections({
        "classes/c1/cards": allCards,
      });

      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_rec",
        codeString: code,
        allCards: null,
      });

      expect(res.success).toBe(true);
      expect(res.message).toBe(
        'Reward card "Alpha Fox" added and combo unlocked: "Alpha Duo"; reward unlocked: "Golden Pass"!'
      );
      expect(res.achievement.cardId).toBe("card_alpha");
      expect(res.achievement.cardName).toBe("Alpha Fox");
      expect(res.achievement.effectivePointsAwarded).toBe(20);
      expect(getDocs).toHaveBeenCalledTimes(1);
      expect(captures.updateCalls).toHaveLength(1);
      const payload = captures.updateCalls[0].data;
      expect(payload.currentPoints).toBe(70); // 50 + 0 (no re-award of 30) + 20 (combo)
      expect(payload.cards.find((c) => c.cardId === "card_alpha").pointsGranted).toBe(0);
      expect(payload.cards.find((c) => c.cardId === "other_card")).toBeDefined();
      expect(payload.comboClaims.old_combo).toEqual({
        everClaimed: true,
        lastPeriodKey: "2026-01",
        periodKeys: ["2026-01"],
      });
      expect(payload.comboClaims.combo_pts.everClaimed).toBe(true);
      expect(payload.comboClaims.combo_rew.everClaimed).toBe(true);
      expect(payload.rewardsHistory[1]).toEqual(
        expect.objectContaining({
          id: "h_rec",
          cardId: "card_alpha",
          cardTitle: "Alpha Fox",
          source: decoded.sourceId,
          sourceId: decoded.sourceId,
          activityId: decoded.activityId,
          activityName: "Recovery Quiz",
          isCodeRedemption: true,
        })
      );
    });

    test("recovery without combos omits currentPoints update and enriches history matched by sourceId/activityId", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const captures = createWriteCaptures();
      const code = makeCode("stu_rec2", "MATH", "REC2");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Recovery Simple",
          pointsAwarded: 15,
          rewardType: "card",
          cardId: "card_solo",
          isActive: true,
        },
        [`classes/c1/students/stu_rec2/achievements/${compId}`]: { sourceId: decoded.sourceId },
        "classes/c1/students/stu_rec2": {
          currentPoints: 40,
          cards: [],
          rewardsHistory: [
            {
              id: "h_match",
              sourceId: decoded.sourceId,
              activityId: decoded.activityId,
              activityName: "Old Name",
            },
          ],
        },
        "classes/c1/cards/card_solo": { name: "Solo Card Name" },
      });

      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_rec2",
        codeString: code,
        allCards: [{ id: "card_solo", title: "Solo Card Name" }],
      });

      expect(res.success).toBe(true);
      expect(res.message).toBe('Reward card "Solo Card Name" added to your collection!');
      expect(res.achievement.effectivePointsAwarded).toBe(0);
      expect(captures.updateCalls[0].data).not.toHaveProperty("currentPoints");
      expect(captures.updateCalls[0].data).not.toHaveProperty("comboClaims");
      expect(captures.updateCalls[0].data.rewardsHistory[0].cardId).toBe("card_solo");
      expect(captures.updateCalls[0].data.rewardsHistory[0].activityName).toBe("Recovery Simple");
    });

    test("recovery falls through to already-completed failure when student or card definition is missing", async () => {
      const code = makeCode("stu_miss", "MATH", "MISS");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;

      // Student doc missing
      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Missing Student Recovery",
          rewardType: "card",
          cardId: "card_missing",
          isActive: true,
        },
        [`classes/c1/students/stu_miss/achievements/${compId}`]: { sourceId: decoded.sourceId },
      });
      const resNoStudent = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_miss",
        codeString: code,
      });
      expect(resNoStudent).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });

      // Card definition doc missing
      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Missing Card Recovery",
          rewardType: "card",
          cardId: "card_missing",
          isActive: true,
        },
        [`classes/c1/students/stu_miss/achievements/${compId}`]: { sourceId: decoded.sourceId },
        "classes/c1/students/stu_miss": { cards: [], rewardsHistory: [] },
      });
      const resNoCard = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_miss",
        codeString: code,
      });
      expect(resNoCard).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("stops redemption with zero writes when hasStudentRedeemedActivity fails to read Firestore (fail-closed)", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const code = makeCode("stu_err", "MATH", "FO1");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      const batches = createBatchRecorder();
      const readError = new Error("Transient read error");

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Fail-Closed Quiz",
          pointsAwarded: 10,
          rewardType: "points",
          isActive: true,
        },
        [`classes/c1/students/stu_err/achievements/${compId}`]: readError,
        "classes/c1/students/stu_err": {
          currentPoints: 10,
          cards: [],
          rewardsHistory: [],
        },
      });

      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_err",
        codeString: code,
      });

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "hasStudentRedeemedActivity error:",
        readError
      );
      expect(res).toEqual({
        success: false,
        message: "An error occurred while redeeming the code.",
        error: "Transient read error",
      });
      expect(batches).toHaveLength(0);
      expect(writeBatch).not.toHaveBeenCalled();
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(deleteDoc).not.toHaveBeenCalled();
      expect(getDoc).not.toHaveBeenCalledWith({ path: "classes/c1/students/stu_err" });
    });

    test("catches errors thrown during achievement recording and returns failure payload", async () => {
      const code = makeCode("stu_fail", "MATH", "ERR");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      createBatchRecorder({ failOnBatchIndex: 0, error: new Error("Write rejected") });

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Failing Quiz",
          pointsAwarded: 10,
          rewardType: "points",
          isActive: true,
        },
        "classes/c1/students/stu_fail": {
          currentPoints: 0,
          cards: [],
          rewardsHistory: [],
        },
      });

      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_fail",
        codeString: code,
      });

      expect(res).toEqual({
        success: false,
        message: "An error occurred while redeeming the code.",
        error: "Write rejected",
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith("redeemRewardCode error:", expect.any(Error));
    });
  });

  describe("R2a — point balance normalization and corruption prevention", () => {
    function expectNoWritesCommitted(batches) {
      for (const b of batches) {
        expect(b.committed).toBe(false);
        expect(b.sets).toHaveLength(0);
        expect(b.updates).toHaveLength(0);
        expect(b.deletes).toHaveLength(0);
      }
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(deleteDoc).not.toHaveBeenCalled();
    }

    function expectFinitePointFields(payload) {
      if (payload.achievement) {
        expect(Number.isFinite(payload.achievement.pointsAwarded)).toBe(true);
        expect(Number.isFinite(payload.achievement.effectivePointsAwarded)).toBe(true);
      }
      if (payload.studentUpdate) {
        expect(Number.isFinite(payload.studentUpdate.currentPoints)).toBe(true);
        for (const h of payload.studentUpdate.rewardsHistory || []) {
          if (Object.prototype.hasOwnProperty.call(h, "pointsAwarded")) {
            expect(Number.isFinite(h.pointsAwarded)).toBe(true);
          }
        }
        for (const c of payload.studentUpdate.cards || []) {
          if (Object.prototype.hasOwnProperty.call(c, "pointsGranted")) {
            expect(Number.isFinite(c.pointsGranted)).toBe(true);
          }
        }
      }
    }

    test.each([
      ["omitted key", "points", false, undefined],
      ["explicit undefined", "points", true, undefined],
      ["explicit null", "points", true, null],
      ["empty string", "points", true, ""],
      ["whitespace string", "points", true, "   "],
      ["combined omitted key", "both", false, undefined],
      ["combined explicit undefined", "both", true, undefined],
      ["combined explicit null", "both", true, null],
      ["combined blank string", "both", true, "  "],
      ["unspecified rewardType omitted key", undefined, false, undefined],
      ["unspecified rewardType null", undefined, true, null],
      ["unspecified rewardType blank", undefined, true, ""],
    ])(
      "rejects missing pointsAwarded (%s) via redeemRewardCode without consuming the code",
      async (_label, rewardType, includeKey, rawValue) => {
        const code = makeCode("stu_r2a", "MATH", "MIS1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        const activityDoc = {
          name: "Missing Points Quiz",
          isActive: true,
          ...(rewardType !== undefined ? { rewardType } : {}),
          ...(rewardType === "both" ? { cardId: "card_alpha" } : {}),
          ...(includeKey ? { pointsAwarded: rawValue } : {}),
        };

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: activityDoc,
          "classes/c1/students/stu_r2a": {
            currentPoints: 10,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
          "classes/c1/cards/card_alpha": {
            id: "card_alpha",
            title: "Alpha Fox",
          },
        });

        const failedRes = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_r2a",
          codeString: code,
          allCards: [{ id: "card_alpha", title: "Alpha Fox" }],
        });

        expect(failedRes.success).toBe(false);
        expect(failedRes.error).toBeTruthy();
        expectNoWritesCommitted(batches);

        // After fixing the catalogue configuration, the SAME code remains redeemable
        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            ...activityDoc,
            pointsAwarded: 12,
          },
          "classes/c1/students/stu_r2a": {
            currentPoints: 10,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
          "classes/c1/cards/card_alpha": {
            id: "card_alpha",
            title: "Alpha Fox",
          },
        });

        const retryRes = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_r2a",
          codeString: code,
          allCards: [{ id: "card_alpha", title: "Alpha Fox" }],
        });

        expect(retryRes.success).toBe(true);
        expect(batches).toHaveLength(1);
        expect(batches[0].committed).toBe(true);
        expect(batches[0].updates[0].data.currentPoints).toBe(22);
        expectFinitePointFields({
          achievement: retryRes.achievement,
          studentUpdate: batches[0].updates[0].data,
        });
      }
    );

    test.each([
      ["NaN", NaN],
      ["Infinity", Infinity],
      ["-Infinity", -Infinity],
      ["negative integer", -1],
      ["negative decimal", -0.01],
      ["negative numeric string", "-5"],
      ["negative decimal string", "-0.5"],
      ["alpha string", "abc"],
      ["string with unit", "10px"],
      ["NaN string", "NaN"],
      ["Infinity string", "Infinity"],
      ["hex string", "0x10"],
      ["comma decimal string", "10,5"],
      ["leading plus string", "+5"],
      ["scientific notation string", "1e2"],
      ["boolean true", true],
      ["boolean false", false],
      ["empty array", []],
      ["single-item array", [10]],
      ["plain object", {}],
      ["object with valueOf", { valueOf: () => 10 }],
      ["overflow numeric string", "9".repeat(400)],
    ])(
      "rejects invalid pointsAwarded (%s) via redeemRewardCode with zero writes",
      async (_label, badPoints) => {
        const code = makeCode("stu_bad", "MATH", "INV1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "Invalid Points Quiz",
            rewardType: "points",
            pointsAwarded: badPoints,
            isActive: true,
          },
          "classes/c1/students/stu_bad": {
            currentPoints: 10,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_bad",
          codeString: code,
        });

        expect(res.success).toBe(false);
        expect(res.error).toBeTruthy();
        expectNoWritesCommitted(batches);
      }
    );

    test.each([
      ["explicit zero", 0, 1, 0, 10],
      ["positive integer", 10, 1, 10, 20],
      ["positive decimal with multiplier", 7, 1.35, 9.45, 19.45],
      ["zero numeric string", "0", 1.35, 0, 10],
      ["integer numeric string", "15", 1, 15, 25],
      ["decimal numeric string", "7.25", 1.2, 8.7, 18.7],
      ["padded decimal string", " 10.5 ", 1.1, 11.55, 21.55],
      ["leading-dot decimal string", ".5", 1.5, 0.75, 10.75],
    ])(
      "accepts valid pointsAwarded (%s) preserving multiplier, rounding and exact payloads",
      async (_label, rawPoints, multiplier, expectedEffective, expectedNextBalance) => {
        jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
        const code = makeCode("stu_ok", "MATH", "VAL1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "Valid Points Quiz",
            rewardType: "points",
            pointsAwarded: rawPoints,
            isActive: true,
          },
          "classes/c1/students/stu_ok": {
            currentPoints: 10,
            multiplier,
            cards: [],
            rewardsHistory: [],
          },
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_ok",
          codeString: code,
        });

        expect(res.success).toBe(true);
        expect(res.message).toBe("Achievement successfully redeemed!");
        expect(batches).toHaveLength(1);
        expect(batches[0].committed).toBe(true);

        const achWrite = batches[0].sets.find(
          (s) => s.path === `classes/c1/students/stu_ok/achievements/${compId}`
        );
        expect(achWrite.data.pointsAwarded).toBe(Number(String(rawPoints).trim()));
        expect(achWrite.data.effectivePointsAwarded).toBe(expectedEffective);
        expect(batches[0].updates[0].data.currentPoints).toBe(expectedNextBalance);
        expect(batches[0].updates[0].data.rewardsHistory[0].pointsAwarded).toBe(expectedEffective);

        expectFinitePointFields({
          achievement: res.achievement,
          studentUpdate: batches[0].updates[0].data,
        });
      }
    );

    test.each([
      ["omitted key", false, undefined],
      ["explicit undefined", true, undefined],
      ["explicit null", true, null],
      ["empty string", true, ""],
      ["whitespace string", true, "   "],
      ["explicit zero", true, 0],
    ])(
      "card-only activity with valid cardId treats %s pointsAwarded as 0, preserves balance and grants combos",
      async (_label, includeKey, rawPoints) => {
        jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
        const { baseCard, allCards } = makeComboCardFixtures();
        const code = makeCode("stu_co", "GEO", "CRD1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "Card Only Reward",
            rewardType: "card",
            cardId: "card_alpha",
            isActive: true,
            ...(includeKey ? { pointsAwarded: rawPoints } : {}),
          },
          "classes/c1/students/stu_co": {
            currentPoints: 10,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
          "classes/c1/cards/card_alpha": baseCard,
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_co",
          codeString: code,
          allCards,
        });

        expect(res.success).toBe(true);
        expect(res.achievement.cardId).toBe("card_alpha");
        expect(res.achievement.pointsAwarded).toBe(0);
        expect(res.achievement.effectivePointsAwarded).toBe(0);
        expect(res.achievement.comboCards).toHaveLength(1);
        expect(res.achievement.unlockedComboRewards).toHaveLength(1);
        expect(batches).toHaveLength(1);
        expect(batches[0].committed).toBe(true);

        const achWrite = batches[0].sets.find(
          (s) => s.path === `classes/c1/students/stu_co/achievements/${compId}`
        );
        expect(achWrite.data.pointsAwarded).toBe(0);
        expect(achWrite.data.effectivePointsAwarded).toBe(0);

        const studentUpdate = batches[0].updates[0].data;
        expect(studentUpdate.currentPoints).toBe(30); // 10 preserved + 0 base + 20 combo
        expect(studentUpdate.cards.find((c) => c.cardId === "card_alpha").pointsGranted).toBe(0);
        expect(studentUpdate.rewardsHistory[0].type).toBe("card");
        expect(studentUpdate.rewardsHistory[0].pointsAwarded).toBe(0);
        expect(studentUpdate.comboClaims.combo_pts.everClaimed).toBe(true);
        expectFinitePointFields({ achievement: res.achievement, studentUpdate });
      }
    );

    test("card-only activity with missing pointsAwarded and no valid card reference rejects safely", async () => {
      const code = makeCode("stu_nc", "GEO", "NCD1");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      const batches = createBatchRecorder();

      routeDocs({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Broken Card Only",
          rewardType: "card",
          isActive: true,
        },
        "classes/c1/students/stu_nc": {
          currentPoints: 10,
          cards: [],
          rewardsHistory: [],
        },
      });

      const res = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_nc",
        codeString: code,
      });

      expect(res.success).toBe(false);
      expectNoWritesCommitted(batches);
    });

    test("combined reward with explicit zero points succeeds while missing rewardType with valid points succeeds", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard } = makeComboCardFixtures();
      const batches = createBatchRecorder();

      const bothCode = makeCode("stu_b0", "STAT", "BZ0");
      const bothDecoded = decodeRewardCode(bothCode);
      routeDocs({
        [`classes/c1/activityCatalogue/${bothDecoded.sourceId}_${bothDecoded.activityId}`]: {
          name: "Zero Combined",
          rewardType: "both",
          cardId: "card_alpha",
          pointsAwarded: 0,
          isActive: true,
        },
        "classes/c1/students/stu_b0": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
        "classes/c1/cards/card_alpha": baseCard,
      });
      const bothRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_b0",
        codeString: bothCode,
        allCards: [baseCard],
      });
      expect(bothRes.success).toBe(true);
      expect(batches[0].updates[0].data.currentPoints).toBe(10);
      expect(batches[0].updates[0].data.rewardsHistory[0].type).toBe("achievement_card");
      expectFinitePointFields({ achievement: bothRes.achievement, studentUpdate: batches[0].updates[0].data });

      const noTypeCode = makeCode("stu_nt", "MATH", "NT1");
      const noTypeDecoded = decodeRewardCode(noTypeCode);
      routeDocs({
        [`classes/c1/activityCatalogue/${noTypeDecoded.sourceId}_${noTypeDecoded.activityId}`]: {
          name: "Unspecified Type Valid Points",
          pointsAwarded: 15,
          isActive: true,
        },
        "classes/c1/students/stu_nt": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
      });
      const noTypeRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_nt",
        codeString: noTypeCode,
      });
      expect(noTypeRes.success).toBe(true);
      expect(batches[1].updates[0].data.currentPoints).toBe(25);
      expectFinitePointFields({ achievement: noTypeRes.achievement, studentUpdate: batches[1].updates[0].data });
    });

    test.each([
      ["multiplication overflow", Number.MAX_VALUE, 2, 10],
      ["addition overflow", Number.MAX_VALUE, 1, Number.MAX_VALUE],
      ["round2 overflow", 1e307, 1, 10],
    ])(
      "rejects non-finite arithmetic (%s) before committing any batch write",
      async (_label, pointsAwarded, multiplier, currentPoints) => {
        const code = makeCode("stu_ovf", "MATH", "OVF1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "Overflow Quiz",
            rewardType: "points",
            pointsAwarded,
            isActive: true,
          },
          "classes/c1/students/stu_ovf": {
            currentPoints,
            multiplier,
            cards: [],
            rewardsHistory: [],
          },
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_ovf",
          codeString: code,
        });

        expect(res.success).toBe(false);
        expect(res.error).toBeTruthy();
        expectNoWritesCommitted(batches);
      }
    );

    test.each([
      ["NaN", NaN],
      ["Infinity", Infinity],
      ["-Infinity", -Infinity],
      ["string", "corrupted"],
      ["empty string", ""],
      ["boolean", true],
      ["object", {}],
      ["array", []],
    ])(
      "rejects malformed existing student balance (%s) without replacing it with zero",
      async (_label, badBalance) => {
        const code = makeCode("stu_bal", "MATH", "BAL1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "Valid Quiz",
            rewardType: "points",
            pointsAwarded: 10,
            isActive: true,
          },
          "classes/c1/students/stu_bal": {
            currentPoints: badBalance,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_bal",
          codeString: code,
        });

        expect(res.success).toBe(false);
        expect(res.error).toBeTruthy();
        expectNoWritesCommitted(batches);
      }
    );

    test.each([
      ["omitted currentPoints", false, undefined],
      ["undefined currentPoints", true, undefined],
      ["null currentPoints", true, null],
    ])(
      "preserves existing behavior for genuinely absent student balance (%s)",
      async (_label, includeKey, rawBalance) => {
        const code = makeCode("stu_abs", "MATH", "ABS1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "First Activity",
            rewardType: "points",
            pointsAwarded: 10,
            isActive: true,
          },
          "classes/c1/students/stu_abs": {
            ...(includeKey ? { currentPoints: rawBalance } : {}),
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_abs",
          codeString: code,
        });

        expect(res.success).toBe(true);
        expect(batches[0].committed).toBe(true);
        expect(batches[0].updates[0].data.currentPoints).toBe(10);
        expectFinitePointFields({ achievement: res.achievement, studentUpdate: batches[0].updates[0].data });
      }
    );
  });

  describe("R2b — fail-closed duplicate redemption verification", () => {
    function createStatefulFirestore(initialDocs = {}) {
      const store = new Map(
        Object.entries(initialDocs).map(([path, data]) => [path, deepClone(data)])
      );
      const failingReads = new Map();
      const batches = [];
      let directWrites = 0;

      const applySet = (path, data, options) => {
        if (options?.merge && store.has(path)) {
          store.set(path, { ...deepClone(store.get(path)), ...deepClone(data) });
        } else {
          store.set(path, deepClone(data));
        }
      };

      const applyUpdate = (path, data) => {
        if (!store.has(path)) {
          throw new Error(`Document not found for update: ${path}`);
        }
        store.set(path, { ...deepClone(store.get(path)), ...deepClone(data) });
      };

      getDoc.mockImplementation(async (ref) => {
        if (failingReads.has(ref.path)) {
          throw failingReads.get(ref.path);
        }
        if (!store.has(ref.path)) {
          return makeDocSnap(null, ref.path.split("/").pop());
        }
        return makeDocSnap(store.get(ref.path), ref.path.split("/").pop());
      });

      getDocs.mockImplementation(async (ref) => {
        const prefix = `${ref.path}/`;
        const docs = [];
        for (const [path, data] of store.entries()) {
          if (path.startsWith(prefix) && !path.slice(prefix.length).includes("/")) {
            docs.push({ id: path.slice(prefix.length), ...deepClone(data) });
          }
        }
        return makeSnapshot(docs);
      });

      setDoc.mockImplementation(async (ref, data, options) => {
        directWrites += 1;
        applySet(ref.path, data, options);
      });
      updateDoc.mockImplementation(async (ref, data) => {
        directWrites += 1;
        applyUpdate(ref.path, data);
      });
      deleteDoc.mockImplementation(async (ref) => {
        directWrites += 1;
        store.delete(ref.path);
      });

      writeBatch.mockImplementation(() => {
        const record = { sets: [], updates: [], deletes: [], committed: false };
        batches.push(record);
        return {
          set: jest.fn((ref, data, options) => {
            record.sets.push({
              path: ref.path,
              data: deepClone(data),
              options: options ? deepClone(options) : undefined,
            });
          }),
          update: jest.fn((ref, data) => {
            record.updates.push({ path: ref.path, data: deepClone(data) });
          }),
          delete: jest.fn((ref) => {
            record.deletes.push({ path: ref.path });
          }),
          commit: jest.fn(async () => {
            for (const op of record.sets) applySet(op.path, op.data, op.options);
            for (const op of record.updates) applyUpdate(op.path, op.data);
            for (const op of record.deletes) store.delete(op.path);
            record.committed = true;
          }),
        };
      });

      return {
        store,
        batches,
        getDirectWrites: () => directWrites,
        failRead: (path, err) => failingReads.set(path, err),
        clearReadFailure: (path) => failingReads.delete(path),
        countPrefix: (prefix) =>
          Array.from(store.keys()).filter((k) => k.startsWith(prefix)).length,
        getDocData: (path) => (store.has(path) ? deepClone(store.get(path)) : null),
      };
    }

    const failureCases = [
      ["transient network failure", "Network request timed out"],
      ["permission denied", "Missing or insufficient permissions."],
      ["service unavailable", "The service is currently unavailable."],
    ];
    const rewardTypes = ["points", "card", "both"];
    const matrix = failureCases.flatMap(([errLabel, errMsg]) =>
      rewardTypes.map((rewardType) => [errLabel, errMsg, rewardType])
    );

    test.each(matrix)(
      "stops redemption immediately on %s for rewardType=%s without writes or card recovery",
      async (_errLabel, errMsg, rewardType) => {
        const code = makeCode("stu_r2b", "MATH", "VER1");
        const decoded = decodeRewardCode(code);
        const compId = `${decoded.sourceId}_${decoded.activityId}`;
        const achPath = `classes/c1/students/stu_r2b/achievements/${compId}`;
        const stuPath = "classes/c1/students/stu_r2b";
        const cardPath = "classes/c1/cards/card_alpha";
        const readErr = new Error(errMsg);
        const batches = createBatchRecorder();

        routeDocs({
          [`classes/c1/activityCatalogue/${compId}`]: {
            name: "Verify Guard Quiz",
            rewardType,
            pointsAwarded: rewardType === "card" ? 0 : 10,
            ...(rewardType !== "points" ? { cardId: "card_alpha" } : {}),
            isActive: true,
          },
          [achPath]: readErr,
          [stuPath]: {
            currentPoints: 10,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
          [cardPath]: { id: "card_alpha", title: "Alpha Fox" },
        });

        const res = await redeemRewardCode({
          db: {},
          classId: "c1",
          studentId: "stu_r2b",
          codeString: code,
          allCards: [{ id: "card_alpha", title: "Alpha Fox" }],
        });

        expect(res).toEqual({
          success: false,
          message: "An error occurred while redeeming the code.",
          error: errMsg,
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          "hasStudentRedeemedActivity error:",
          readErr
        );
        expect(batches).toHaveLength(0);
        expect(writeBatch).not.toHaveBeenCalled();
        expect(setDoc).not.toHaveBeenCalled();
        expect(updateDoc).not.toHaveBeenCalled();
        expect(deleteDoc).not.toHaveBeenCalled();
        expect(getDoc).not.toHaveBeenCalledWith({ path: stuPath });
        expect(getDoc).not.toHaveBeenCalledWith({ path: cardPath });
      }
    );

    test("stateful scenario 1: previously redeemed activity never double-awards on verification failure", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const code = makeCode("stu_s1", "MATH", "SC1");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      const stuPath = "classes/c1/students/stu_s1";
      const achPath = `${stuPath}/achievements/${compId}`;
      const fs = createStatefulFirestore({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Scenario 1 Quiz",
          rewardType: "points",
          pointsAwarded: 10,
          isActive: true,
        },
        [stuPath]: {
          currentPoints: 10,
          multiplier: 1,
          cards: [],
          rewardsHistory: [],
        },
      });

      // Step 1: first valid redemption (10 -> 20)
      const first = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s1", codeString: code });
      expect(first.success).toBe(true);
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);
      expect(fs.countPrefix(`${stuPath}/achievements/`)).toBe(1);
      expect(fs.getDocData(stuPath).rewardsHistory).toHaveLength(1);

      // Step 2: normal duplicate attempt (rejected, balance 20)
      const dup = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s1", codeString: code });
      expect(dup).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);

      // Step 3: achievement read failure (rejected as error, zero writes, balance 20)
      const batchesBefore = fs.batches.length;
      const writesBefore = fs.getDirectWrites();
      fs.failRead(achPath, new Error("Service unavailable"));
      const failedVerify = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s1", codeString: code });
      expect(failedVerify).toEqual({
        success: false,
        message: "An error occurred while redeeming the code.",
        error: "Service unavailable",
      });
      expect(fs.batches).toHaveLength(batchesBefore);
      expect(fs.getDirectWrites()).toBe(writesBefore);
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);

      // Step 4: restore reads and retry (rejected as duplicate, balance still 20)
      fs.clearReadFailure(achPath);
      const retryAfterRestore = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s1", codeString: code });
      expect(retryAfterRestore).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);
      expect(fs.countPrefix(`${stuPath}/achievements/`)).toBe(1);
      expect(fs.getDocData(stuPath).rewardsHistory).toHaveLength(1);
    });

    test("stateful scenario 2: first redemption interrupted by verification failure succeeds once on retry", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const code = makeCode("stu_s2", "MATH", "SC2");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      const stuPath = "classes/c1/students/stu_s2";
      const achPath = `${stuPath}/achievements/${compId}`;
      const fs = createStatefulFirestore({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Scenario 2 Quiz",
          rewardType: "points",
          pointsAwarded: 10,
          isActive: true,
        },
        [stuPath]: {
          currentPoints: 10,
          multiplier: 1,
          cards: [],
          rewardsHistory: [],
        },
      });

      // Interrupted first attempt
      fs.failRead(achPath, new Error("Transient network failure"));
      const interrupted = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s2", codeString: code });
      expect(interrupted).toEqual({
        success: false,
        message: "An error occurred while redeeming the code.",
        error: "Transient network failure",
      });
      expect(fs.batches).toHaveLength(0);
      expect(fs.getDirectWrites()).toBe(0);
      expect(fs.getDocData(stuPath).currentPoints).toBe(10);
      expect(fs.countPrefix(`${stuPath}/achievements/`)).toBe(0);
      expect(fs.getDocData(stuPath).rewardsHistory).toHaveLength(0);

      // Restore reads and retry same code -> succeeds exactly once
      fs.clearReadFailure(achPath);
      const redeemed = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s2", codeString: code });
      expect(redeemed.success).toBe(true);
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);
      expect(fs.countPrefix(`${stuPath}/achievements/`)).toBe(1);
      expect(fs.getDocData(stuPath).rewardsHistory).toHaveLength(1);

      // Subsequent retry -> rejected as duplicate
      const secondRetry = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_s2", codeString: code });
      expect(secondRetry).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);
      expect(fs.countPrefix(`${stuPath}/achievements/`)).toBe(1);
      expect(fs.getDocData(stuPath).rewardsHistory).toHaveLength(1);
    });

    test("stateful scenario 3: read failure blocks card recovery, then restored read recovers card with 0 base points", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard } = makeComboCardFixtures();
      const code = makeCode("stu_s3", "GEO", "SC3");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      const stuPath = "classes/c1/students/stu_s3";
      const achPath = `${stuPath}/achievements/${compId}`;
      const fs = createStatefulFirestore({
        [`classes/c1/activityCatalogue/${compId}`]: {
          name: "Scenario 3 Card Quiz",
          rewardType: "both",
          pointsAwarded: 10,
          cardId: "card_alpha",
          isActive: true,
        },
        [achPath]: {
          sourceId: decoded.sourceId,
          activityId: decoded.activityId,
          pointsAwarded: 10,
          effectivePointsAwarded: 10,
        },
        [stuPath]: {
          currentPoints: 20,
          multiplier: 1,
          cards: [],
          rewardsHistory: [
            {
              id: "h_prev",
              sourceId: decoded.sourceId,
              activityId: decoded.activityId,
              activityName: "Scenario 3 Card Quiz",
              pointsAwarded: 10,
              isCodeRedemption: true,
            },
          ],
        },
        "classes/c1/cards/card_alpha": baseCard,
      });

      // Read failure blocks recovery completely
      fs.failRead(achPath, new Error("Permission denied"));
      const blocked = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_s3",
        codeString: code,
        allCards: [baseCard],
      });
      expect(blocked).toEqual({
        success: false,
        message: "An error occurred while redeeming the code.",
        error: "Permission denied",
      });
      expect(fs.batches).toHaveLength(0);
      expect(fs.getDirectWrites()).toBe(0);
      expect(fs.getDocData(stuPath).cards).toHaveLength(0);
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);

      // Restore reads -> legitimate recovery delivers card with 0 base points
      fs.clearReadFailure(achPath);
      const recovered = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_s3",
        codeString: code,
        allCards: [baseCard],
      });
      expect(recovered.success).toBe(true);
      expect(recovered.achievement.cardId).toBe("card_alpha");
      expect(recovered.achievement.effectivePointsAwarded).toBe(0);
      expect(fs.getDocData(stuPath).currentPoints).toBe(20);
      expect(fs.getDocData(stuPath).cards).toHaveLength(1);
      expect(fs.getDocData(stuPath).cards[0].pointsGranted).toBe(0);
      expect(fs.getDocData(stuPath).rewardsHistory[0].cardId).toBe("card_alpha");
    });

    test("R2a compatibility: negative existing balance, multiplier rounding, zero-point, card-only missing points, and invalid points remain accurate", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard } = makeComboCardFixtures();
      const batches = createBatchRecorder();

      // Negative existing balance + multiplier rounding (-5 + 7 * 1.35 = 4.45)
      const negCode = makeCode("stu_neg", "MATH", "NEG1");
      const negDecoded = decodeRewardCode(negCode);
      routeDocs({
        [`classes/c1/activityCatalogue/${negDecoded.sourceId}_${negDecoded.activityId}`]: {
          name: "Recovery From Negative",
          rewardType: "points",
          pointsAwarded: 7,
          isActive: true,
        },
        "classes/c1/students/stu_neg": {
          currentPoints: -5,
          multiplier: 1.35,
          cards: [],
          rewardsHistory: [],
        },
      });
      const negRes = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_neg", codeString: negCode });
      expect(negRes.success).toBe(true);
      expect(negRes.achievement.effectivePointsAwarded).toBe(9.45);
      expect(batches[0].updates[0].data.currentPoints).toBe(4.45);

      // Explicit zero-point reward
      const zeroCode = makeCode("stu_z", "MATH", "ZER1");
      const zeroDecoded = decodeRewardCode(zeroCode);
      routeDocs({
        [`classes/c1/activityCatalogue/${zeroDecoded.sourceId}_${zeroDecoded.activityId}`]: {
          name: "Zero Point",
          rewardType: "points",
          pointsAwarded: 0,
          isActive: true,
        },
        "classes/c1/students/stu_z": { currentPoints: 10, multiplier: 1.5, cards: [], rewardsHistory: [] },
      });
      const zeroRes = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_z", codeString: zeroCode });
      expect(zeroRes.success).toBe(true);
      expect(batches[1].updates[0].data.currentPoints).toBe(10);

      // Card-only without pointsAwarded
      const cardCode = makeCode("stu_cf", "GEO", "CF1");
      const cardDecoded = decodeRewardCode(cardCode);
      routeDocs({
        [`classes/c1/activityCatalogue/${cardDecoded.sourceId}_${cardDecoded.activityId}`]: {
          name: "Card Only No Points",
          rewardType: "card",
          cardId: "card_alpha",
          isActive: true,
        },
        "classes/c1/students/stu_cf": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
        "classes/c1/cards/card_alpha": baseCard,
      });
      const cardRes = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_cf",
        codeString: cardCode,
        allCards: [baseCard],
      });
      expect(cardRes.success).toBe(true);
      expect(batches[2].updates[0].data.currentPoints).toBe(10);
      expect(batches[2].updates[0].data.cards[0].cardId).toBe("card_alpha");

      // Invalid points still rejected without creating a batch
      const badCode = makeCode("stu_bp", "MATH", "BP1");
      const badDecoded = decodeRewardCode(badCode);
      routeDocs({
        [`classes/c1/activityCatalogue/${badDecoded.sourceId}_${badDecoded.activityId}`]: {
          name: "Bad Points",
          rewardType: "points",
          pointsAwarded: "not-a-number",
          isActive: true,
        },
        "classes/c1/students/stu_bp": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
      });
      const badRes = await redeemRewardCode({ db: {}, classId: "c1", studentId: "stu_bp", codeString: badCode });
      expect(badRes.success).toBe(false);
      expect(batches).toHaveLength(3);
    });
  });

  describe("R2c — complete achievement metadata persistence", () => {
    function assertFirestoreSerializable(value, path = "root") {
      if (value === undefined) {
        throw new Error(`Found undefined at ${path}`);
      }
      if (value === null || typeof value === "string" || typeof value === "boolean") {
        return;
      }
      if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          throw new Error(`Found non-finite number (${value}) at ${path}`);
        }
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, idx) => assertFirestoreSerializable(item, `${path}[${idx}]`));
        return;
      }
      if (typeof value === "object") {
        for (const [k, v] of Object.entries(value)) {
          assertFirestoreSerializable(v, `${path}.${k}`);
        }
        return;
      }
      throw new Error(`Unsupported Firestore value type (${typeof value}) at ${path}`);
    }

    test("points-only achievement preserves exact payload without card or combo metadata", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const batches = createBatchRecorder();
      routeDocs({
        "classes/c1/students/stu_p": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
      });

      const returned = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_p",
        sourceId: "MATH",
        activityId: "P1",
        activity: { name: "Points Only", description: "Practice", pointsAwarded: 10, rewardType: "points" },
        allCards: [],
      });

      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(true);
      expect(batches[0].sets).toHaveLength(1);
      expect(batches[0].updates).toHaveLength(1);
      const achWrite = batches[0].sets[0];
      expect(achWrite.path).toBe("classes/c1/students/stu_p/achievements/MATH_P1");
      expect(achWrite.options).toBeUndefined();
      expect(achWrite.data).toEqual(returned);
      expect(Object.keys(achWrite.data).sort()).toEqual([
        "activityDescription",
        "activityId",
        "activityName",
        "effectivePointsAwarded",
        "pointsAwarded",
        "redeemedAt",
        "rewardType",
        "sourceId",
      ]);
      assertFirestoreSerializable(achWrite.data);
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test.each([
      ["card-only explicit zero points", "card", "cardId", 0, true, 10, 10],
      ["card-only missing pointsAwarded", "card", "cardId", undefined, false, 10, 10],
      ["combined explicit zero points", "both", "linkedCardId", 0, true, 10, 10],
      ["combined positive points with negative balance", "both", "rewardCardId", 10, true, -5, 5],
    ])(
      "persists cardId and cardName without empty combo arrays for %s",
      async (_label, rewardType, cardKey, rawPoints, includePoints, startBalance, expectedBalance) => {
        jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
        const { baseCard } = makeComboCardFixtures();
        const batches = createBatchRecorder();
        routeDocs({
          "classes/c1/students/stu_nc": {
            currentPoints: startBalance,
            multiplier: 1,
            cards: [],
            rewardsHistory: [],
          },
          "classes/c1/cards/card_alpha": baseCard,
        });

        const returned = await recordAndAwardAchievement({
          db: {},
          classId: "c1",
          studentId: "stu_nc",
          sourceId: "GEO",
          activityId: "NC1",
          activity: {
            name: "No Combo Card",
            rewardType,
            [cardKey]: "card_alpha",
            ...(includePoints ? { pointsAwarded: rawPoints } : {}),
          },
          allCards: [baseCard],
        });

        expect(batches).toHaveLength(1);
        expect(batches[0].committed).toBe(true);
        const achWrites = batches[0].sets.filter(
          (s) => s.path === "classes/c1/students/stu_nc/achievements/GEO_NC1"
        );
        expect(achWrites).toHaveLength(1);
        expect(achWrites[0].options).toBeUndefined();
        expect(achWrites[0].data).toEqual(returned);
        expect(achWrites[0].data.cardId).toBe("card_alpha");
        expect(achWrites[0].data.cardName).toBe("Alpha Fox");
        expect(achWrites[0].data).not.toHaveProperty("comboCards");
        expect(achWrites[0].data).not.toHaveProperty("unlockedComboRewards");
        assertFirestoreSerializable(achWrites[0].data);

        const subCardWrite = batches[0].sets.find(
          (s) => s.path === "classes/c1/students/stu_nc/cards/card_alpha"
        );
        expect(subCardWrite.options).toEqual({ merge: true });
        expect(batches[0].updates[0].data.currentPoints).toBe(expectedBalance);
      }
    );

    test("persists points combo only (without unlockedComboRewards) and reward combo only (without comboCards)", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard, comboPointsCard, comboRewardCard } = makeComboCardFixtures();
      const batches = createBatchRecorder();

      // Points combo only
      routeDocs({
        "classes/c1/students/stu_pc": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
        "classes/c1/cards/card_alpha": baseCard,
      });
      const pcReturned = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_pc",
        sourceId: "MATH",
        activityId: "PC1",
        activity: { name: "Points Combo", rewardType: "both", pointsAwarded: 5, cardId: "card_alpha" },
        allCards: [baseCard, comboPointsCard],
      });
      const pcAch = batches[0].sets.find((s) => s.path.endsWith("/achievements/MATH_PC1"));
      expect(pcAch.data).toEqual(pcReturned);
      expect(pcAch.data.effectivePointsAwarded).toBe(5); // Combo points kept separate
      expect(pcAch.data.comboCards).toHaveLength(1);
      expect(Object.keys(pcAch.data.comboCards[0]).sort()).toEqual([
        "cardId",
        "category",
        "period",
        "periodKey",
        "pointsGranted",
        "title",
      ]);
      expect(pcAch.data).not.toHaveProperty("unlockedComboRewards");
      expect(batches[0].updates[0].data.currentPoints).toBe(35); // 10 + 5 + 20
      assertFirestoreSerializable(pcAch.data);

      // Reward combo only
      routeDocs({
        "classes/c1/students/stu_rc": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
        "classes/c1/cards/card_alpha": baseCard,
      });
      const rcReturned = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_rc",
        sourceId: "MATH",
        activityId: "RC1",
        activity: { name: "Reward Combo", rewardType: "card", cardId: "card_alpha" },
        allCards: [baseCard, comboRewardCard],
      });
      const rcAch = batches[1].sets.find((s) => s.path.endsWith("/achievements/MATH_RC1"));
      expect(rcAch.data).toEqual(rcReturned);
      expect(rcAch.data.pointsAwarded).toBe(0);
      expect(rcAch.data.effectivePointsAwarded).toBe(0);
      expect(rcAch.data.unlockedComboRewards).toHaveLength(1);
      expect(Object.keys(rcAch.data.unlockedComboRewards[0]).sort()).toEqual([
        "cardId",
        "cost",
        "period",
        "periodKey",
        "repeatMode",
        "title",
      ]);
      expect(rcAch.data).not.toHaveProperty("comboCards");
      expect(batches[1].updates[0].data.currentPoints).toBe(10);
      assertFirestoreSerializable(rcAch.data);
    });

    test("persists chained combo card grants and unlocked reward combos at invocation time", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const baseCard = { id: "c_base", title: "Base Card", category: "points" };
      const comboA = {
        id: "c_combo_a",
        title: "Chain A",
        category: "points",
        points: 10,
        combo: {
          isCombo: true,
          period: "week",
          repeatMode: "per_period",
          requirements: [{ cardId: "c_base", count: 1 }],
        },
      };
      const comboB = {
        id: "c_combo_b",
        title: "Chain B",
        category: "points",
        points: 15,
        combo: {
          isCombo: true,
          period: "week",
          repeatMode: "once",
          requirements: [{ cardId: "c_combo_a", count: 1 }],
        },
      };
      const comboRewardC = {
        id: "c_rew_c",
        title: "Chain Trophy",
        category: "rewards",
        points: 40,
        combo: {
          isCombo: true,
          period: "month",
          repeatMode: "once",
          requirements: [{ cardId: "c_combo_b", count: 1 }],
        },
      };

      const batches = createBatchRecorder();
      routeDocs({
        "classes/c1/students/stu_chain": { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] },
        "classes/c1/cards/c_base": baseCard,
      });

      const returned = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_chain",
        sourceId: "STAT",
        activityId: "CH1",
        activity: { name: "Chain Quest", rewardType: "both", pointsAwarded: 5, cardId: "c_base" },
        allCards: [baseCard, comboA, comboB, comboRewardC],
      });

      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(true);
      const achWrite = batches[0].sets.find(
        (s) => s.path === "classes/c1/students/stu_chain/achievements/STAT_CH1"
      );
      expect(achWrite.data).toEqual(returned);
      expect(achWrite.data.comboCards.map((c) => c.cardId)).toEqual(["c_combo_a", "c_combo_b"]);
      expect(achWrite.data.unlockedComboRewards.map((r) => r.cardId)).toEqual(["c_rew_c"]);
      expect(batches[0].updates[0].data.currentPoints).toBe(40); // 10 + 5 + 10 + 15
      assertFirestoreSerializable(achWrite.data);
    });

    test("does not queue achievement write when final point balance overflows after combo evaluation", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard, comboPointsCard } = makeComboCardFixtures();
      const hugeCombo = { ...comboPointsCard, points: Number.MAX_VALUE };
      const batches = createBatchRecorder();

      routeDocs({
        "classes/c1/students/stu_ovf_c": {
          currentPoints: 10,
          multiplier: 2,
          cards: [],
          rewardsHistory: [],
        },
        "classes/c1/cards/card_alpha": baseCard,
      });

      await expect(
        recordAndAwardAchievement({
          db: {},
          classId: "c1",
          studentId: "stu_ovf_c",
          sourceId: "STAT",
          activityId: "OF1",
          activity: { name: "Combo Overflow", rewardType: "both", pointsAwarded: 5, cardId: "card_alpha" },
          allCards: [baseCard, hugeCombo],
        })
      ).rejects.toThrow(/balance|point/i);

      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(false);
      expect(batches[0].sets.some((s) => s.path.includes("/achievements/"))).toBe(false);
      expect(batches[0].updates).toHaveLength(0);
    });

    test("stateful E2E: redeemRewardCode persists complete card and combo metadata in Firestore store and blocks duplicates", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard, allCards } = makeComboCardFixtures();
      const code = makeCode("stu_e2e", "STAT", "R2C1");
      const decoded = decodeRewardCode(code);
      const compId = `${decoded.sourceId}_${decoded.activityId}`;
      const stuPath = "classes/c1/students/stu_e2e";
      const achPath = `${stuPath}/achievements/${compId}`;
      const catPath = `classes/c1/activityCatalogue/${compId}`;
      const store = new Map([
        [catPath, { name: "R2c Full Flow", rewardType: "both", pointsAwarded: 10, cardId: "card_alpha", isActive: true }],
        [stuPath, { currentPoints: 10, multiplier: 1, cards: [], rewardsHistory: [] }],
        ["classes/c1/cards/card_alpha", deepClone(baseCard)],
      ]);
      const batches = [];

      const applySet = (path, data, options) => {
        if (options?.merge && store.has(path)) {
          store.set(path, { ...deepClone(store.get(path)), ...deepClone(data) });
        } else {
          store.set(path, deepClone(data));
        }
      };
      getDoc.mockImplementation(async (ref) =>
        store.has(ref.path)
          ? makeDocSnap(store.get(ref.path), ref.path.split("/").pop())
          : makeDocSnap(null, ref.path.split("/").pop())
      );
      writeBatch.mockImplementation(() => {
        const rec = { sets: [], updates: [], committed: false };
        batches.push(rec);
        return {
          set: jest.fn((ref, data, options) =>
            rec.sets.push({ path: ref.path, data: deepClone(data), options: options ? deepClone(options) : undefined })
          ),
          update: jest.fn((ref, data) => rec.updates.push({ path: ref.path, data: deepClone(data) })),
          commit: jest.fn(async () => {
            for (const op of rec.sets) applySet(op.path, op.data, op.options);
            for (const op of rec.updates) {
              store.set(op.path, { ...deepClone(store.get(op.path)), ...deepClone(op.data) });
            }
            rec.committed = true;
          }),
        };
      });

      const first = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_e2e",
        codeString: code,
        allCards,
      });

      expect(first.success).toBe(true);
      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(true);
      expect(store.get(achPath)).toEqual(first.achievement);
      expect(store.get(achPath)).toEqual(
        expect.objectContaining({
          cardId: "card_alpha",
          cardName: "Alpha Fox",
          comboCards: [expect.objectContaining({ cardId: "combo_pts", pointsGranted: 20 })],
          unlockedComboRewards: [expect.objectContaining({ cardId: "combo_rew", cost: 50 })],
        })
      );
      assertFirestoreSerializable(store.get(achPath));
      expect(store.get(stuPath).currentPoints).toBe(40); // 10 + 10 + 20
      expect(store.get(stuPath).rewardsHistory).toHaveLength(1);
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();

      // Subsequent attempt is blocked as duplicate without altering stored data
      const second = await redeemRewardCode({
        db: {},
        classId: "c1",
        studentId: "stu_e2e",
        codeString: code,
        allCards,
      });
      expect(second).toEqual({
        success: false,
        message: "You have already completed this activity and claimed its reward.",
      });
      expect(batches).toHaveLength(1);
      expect(store.get(stuPath).currentPoints).toBe(40);
      expect(store.get(stuPath).rewardsHistory).toHaveLength(1);
    });
  });

  describe("getActivityFromCatalogue", () => {
    test("returns null without querying when required parameters are missing", async () => {
      expect(await getActivityFromCatalogue({ db: null, classId: "c1", sourceId: "M", activityId: "A" })).toBeNull();
      expect(await getActivityFromCatalogue({ db: {}, classId: "", sourceId: "M", activityId: "A" })).toBeNull();
      expect(await getActivityFromCatalogue({ db: {}, classId: "c1", sourceId: "", activityId: "A" })).toBeNull();
      expect(await getActivityFromCatalogue({ db: {}, classId: "c1", sourceId: "M", activityId: "" })).toBeNull();
      expect(getDoc).not.toHaveBeenCalled();
    });

    test("returns snap.data() for existing composite document and null when missing", async () => {
      routeDocs({
        "classes/c1/activityCatalogue/MATH_Q1": { sourceId: "MATH", activityId: "Q1", name: "Quiz 1" },
      });

      const found = await getActivityFromCatalogue({
        db: {},
        classId: "c1",
        sourceId: "MATH",
        activityId: "Q1",
      });
      expect(found).toEqual({ sourceId: "MATH", activityId: "Q1", name: "Quiz 1" });
      expect(found).not.toHaveProperty("id");

      const missing = await getActivityFromCatalogue({
        db: {},
        classId: "c1",
        sourceId: "MATH",
        activityId: "MISSING",
      });
      expect(missing).toBeNull();
    });

    test("logs error and returns null when Firestore read fails", async () => {
      routeDocs({
        "classes/c1/activityCatalogue/MATH_ERR": new Error("Permission denied"),
      });

      const result = await getActivityFromCatalogue({
        db: {},
        classId: "c1",
        sourceId: "MATH",
        activityId: "ERR",
      });
      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "getActivityFromCatalogue error:",
        expect.any(Error)
      );
    });
  });

  describe("hasStudentRedeemedActivity", () => {
    test("returns false without querying when required parameters are missing", async () => {
      expect(
        await hasStudentRedeemedActivity({ db: null, classId: "c1", studentId: "s1", sourceId: "M", activityId: "A" })
      ).toBe(false);
      expect(
        await hasStudentRedeemedActivity({ db: {}, classId: "c1", studentId: "", sourceId: "M", activityId: "A" })
      ).toBe(false);
      expect(getDoc).not.toHaveBeenCalled();
    });

    test("returns true when achievement exists and false when missing", async () => {
      routeDocs({
        "classes/c1/students/s1/achievements/MATH_Q1": { sourceId: "MATH", activityId: "Q1" },
      });

      expect(
        await hasStudentRedeemedActivity({ db: {}, classId: "c1", studentId: "s1", sourceId: "MATH", activityId: "Q1" })
      ).toBe(true);
      expect(
        await hasStudentRedeemedActivity({ db: {}, classId: "c1", studentId: "s1", sourceId: "MATH", activityId: "Q2" })
      ).toBe(false);
    });

    test("logs error and propagates the original error when Firestore read fails", async () => {
      const originalError = new Error("Network down");
      routeDocs({
        "classes/c1/students/s1/achievements/MATH_ERR": originalError,
      });

      await expect(
        hasStudentRedeemedActivity({ db: {}, classId: "c1", studentId: "s1", sourceId: "MATH", activityId: "ERR" })
      ).rejects.toBe(originalError);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "hasStudentRedeemedActivity error:",
        originalError
      );
    });
  });

  describe("recordAndAwardAchievement", () => {
    test("throws Student not found before committing (and calls writeBatch upfront)", async () => {
      const batches = createBatchRecorder();
      routeDocs({});

      await expect(
        recordAndAwardAchievement({
          db: {},
          classId: "c1",
          studentId: "stu_missing",
          sourceId: "MATH",
          activityId: "Q1",
          activity: { name: "Quiz", pointsAwarded: 10, rewardType: "points" },
        })
      ).rejects.toThrow("Student not found");

      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(false);
      expect(batches[0].sets).toHaveLength(0);
      expect(batches[0].updates).toHaveLength(0);
    });

    test("throws Card not found before committing when reward card document is missing", async () => {
      const batches = createBatchRecorder();
      routeDocs({
        "classes/c1/students/stu_1": { currentPoints: 10, cards: [], rewardsHistory: [] },
      });

      await expect(
        recordAndAwardAchievement({
          db: {},
          classId: "c1",
          studentId: "stu_1",
          sourceId: "MATH",
          activityId: "Q1",
          activity: { name: "Card Quiz", pointsAwarded: 10, rewardType: "both", cardId: "ghost_card" },
          allCards: [],
        })
      ).rejects.toThrow("Card not found: ghost_card");

      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(false);
    });

    test("applies float window and XP card multipliers with rounding and preserves unrelated fields", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const batches = createBatchRecorder();
      const { xpCard } = makeComboCardFixtures();

      routeDocs({
        "classes/c1/students/stu_mult": {
          name: "Synthetic Student",
          currentPoints: 10.1,
          multiplier: 1.0,
          customFlag: "keep-me",
          streaks: {
            s1: {
              floatWindows: [{ start: FIXED_TODAY, end: FIXED_TODAY, multiplierBonus: 0.1 }],
            },
          },
          cards: [{ id: "own_xp", cardId: "card_xp", title: "XP Booster" }],
          rewardsHistory: [{ id: "prev", type: "reward", cost: 3, name: "Eraser" }],
        },
      });
      routeCollections({
        "classes/c1/cards": [xpCard],
      });

      // Base 1.0 + float 0.1 + XP 0.25 = 1.35 -> 7 * 1.35 = 9.45
      const result = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_mult",
        sourceId: "MATH",
        activityId: "M1",
        activity: { name: "Mult Quiz", description: "Desc", pointsAwarded: 7, rewardType: "points" },
        allCards: null,
      });

      expect(todayISODate()).toBe(FIXED_TODAY);
      expect(getDocs).toHaveBeenCalledTimes(1);
      expect(result.effectivePointsAwarded).toBe(9.45);
      expect(batches[0].committed).toBe(true);
      const studentUpdate = batches[0].updates[0];
      expect(studentUpdate.path).toBe("classes/c1/students/stu_mult");
      expect(Object.keys(studentUpdate.data).sort()).toEqual(["currentPoints", "rewardsHistory"]);
      expect(studentUpdate.data.currentPoints).toBe(19.55);
      expect(studentUpdate.data.rewardsHistory).toHaveLength(2);
      expect(studentUpdate.data.rewardsHistory[1]).toEqual(
        expect.objectContaining({
          type: "achievement",
          name: "Mult Quiz",
          title: "Mult Quiz",
          activityName: "Mult Quiz",
          activityDescription: "Desc",
          source: "MATH",
          sourceId: "MATH",
          activityId: "M1",
          pointsAwarded: 9.45,
          date: FIXED_NOW_ISO,
          isCodeRedemption: true,
        })
      );
    });

    test("captures invocation-time batch.set payload proving achievement doc persists complete card and combo metadata", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const { baseCard, allCards } = makeComboCardFixtures();
      const batches = createBatchRecorder();

      routeDocs({
        "classes/c1/students/stu_combo": {
          currentPoints: 5,
          multiplier: 1,
          cards: [],
          rewardsHistory: [],
        },
        "classes/c1/cards/card_alpha": baseCard,
      });

      const returned = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_combo",
        sourceId: "STAT",
        activityId: "C1",
        activity: {
          name: "Combo Trigger",
          pointsAwarded: 10,
          rewardType: "both",
          rewardCardId: "card_alpha",
        },
        allCards,
      });

      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(true);
      expect(getDocs).not.toHaveBeenCalled();

      // Returned object HAS card and combo metadata
      expect(returned.cardId).toBe("card_alpha");
      expect(returned.cardName).toBe("Alpha Fox");
      expect(returned.comboCards).toHaveLength(1);
      expect(returned.unlockedComboRewards).toHaveLength(1);

      // Deep-cloned snapshot queued in batch.set at invocation time MUST match returned object
      const achWrites = batches[0].sets.filter(
        (s) => s.path === "classes/c1/students/stu_combo/achievements/STAT_C1"
      );
      expect(achWrites).toHaveLength(1);
      const achWrite = achWrites[0];
      expect(achWrite.options).toBeUndefined();
      expect(achWrite.data).toEqual(returned);
      expect(achWrite.data).toEqual({
        sourceId: "STAT",
        activityId: "C1",
        redeemedAt: "SERVER_TS",
        pointsAwarded: 10,
        effectivePointsAwarded: 10,
        rewardType: "both",
        activityName: "Combo Trigger",
        activityDescription: "",
        cardId: "card_alpha",
        cardName: "Alpha Fox",
        comboCards: [
          expect.objectContaining({
            cardId: "combo_pts",
            title: "Alpha Duo",
            category: "points",
            pointsGranted: 20,
            period: "week",
            periodKey: expect.any(String),
          }),
        ],
        unlockedComboRewards: [
          expect.objectContaining({
            cardId: "combo_rew",
            title: "Golden Pass",
            cost: 50,
            period: "month",
            periodKey: expect.any(String),
            repeatMode: "once",
          }),
        ],
      });

      // Subcollection write merges card metadata
      const subCardWrite = batches[0].sets.find(
        (s) => s.path === "classes/c1/students/stu_combo/cards/card_alpha"
      );
      expect(subCardWrite.options).toEqual({ merge: true });
      expect(subCardWrite.data).toEqual(
        expect.objectContaining({
          cardId: "card_alpha",
          obtainedAt: "SERVER_TS",
          obtainedFrom: "activity_STAT_C1",
          title: "Alpha Fox",
        })
      );

      // Student update writes points (5 + 10 + 20 combo), cards, history, and comboClaims
      expect(batches[0].updates[0].data.currentPoints).toBe(35);
      expect(batches[0].updates[0].data.cards).toHaveLength(2);
      expect(batches[0].updates[0].data.comboClaims).toBeDefined();
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("awards card when rewardType is omitted with legacy cardId and handles zero-point activity", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      const batches = createBatchRecorder();

      routeDocs({
        "classes/c1/students/stu_leg": { currentPoints: 10, cards: [], rewardsHistory: [] },
        "classes/c1/cards/card_leg": { name: "Legacy Card" },
      });

      const returned = await recordAndAwardAchievement({
        db: {},
        classId: "c1",
        studentId: "stu_leg",
        sourceId: "LEG",
        activityId: "Z0",
        activity: { name: "Legacy Zero", pointsAwarded: 0, cardId: "card_leg" },
        allCards: [{ id: "card_leg", title: "Legacy Card" }],
      });

      expect(returned.rewardType).toBe("points");
      expect(returned.cardId).toBe("card_leg");
      expect(returned.cardName).toBe("Legacy Card");
      expect(returned.effectivePointsAwarded).toBe(0);
      expect(batches[0].updates[0].data.currentPoints).toBe(10);
      expect(batches[0].updates[0].data.rewardsHistory[0].type).toBe("achievement_card");
    });

    test("rejects safely without modifying student balance or queueing writes when activity.pointsAwarded is undefined", async () => {
      const batches = createBatchRecorder();
      routeDocs({
        "classes/c1/students/stu_nan": { currentPoints: 10, cards: [], rewardsHistory: [] },
      });

      await expect(
        recordAndAwardAchievement({
          db: {},
          classId: "c1",
          studentId: "stu_nan",
          sourceId: "NAN",
          activityId: "U1",
          activity: { name: "No Points Field", rewardType: "points" },
          allCards: [],
        })
      ).rejects.toThrow(/pointsAwarded/i);

      expect(batches).toHaveLength(0);
      expect(setDoc).not.toHaveBeenCalled();
      expect(updateDoc).not.toHaveBeenCalled();
      expect(deleteDoc).not.toHaveBeenCalled();
    });

    test("logs error and rethrows when batch.commit fails", async () => {
      const batches = createBatchRecorder({ failOnBatchIndex: 0, error: new Error("Commit boom") });
      routeDocs({
        "classes/c1/students/stu_boom": { currentPoints: 10, cards: [], rewardsHistory: [] },
      });

      await expect(
        recordAndAwardAchievement({
          db: {},
          classId: "c1",
          studentId: "stu_boom",
          sourceId: "MATH",
          activityId: "B1",
          activity: { name: "Boom Quiz", pointsAwarded: 5, rewardType: "points" },
          allCards: [],
        })
      ).rejects.toThrow("Commit boom");

      expect(batches[0].committed).toBe(false);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "recordAndAwardAchievement error:",
        expect.any(Error)
      );
    });
  });

  describe("addActivityToCatalogue", () => {
    test("validates required parameters, IDs, and card selection for card/both types", async () => {
      await expect(addActivityToCatalogue({ db: null, classId: "c1", activity: {} })).rejects.toThrow(
        "Missing required parameters"
      );
      await expect(addActivityToCatalogue({ db: {}, classId: "", activity: {} })).rejects.toThrow(
        "Missing required parameters"
      );
      await expect(
        addActivityToCatalogue({ db: {}, classId: "c1", activity: { sourceId: "M" } })
      ).rejects.toThrow("sourceId and activityId are required");
      await expect(
        addActivityToCatalogue({
          db: {},
          classId: "c1",
          activity: { sourceId: "M", activityId: "A1", rewardType: "card" },
        })
      ).rejects.toThrow("A card must be selected when reward type gives a card");
      await expect(
        addActivityToCatalogue({
          db: {},
          classId: "c1",
          activity: { sourceId: "M", activityId: "A1", rewardType: "both" },
        })
      ).rejects.toThrow("A card must be selected when reward type gives a card");
      expect(setDoc).not.toHaveBeenCalled();
    });

    test("writes defaults with merge: false and server timestamps", async () => {
      const captures = createWriteCaptures();

      await addActivityToCatalogue({
        db: {},
        classId: "c1",
        activity: { sourceId: "MATH", activityId: "D1" },
      });

      expect(captures.setCalls).toHaveLength(1);
      expect(captures.setCalls[0]).toEqual({
        path: "classes/c1/activityCatalogue/MATH_D1",
        data: {
          sourceId: "MATH",
          activityId: "D1",
          name: "MATH/D1",
          description: "",
          pointsAwarded: 0,
          rewardType: "points",
          isActive: true,
          createdAt: "SERVER_TS",
          updatedAt: "SERVER_TS",
        },
        options: { merge: false },
      });
    });

    test("handles explicit zero points, inactive flag, cardId inclusion/omission, and omitted rewardType quirk", async () => {
      const captures = createWriteCaptures();

      await addActivityToCatalogue({
        db: {},
        classId: "c1",
        activity: {
          sourceId: "M",
          activityId: "C1",
          name: "Card Reward",
          description: "Bonus",
          pointsAwarded: 0,
          rewardType: "card",
          cardId: "card_1",
          isActive: false,
        },
      });
      await addActivityToCatalogue({
        db: {},
        classId: "c1",
        activity: {
          sourceId: "M",
          activityId: "P1",
          rewardType: "points",
          cardId: "ignored_card",
        },
      });
      // Omitted rewardType defaults to "points" yet cardId !== "points" still writes cardId
      await addActivityToCatalogue({
        db: {},
        classId: "c1",
        activity: {
          sourceId: "M",
          activityId: "O1",
          cardId: "leaked_card",
        },
      });

      expect(captures.setCalls[0].data.cardId).toBe("card_1");
      expect(captures.setCalls[0].data.isActive).toBe(false);
      expect(captures.setCalls[1].data).not.toHaveProperty("cardId");
      expect(captures.setCalls[2].data.rewardType).toBe("points");
      expect(captures.setCalls[2].data.cardId).toBe("leaked_card");
    });

    test("logs error and rethrows when setDoc rejects", async () => {
      setDoc.mockRejectedValue(new Error("Quota exceeded"));
      await expect(
        addActivityToCatalogue({
          db: {},
          classId: "c1",
          activity: { sourceId: "M", activityId: "E1" },
        })
      ).rejects.toThrow("Quota exceeded");
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "addActivityToCatalogue error:",
        expect.any(Error)
      );
    });
  });

  describe("bulkAddActivitiesToCatalogue", () => {
    test("rejects missing, non-array, or empty activities input", async () => {
      await expect(
        bulkAddActivitiesToCatalogue({ db: null, classId: "c1", activities: [{}] })
      ).rejects.toThrow("Missing required parameters for bulk upload");
      await expect(
        bulkAddActivitiesToCatalogue({ db: {}, classId: "c1", activities: null })
      ).rejects.toThrow("Missing required parameters for bulk upload");
      await expect(
        bulkAddActivitiesToCatalogue({ db: {}, classId: "c1", activities: [] })
      ).rejects.toThrow("Missing required parameters for bulk upload");
    });

    test("validates all rows before creating any batch", async () => {
      const batches = createBatchRecorder();

      await expect(
        bulkAddActivitiesToCatalogue({
          db: {},
          classId: "c1",
          activities: [
            { sourceId: "OK", activityId: "1", pointsAwarded: 10 },
            { sourceId: "BAD", activityId: "" },
          ],
        })
      ).rejects.toThrow("Row 2: Source ID and Activity ID are required.");

      await expect(
        bulkAddActivitiesToCatalogue({
          db: {},
          classId: "c1",
          activities: [
            { sourceId: "OK", activityId: "1" },
            { sourceId: "CARD", activityId: "NOID", rewardType: "both" },
          ],
        })
      ).rejects.toThrow("Row 2 (CARD/NOID): Select a card for card rewards.");

      expect(batches).toHaveLength(0);
    });

    test("normalizes whitespace, 6-char IDs, negative points, unknown rewardType, defaults, and merge: true", async () => {
      const batches = createBatchRecorder();

      const res = await bulkAddActivitiesToCatalogue({
        db: {},
        classId: "c1",
        activities: [
          {
            sourceId: "  ABCDEFGH  ",
            activityId: "  12345678  ",
            name: "   ",
            description: "  Trimmed  ",
            pointsAwarded: -5,
            rewardType: "mystery",
            cardId: "should_be_dropped",
          },
          {
            sourceId: "GEO",
            activityId: "C2",
            name: "Geo Card",
            pointsAwarded: 0,
            rewardType: "both",
            cardId: "  card_g  ",
            isActive: false,
          },
        ],
      });

      expect(res).toEqual({ count: 2 });
      expect(batches).toHaveLength(1);
      expect(batches[0].committed).toBe(true);
      expect(batches[0].sets[0]).toEqual({
        path: "classes/c1/activityCatalogue/ABCDEF_123456",
        data: {
          sourceId: "ABCDEF",
          activityId: "123456",
          name: "ABCDEF/123456",
          description: "Trimmed",
          pointsAwarded: 0,
          rewardType: "points",
          isActive: true,
          createdAt: "SERVER_TS",
          updatedAt: "SERVER_TS",
        },
        options: { merge: true },
      });
      expect(batches[0].sets[0].data).not.toHaveProperty("cardId");
      expect(batches[0].sets[1].data).toEqual(
        expect.objectContaining({
          sourceId: "GEO",
          activityId: "C2",
          cardId: "card_g",
          isActive: false,
          rewardType: "both",
          pointsAwarded: 0,
        })
      );
    });

    test.each([
      [399, [399]],
      [400, [400]],
      [401, [400, 1]],
      [801, [400, 400, 1]],
    ])("splits %i activities across exact 400-doc chunk boundaries", async (total, expectedSizes) => {
      const batches = createBatchRecorder();
      const activities = Array.from({ length: total }, (_, idx) => ({
        sourceId: "S1",
        activityId: String(idx),
        pointsAwarded: 1,
        rewardType: "points",
      }));

      const res = await bulkAddActivitiesToCatalogue({
        db: {},
        classId: "c1",
        activities,
      });

      expect(res).toEqual({ count: total });
      expect(batches.map((b) => b.sets.length)).toEqual(expectedSizes);
      expect(batches.every((b) => b.committed)).toBe(true);
    });

    test("leaves earlier chunk committed when an intermediate batch fails (non-atomic)", async () => {
      const batches = createBatchRecorder({
        failOnBatchIndex: 1,
        error: new Error("Second chunk failed"),
      });
      const activities = Array.from({ length: 801 }, (_, idx) => ({
        sourceId: "S1",
        activityId: String(idx),
        pointsAwarded: 1,
        rewardType: "points",
      }));

      await expect(
        bulkAddActivitiesToCatalogue({ db: {}, classId: "c1", activities })
      ).rejects.toThrow("Second chunk failed");

      expect(batches).toHaveLength(2); // Third chunk never created
      expect(batches[0].committed).toBe(true);
      expect(batches[0].sets).toHaveLength(400);
      expect(batches[1].committed).toBe(false);
      expect(batches[1].sets).toHaveLength(400);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "bulkAddActivitiesToCatalogue error:",
        expect.any(Error)
      );
    });
  });

  describe("updateActivityInCatalogue", () => {
    test("validates required parameters", async () => {
      await expect(
        updateActivityInCatalogue({ db: null, classId: "c1", sourceId: "M", activityId: "A", updates: {} })
      ).rejects.toThrow("Missing required parameters");
      await expect(
        updateActivityInCatalogue({ db: {}, classId: "c1", sourceId: "M", activityId: "A", updates: null })
      ).rejects.toThrow("Missing required parameters");
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("updates fields with serverTimestamp and clears cardId when switching to points-only", async () => {
      const captures = createWriteCaptures();

      await updateActivityInCatalogue({
        db: {},
        classId: "c1",
        sourceId: "M",
        activityId: "A1",
        updates: { name: "Updated", rewardType: "points", cardId: "old_card" },
      });
      await updateActivityInCatalogue({
        db: {},
        classId: "c1",
        sourceId: "M",
        activityId: "A2",
        updates: { rewardType: "card" }, // Does not enforce cardId on update
      });

      expect(captures.updateCalls[0]).toEqual({
        path: "classes/c1/activityCatalogue/M_A1",
        data: {
          name: "Updated",
          rewardType: "points",
          cardId: null,
          updatedAt: "SERVER_TS",
        },
      });
      expect(captures.updateCalls[1]).toEqual({
        path: "classes/c1/activityCatalogue/M_A2",
        data: {
          rewardType: "card",
          updatedAt: "SERVER_TS",
        },
      });
    });

    test("logs error and rethrows on Firestore update failure", async () => {
      updateDoc.mockRejectedValue(new Error("Update failed"));
      await expect(
        updateActivityInCatalogue({
          db: {},
          classId: "c1",
          sourceId: "M",
          activityId: "A1",
          updates: { isActive: false },
        })
      ).rejects.toThrow("Update failed");
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "updateActivityInCatalogue error:",
        expect.any(Error)
      );
    });
  });

  describe("getActivityCatalogue", () => {
    test("returns empty array when db or classId is missing", async () => {
      expect(await getActivityCatalogue({ db: null, classId: "c1" })).toEqual([]);
      expect(await getActivityCatalogue({ db: {}, classId: "" })).toEqual([]);
      expect(getDocs).not.toHaveBeenCalled();
    });

    test("returns activities mapped with document id", async () => {
      routeCollections({
        "classes/c1/activityCatalogue": [
          { id: "M_1", sourceId: "M", activityId: "1", name: "One" },
          { id: "M_2", sourceId: "M", activityId: "2", name: "Two" },
        ],
      });

      const list = await getActivityCatalogue({ db: {}, classId: "c1" });
      expect(list).toEqual([
        { id: "M_1", sourceId: "M", activityId: "1", name: "One" },
        { id: "M_2", sourceId: "M", activityId: "2", name: "Two" },
      ]);
    });

    test("logs error and returns empty array when Firestore read fails", async () => {
      routeCollections({
        "classes/c1/activityCatalogue": new Error("Read failed"),
      });

      expect(await getActivityCatalogue({ db: {}, classId: "c1" })).toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "getActivityCatalogue error:",
        expect.any(Error)
      );
    });
  });

  describe("deleteActivityFromCatalogue", () => {
    test("validates required parameters and deletes composite doc path", async () => {
      const captures = createWriteCaptures();

      await expect(
        deleteActivityFromCatalogue({ db: {}, classId: "c1", sourceId: "M", activityId: "" })
      ).rejects.toThrow("Missing required parameters");

      await deleteActivityFromCatalogue({
        db: {},
        classId: "c1",
        sourceId: "MATH",
        activityId: "OLD",
      });

      expect(captures.deleteCalls).toEqual([{ path: "classes/c1/activityCatalogue/MATH_OLD" }]);
    });

    test("logs error and rethrows when deleteDoc fails", async () => {
      deleteDoc.mockRejectedValue(new Error("Delete failed"));
      await expect(
        deleteActivityFromCatalogue({
          db: {},
          classId: "c1",
          sourceId: "MATH",
          activityId: "OLD",
        })
      ).rejects.toThrow("Delete failed");
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "deleteActivityFromCatalogue error:",
        expect.any(Error)
      );
    });
  });

  describe("reconcileAndEnrichStudentHistory", () => {
    test("resolves cardId from activityCatalogue when legacy achievement doc has no cardId", async () => {
      getDocs.mockImplementation((ref) => {
        if (ref.path.endsWith("/achievements")) {
          return Promise.resolve(
            makeSnapshot([
              {
                id: "math_quiz1",
                sourceId: "math",
                activityId: "quiz1",
                activityName: "Fraction Quiz",
                effectivePointsAwarded: 15,
              },
            ])
          );
        }
        if (ref.path.endsWith("/activityCatalogue")) {
          return Promise.resolve(
            makeSnapshot([
              {
                id: "math_quiz1",
                sourceId: "math",
                activityId: "quiz1",
                name: "Fraction Quiz",
                rewardType: "both",
                linkedCardId: "card_fraction_fox",
                pointsAwarded: 15,
              },
            ])
          );
        }
        return Promise.resolve(makeSnapshot([]));
      });

      const student = {
        id: "student_1",
        cards: [
          {
            id: "owned_1",
            cardId: "card_fraction_fox",
            title: "Fraction Fox",
            obtainedFrom: "activity_math_quiz1",
          },
        ],
        rewardsHistory: [
          {
            id: "hist_1",
            type: "achievement",
            sourceId: "math",
            activityId: "quiz1",
            activityName: "Fraction Quiz",
            pointsAwarded: 15,
            date: "2026-01-10T10:00:00.000Z",
          },
        ],
      };

      const result = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "class_1",
        student,
      });

      expect(result).toHaveLength(1);
      expect(result[0].cardId).toBe("card_fraction_fox");
      expect(result[0].cardTitle).toBe("Fraction Fox");
      expect(result[0].type).toBe("achievement_card");
      expect(result[0].isCodeRedemption).toBe(true);
      expect(updateDoc).toHaveBeenCalledTimes(1);
    });

    test("does not attach a card to points-only activities even if catalogue has stale cardId", async () => {
      getDocs.mockImplementation((ref) => {
        if (ref.path.endsWith("/achievements")) {
          return Promise.resolve(makeSnapshot([]));
        }
        if (ref.path.endsWith("/activityCatalogue")) {
          return Promise.resolve(
            makeSnapshot([
              {
                id: "app_pts",
                sourceId: "app",
                activityId: "pts",
                name: "Daily Practice",
                rewardType: "points",
                cardId: "stale_card",
                pointsAwarded: 10,
              },
            ])
          );
        }
        return Promise.resolve(makeSnapshot([]));
      });

      const student = {
        id: "student_2",
        cards: [],
        rewardsHistory: [
          {
            id: "hist_pts",
            isCodeRedemption: true,
            type: "achievement",
            source: "app",
            sourceId: "app",
            activityId: "pts",
            activityName: "Daily Practice",
            pointsAwarded: 10,
            cardId: null,
            date: "2026-01-11T10:00:00.000Z",
          },
        ],
      };

      const result = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "class_1",
        student,
      });

      expect(result).toHaveLength(1);
      expect(result[0].cardId).toBeNull();
      expect(result[0].type).toBe("achievement");
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("recovers missing achievement from subcollection and resolves card via obtainedFrom", async () => {
      getDocs.mockImplementation((ref) => {
        if (ref.path.endsWith("/achievements")) {
          return Promise.resolve(
            makeSnapshot([
              {
                id: "geo_puzzle2",
                sourceId: "geo",
                activityId: "puzzle2",
                activityName: "Triangle Quest",
                pointsAwarded: 20,
                redeemedAt: "2026-01-12T12:00:00.000Z",
              },
            ])
          );
        }
        if (ref.path.endsWith("/activityCatalogue")) {
          return Promise.resolve(makeSnapshot([]));
        }
        return Promise.resolve(makeSnapshot([]));
      });

      const student = {
        id: "student_3",
        cards: [
          {
            id: "owned_2",
            cardId: "card_triangle",
            title: "Triangle Titan",
            obtainedFrom: "activity_geo_puzzle2",
          },
        ],
        rewardsHistory: [],
      };

      const result = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "class_1",
        student,
      });

      expect(result).toHaveLength(1);
      expect(result[0].cardId).toBe("card_triangle");
      expect(result[0].cardTitle).toBe("Triangle Titan");
      expect(result[0].type).toBe("achievement_card");
      expect(updateDoc).toHaveBeenCalledTimes(1);
    });

    test("returns existing history or empty array when required params are missing", async () => {
      const existing = [{ id: "h1", type: "reward", cost: 5 }];
      expect(
        await reconcileAndEnrichStudentHistory({
          db: null,
          classId: "c1",
          student: { id: "s1", rewardsHistory: existing },
        })
      ).toBe(existing);
      expect(
        await reconcileAndEnrichStudentHistory({ db: {}, classId: "c1", student: {} })
      ).toEqual([]);
      expect(getDocs).not.toHaveBeenCalled();
    });

    test("handles empty history and preserves regular store rewards without writing", async () => {
      routeCollections({});
      const storeReward = { id: "store_1", type: "reward", cost: 25, name: "Homework Pass" };

      expect(
        await reconcileAndEnrichStudentHistory({
          db: {},
          classId: "c1",
          student: { id: "s_empty", cards: [], rewardsHistory: [] },
        })
      ).toEqual([]);
      expect(
        await reconcileAndEnrichStudentHistory({
          db: {},
          classId: "c1",
          student: { id: "s_store", cards: [], rewardsHistory: [storeReward] },
        })
      ).toEqual([storeReward]);
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("matches legacy entries via obtainedFrom, cardId, owned card obtainedFrom, and name (Try 2–5)", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      routeCollections({
        "classes/c1/students/s_match/achievements": [
          {
            id: "math_q_2",
            sourceId: "math",
            activityId: "q_2",
            activityName: "Quadratics Part 2",
            effectivePointsAwarded: 12,
            redeemedAt: {
              toDate: () => new Date("2026-02-01T09:00:00.000Z"),
              toMillis: () => 1769936400000,
            },
          },
          {
            id: "bio_cell",
            sourceId: "bio",
            activityId: "cell",
            activityName: "Cell Lab",
            cardId: "card_cell",
            pointsAwarded: 0,
          },
        ],
        "classes/c1/activityCatalogue": [
          {
            id: "hist_ww",
            sourceId: "hist",
            activityId: "ww",
            name: "Timeline Match",
            rewardType: "both",
            cardId: "card_time",
            pointsAwarded: 18,
          },
        ],
      });

      const student = {
        id: "s_match",
        cards: [
          { id: "oc1", cardId: "card_owned_ref", title: "Owned Ref Card", obtainedFrom: "activity_hist_ww" },
        ],
        rewardsHistory: [
          { id: "t2", obtainedFrom: "activity_math_q_2", customNote: "keep" }, // Try 2 with underscore in activityId
          { id: "t3", type: "card", cardId: "card_cell" }, // Try 3 by cardId + zero points + no cost
          { id: "t4", type: "card", cardId: "card_owned_ref" }, // Try 4 via owned card's obtainedFrom
          { id: "t5", name: "  timeline match  ", redeemedAt: 1770000000000 }, // Try 5 case-insensitive name
          { id: "t6_title_only", title: "  timeline match  ", redeemedAt: 1770000000000 }, // title-only not classified as isCode
        ],
      };

      const result = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student,
      });

      expect(result).toHaveLength(5);
      expect(result[0]).toEqual(
        expect.objectContaining({
          id: "t2",
          sourceId: "math",
          activityId: "q_2",
          activityName: "Quadratics Part 2",
          pointsAwarded: 12,
          customNote: "keep",
          date: "2026-02-01T09:00:00.000Z",
          isCodeRedemption: true,
        })
      );
      expect(result[1]).toEqual(
        expect.objectContaining({
          id: "t3",
          sourceId: "bio",
          activityId: "cell",
          cardId: "card_cell",
          pointsAwarded: 0,
          type: "achievement_card",
        })
      );
      expect(result[2]).toEqual(
        expect.objectContaining({
          id: "t4",
          sourceId: "hist",
          activityId: "ww",
          activityName: "Timeline Match",
          pointsAwarded: 18,
        })
      );
      expect(result[3]).toEqual(
        expect.objectContaining({
          id: "t5",
          sourceId: "hist",
          activityId: "ww",
          cardId: "card_time",
          date: new Date(1770000000000).toISOString(),
        })
      );
      expect(result[4]).toEqual({
        id: "t6_title_only",
        title: "  timeline match  ",
        redeemedAt: 1770000000000,
      });
      expect(updateDoc).toHaveBeenCalledTimes(1);
    });

    test("classifies costless legacy history entry as code redemption and does not trigger updateDoc for cardTitle/type-only diffs", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      routeCollections({
        "classes/c1/students/s_quirk/achievements": [],
        "classes/c1/activityCatalogue": [],
      });

      // Entry without cost is treated as code redemption
      const costlessRes = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student: {
          id: "s_quirk",
          cards: [],
          rewardsHistory: [{ id: "no_cost", name: "Manual Gift" }],
        },
      });
      expect(costlessRes[0].isCodeRedemption).toBe(true);
      expect(costlessRes[0].source).toBe("Code");
      expect(updateDoc).toHaveBeenCalledTimes(1);

      jest.clearAllMocks();
      collection.mockImplementation((_db, path) => ({ path }));
      doc.mockImplementation((_db, path) => ({ path }));
      routeCollections({
        "classes/c1/students/s_title/achievements": [],
        "classes/c1/activityCatalogue": [],
      });

      // Already has matching source, activityName, pointsAwarded, isCodeRedemption, cardId
      // Only cardTitle and type would change -> hasChanges stays false!
      const titleOnlyRes = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student: {
          id: "s_title",
          cards: [{ id: "c_own", cardId: "card_x", title: "Card X Title" }],
          rewardsHistory: [
            {
              id: "h_x",
              isCodeRedemption: true,
              type: "achievement",
              source: "MATH",
              activityName: "Quiz X",
              pointsAwarded: 5,
              cardId: "card_x",
              date: FIXED_NOW_ISO,
            },
          ],
        },
      });

      expect(titleOnlyRes[0].cardTitle).toBe("Card X Title");
      expect(titleOnlyRes[0].type).toBe("achievement_card");
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("recovers achievements and orphan activity cards (steps 5 & 6) and is idempotent on repeat run", async () => {
      jest.useFakeTimers().setSystemTime(new Date(FIXED_NOW_ISO));
      routeCollections({
        "classes/c1/students/s_idem/achievements": [
          {
            id: "sci_lab1",
            sourceId: "sci",
            activityId: "lab1",
            activityName: "Lab 1",
            effectivePointsAwarded: 14,
            redeemedAt: {
              toDate: () => new Date("2026-02-05T10:00:00.000Z"),
              toMillis: () => 1770285600000,
            },
          },
        ],
        "classes/c1/activityCatalogue": [
          {
            id: "art_draw1",
            sourceId: "art",
            activityId: "draw1",
            name: "Sketch Challenge",
            pointsAwarded: 9,
          },
        ],
      });

      const student = {
        id: "s_idem",
        cards: [
          {
            id: "orphan_1",
            cardId: "card_art",
            title: "Brush",
            obtainedFrom: "activity_art_draw1",
            grantedAt: "2026-02-06T11:00:00.000Z",
          },
          {
            id: "orphan_2",
            cardId: "card_nocat",
            title: "Mystery Card",
            obtainedFrom: "activity_ext_x1",
            pointsGranted: 0,
          },
        ],
        rewardsHistory: [],
      };

      const firstRun = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student,
      });

      expect(firstRun).toHaveLength(3);
      expect(firstRun.find((h) => h.id === "ach_sci_lab1")).toEqual(
        expect.objectContaining({
          source: "sci",
          pointsAwarded: 14,
          redeemedAt: 1770285600000,
          date: "2026-02-05T10:00:00.000Z",
        })
      );
      expect(firstRun.find((h) => h.id === "card_orphan_1")).toEqual(
        expect.objectContaining({
          activityName: "Sketch Challenge",
          pointsAwarded: 9,
          cardId: "card_art",
          date: "2026-02-06T11:00:00.000Z",
        })
      );
      expect(firstRun.find((h) => h.id === "card_orphan_2")).toEqual(
        expect.objectContaining({
          activityName: "Mystery Card",
          pointsAwarded: 0,
          cardId: "card_nocat",
          date: FIXED_NOW_ISO,
        })
      );
      expect(updateDoc).toHaveBeenCalledTimes(1);

      updateDoc.mockClear();
      const secondRun = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student: { ...student, rewardsHistory: firstRun },
      });

      expect(secondRun).toHaveLength(3);
      expect(updateDoc).not.toHaveBeenCalled();
    });

    test("returns enriched history with console.warn when backfill updateDoc fails, and falls back on read error", async () => {
      routeCollections({
        "classes/c1/students/s_warn/achievements": [
          {
            id: "eng_r1",
            sourceId: "eng",
            activityId: "r1",
            activityName: "Reading 1",
            pointsAwarded: 8,
          },
        ],
      });
      updateDoc.mockRejectedValue(new Error("Write blocked"));

      const enriched = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student: { id: "s_warn", cards: [], rewardsHistory: [] },
      });

      expect(enriched).toHaveLength(1);
      expect(enriched[0].id).toBe("ach_eng_r1");
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        "Could not backfill enriched rewardsHistory to Firestore:",
        expect.any(Error)
      );

      // Read failure fallback returns original rewardsHistory (or [])
      const original = [{ id: "orig_1", name: "Keep" }];
      routeCollections({
        "classes/c1/students/s_fail/achievements": new Error("Read failed"),
      });
      const fallback = await reconcileAndEnrichStudentHistory({
        db: {},
        classId: "c1",
        student: { id: "s_fail", rewardsHistory: original },
      });
      expect(fallback).toBe(original);
      expect(
        await reconcileAndEnrichStudentHistory({
          db: {},
          classId: "c1",
          student: { id: "s_fail" },
        })
      ).toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "reconcileAndEnrichStudentHistory error:",
        expect.any(Error)
      );
    });
  });
});
