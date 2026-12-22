import {
  doc,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  editStreakTypeForClass,
  syncAutoResetStreaksForClass,
  changeStudentStreakValue,
  bulkChangeStreakValue,
  incrementLinkedStreakIfNeeded,
  setStickyCelebrateForClass,
} from "./streakService";
import { getMadridISODate } from "../utils/streakResetUtils";
import { grantStreakMaxRewardCards } from "./rewardService";
import { applyComboCardGrants } from "./cardComboService";

jest.mock("firebase/firestore", () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  updateDoc: jest.fn(),
  writeBatch: jest.fn(),
}));

jest.mock("./rewardService", () => ({
  grantStreakMaxRewardCards: jest.fn(),
}));

jest.mock("./cardComboService", () => ({
  applyComboCardGrants: jest.fn(),
}));

describe("streakService edit and auto-reset integration", () => {
  let batchUpdateMock;
  let batchCommitMock;

  beforeEach(() => {
    jest.clearAllMocks();
    doc.mockImplementation((_db, path) => ({ path }));
    getDocs.mockResolvedValue({ docs: [] });
    updateDoc.mockResolvedValue();

    batchUpdateMock = jest.fn();
    batchCommitMock = jest.fn().mockResolvedValue();
    writeBatch.mockReturnValue({
      update: batchUpdateMock,
      commit: batchCommitMock,
    });

    grantStreakMaxRewardCards.mockImplementation(async ({ currentPoints }) => currentPoints + 10);
    applyComboCardGrants.mockImplementation(({ currentPoints }) => ({ currentPoints }));
  });

  test("editStreakTypeForClass updates all editable fields including autoReset on the target streak", async () => {
    const classesList = [
      {
        id: "c1",
        streakConfigs: [
          {
            id: "s1",
            emoji: "🔥",
            max: 3,
            float: false,
            stickyCelebrate: false,
            rewardCardIds: [],
            autoReset: { mode: "none" },
          },
          {
            id: "s2",
            emoji: "⭐",
            max: 5,
            float: true,
            stickyCelebrate: true,
            rewardCardIds: ["card_1"],
            autoReset: { mode: "monthly" },
          },
        ],
      },
    ];

    const formFn = jest.fn().mockResolvedValue({
      emoji: "🚀",
      max: 4,
      float: true,
      stickyCelebrate: true,
      rewardCardIds: ["card_9"],
      autoReset: { mode: "weekly", dayOfWeek: 5 },
    });
    const alertFn = jest.fn();

    await editStreakTypeForClass({
      db: {},
      classId: "c1",
      classesList,
      streakId: "s1",
      formFn,
      alertFn,
    });

    expect(formFn).toHaveBeenCalledWith(classesList[0].streakConfigs[0]);
    expect(updateDoc).toHaveBeenCalledTimes(1);
    const updatedConfigs = updateDoc.mock.calls[0][1].streakConfigs;
    expect(updatedConfigs[0]).toEqual({
      id: "s1",
      emoji: "🚀",
      max: 4,
      float: true,
      stickyCelebrate: true,
      rewardCardIds: ["card_9"],
      autoReset: { mode: "weekly", dayOfWeek: 5 },
    });
    // Other streak type remains untouched
    expect(updatedConfigs[1]).toEqual(classesList[0].streakConfigs[1]);
    expect(alertFn).toHaveBeenCalledWith("Streak updated for this class.");
  });

  test("changeStudentStreakValue resets an expired on_max streak before applying +1 and re-awards at max", async () => {
    const today = getMadridISODate();
    const cfg = {
      id: "s1",
      emoji: "🔥",
      max: 2,
      float: false,
      rewardCardIds: ["reward_card"],
      autoReset: { mode: "on_max" },
    };

    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        name: "Ana",
        currentPoints: 5,
        cards: [],
        streaks: {
          s1: {
            value: 2,
            lastUpdated: "2020-01-10",
            maxAchievedOn: "2020-01-10",
            maxAchievedAt: "2020-01-10T10:00:00.000Z",
            floatWindows: [{ start: "2026-01-01", end: "2026-01-07", multiplierBonus: 1 }],
          },
        },
      }),
    });

    await changeStudentStreakValue({
      db: {},
      classId: "c1",
      studentId: "stu1",
      streakId: "s1",
      delta: 1,
      maxValueOrCfg: cfg,
      allCards: [{ id: "reward_card", title: "Prize", category: "points", points: 10 }],
      alertFn: jest.fn(),
    });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const payload = updateDoc.mock.calls[0][1];
    expect(payload.streaks.s1.value).toBe(1);
    expect(payload.streaks.s1.lastUpdated).toBe(today);
    expect(payload.streaks.s1.maxAchievedOn).toBe("2020-01-10");
    // Does not falsely treat expired value=2 as crossing to max again until reaching max=2 in new cycle
    expect(grantStreakMaxRewardCards).not.toHaveBeenCalled();

    // Now test max=1 expired streak -> resets to 0 then +1 crosses to max=1 and grants rewards again
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        name: "Ana",
        currentPoints: 5,
        cards: [],
        streaks: {
          s1: {
            value: 1,
            lastUpdated: "2020-01-10",
            maxAchievedOn: "2020-01-10",
            maxAchievedAt: "2020-01-10T10:00:00.000Z",
            floatWindows: [{ start: "2099-01-01", end: "2099-01-07", multiplierBonus: 1 }],
          },
        },
      }),
    });

    await changeStudentStreakValue({
      db: {},
      classId: "c1",
      studentId: "stu1",
      streakId: "s1",
      delta: 1,
      maxValueOrCfg: { ...cfg, max: 1 },
      allCards: [{ id: "reward_card", title: "Prize", category: "points", points: 10 }],
      alertFn: jest.fn(),
    });

    expect(grantStreakMaxRewardCards).toHaveBeenCalledTimes(1);
    const secondPayload = updateDoc.mock.calls[1][1];
    expect(secondPayload.streaks.s1.value).toBe(1);
    expect(secondPayload.streaks.s1.maxAchievedOn).toBe(today);
    expect(secondPayload.streaks.s1.floatWindows).toEqual([
      { start: "2099-01-01", end: "2099-01-07", multiplierBonus: 1 },
    ]);
  });

  test("bulkChangeStreakValue resets expired monthly streaks before incrementing", async () => {
    const today = getMadridISODate();
    const cfg = {
      id: "s1",
      emoji: "🌟",
      max: 5,
      float: false,
      autoReset: { mode: "monthly" },
    };

    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        name: "Leo",
        streaks: {
          s1: {
            value: 4,
            lastUpdated: "2020-02-20",
            floatWindows: [],
          },
        },
      }),
    });

    await bulkChangeStreakValue({
      db: {},
      classId: "c1",
      studentIds: ["stu1"],
      streakId: "s1",
      delta: 1,
      cfg,
      alertFn: jest.fn(),
    });

    expect(batchUpdateMock).toHaveBeenCalledTimes(1);
    const payload = batchUpdateMock.mock.calls[0][1];
    expect(payload.streaks.s1.value).toBe(1);
    expect(payload.streaks.s1.lastUpdated).toBe(today);
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });

  test("incrementLinkedStreakIfNeeded resets expired weekly streak to 0 before +1", async () => {
    const today = getMadridISODate();
    const activeClass = {
      id: "c1",
      streakConfigs: [
        { id: "s1", emoji: "🔥", max: 3, float: false, autoReset: { mode: "weekly", dayOfWeek: 0 } },
      ],
    };

    const res = await incrementLinkedStreakIfNeeded(
      {
        name: "Mia",
        streaks: {
          s1: { value: 3, lastUpdated: "2020-01-05", maxAchievedOn: "2020-01-05", floatWindows: [] },
        },
      },
      ["s1"],
      { allowPrompts: false },
      activeClass
    );

    expect(res.nextStreaks.s1.value).toBe(1);
    expect(res.nextStreaks.s1.lastUpdated).toBe(today);
    expect(res.crossedMaxIds).toEqual([]);
  });

  test("syncAutoResetStreaksForClass batches updates only for students with expired streaks", async () => {
    const streakConfigs = [
      { id: "s1", emoji: "🔥", max: 3, autoReset: { mode: "weekly", dayOfWeek: 5 } },
    ];
    const students = [
      {
        id: "stu_expired",
        streaks: {
          s1: {
            value: 2,
            lastUpdated: "2026-12-04",
            maxAchievedOn: "2026-11-27",
            maxAchievedAt: "2026-11-27T12:00:00.000Z",
            floatWindows: [{ start: "2026-12-10", end: "2026-12-17", multiplierBonus: 1 }],
          },
        },
      },
      {
        id: "stu_current",
        streaks: {
          s1: { value: 1, lastUpdated: "2026-12-07" },
        },
      },
    ];

    const count = await syncAutoResetStreaksForClass({
      db: {},
      classId: "c1",
      students,
      streakConfigs,
      todayISO: "2026-12-07",
    });

    expect(count).toBe(1);
    expect(batchUpdateMock).toHaveBeenCalledTimes(1);
    expect(batchUpdateMock).toHaveBeenCalledWith(
      { path: "classes/c1/students/stu_expired" },
      {
        streaks: {
          s1: {
            value: 0,
            lastUpdated: "",
            maxAchievedOn: "2026-11-27",
            maxAchievedAt: "2026-11-27T12:00:00.000Z",
            floatWindows: [{ start: "2026-12-10", end: "2026-12-17", multiplierBonus: 1 }],
          },
        },
      }
    );
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });
});

describe("setStickyCelebrateForClass", () => {
  const sampleDb = { __mockDb: true };

  beforeEach(() => {
    jest.clearAllMocks();
    doc.mockImplementation((_db, path) => ({ path }));
    updateDoc.mockResolvedValue();
  });

  test("enables sticky celebration, preserves all fields, order, legacy keys, and does not mutate input", async () => {
    const first = {
      id: "s1",
      emoji: "🔥",
      max: 5,
      float: true,
      stickyCelebrate: false,
      rewardCardIds: ["card_1", "card_2"],
      autoReset: { mode: "weekly", dayOfWeek: 3 },
      legacyFlag: "keep-me",
    };
    const second = {
      id: "s2",
      emoji: "⭐",
      max: 3,
      float: false,
      stickyCelebrate: true,
      rewardCardIds: [],
      autoReset: { mode: "monthly" },
      customMeta: { note: "untouched" },
    };
    const originalConfigs = [first, second];
    const snapshotBefore = JSON.parse(JSON.stringify(originalConfigs));
    const expectedRef = { path: "classes/cls_1" };

    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ streakConfigs: originalConfigs }),
    });
    const alertFn = jest.fn();

    await expect(
      setStickyCelebrateForClass({
        db: sampleDb,
        classId: "cls_1",
        streakId: "s1",
        stickyCelebrate: true,
        alertFn,
      })
    ).resolves.toBeUndefined();

    expect(doc).toHaveBeenCalledTimes(1);
    expect(doc).toHaveBeenCalledWith(sampleDb, "classes/cls_1");
    expect(getDoc).toHaveBeenCalledTimes(1);
    expect(getDoc).toHaveBeenCalledWith(expectedRef);
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledWith(expectedRef, {
      streakConfigs: [
        {
          id: "s1",
          emoji: "🔥",
          max: 5,
          float: true,
          stickyCelebrate: true,
          rewardCardIds: ["card_1", "card_2"],
          autoReset: { mode: "weekly", dayOfWeek: 3 },
          legacyFlag: "keep-me",
        },
        {
          id: "s2",
          emoji: "⭐",
          max: 3,
          float: false,
          stickyCelebrate: true,
          rewardCardIds: [],
          autoReset: { mode: "monthly" },
          customMeta: { note: "untouched" },
        },
      ],
    });
    expect(originalConfigs).toEqual(snapshotBefore);
    expect(alertFn).not.toHaveBeenCalled();
  });

  test("disables sticky celebration", async () => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        streakConfigs: [
          { id: "s1", emoji: "🔥", max: 5, stickyCelebrate: true },
        ],
      }),
    });

    await setStickyCelebrateForClass({
      db: sampleDb,
      classId: "cls_2",
      streakId: "s1",
      stickyCelebrate: false,
      alertFn: jest.fn(),
    });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledWith(
      { path: "classes/cls_2" },
      {
        streakConfigs: [
          { id: "s1", emoji: "🔥", max: 5, stickyCelebrate: false },
        ],
      }
    );
  });

  test.each([
    { raw: 1, expected: true },
    { raw: "yes", expected: true },
    { raw: {}, expected: true },
    { raw: 0, expected: false },
    { raw: "", expected: false },
    { raw: null, expected: false },
    { raw: undefined, expected: false },
  ])("coerces stickyCelebrate=$raw to boolean $expected", async ({ raw, expected }) => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        streakConfigs: [{ id: "s1", emoji: "🎯", max: 2, stickyCelebrate: !expected }],
      }),
    });

    await setStickyCelebrateForClass({
      db: sampleDb,
      classId: "cls_3",
      streakId: "s1",
      stickyCelebrate: raw,
      alertFn: jest.fn(),
    });

    expect(updateDoc).toHaveBeenCalledWith(
      { path: "classes/cls_3" },
      {
        streakConfigs: [{ id: "s1", emoji: "🎯", max: 2, stickyCelebrate: expected }],
      }
    );
  });

  test("returns silently when class document does not exist", async () => {
    getDoc.mockResolvedValue({
      exists: () => false,
    });
    const alertFn = jest.fn();

    await expect(
      setStickyCelebrateForClass({
        db: sampleDb,
        classId: "missing_cls",
        streakId: "s1",
        stickyCelebrate: true,
        alertFn,
      })
    ).resolves.toBeUndefined();

    expect(getDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).not.toHaveBeenCalled();
    expect(alertFn).not.toHaveBeenCalled();
  });

  test.each([
    { label: "missing streakConfigs", data: {} },
    { label: "empty streakConfigs", data: { streakConfigs: [] } },
  ])("preserves write of empty array when class has $label", async ({ data }) => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => data,
    });

    await setStickyCelebrateForClass({
      db: sampleDb,
      classId: "cls_empty",
      streakId: "s1",
      stickyCelebrate: true,
      alertFn: jest.fn(),
    });

    expect(getDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledWith(
      { path: "classes/cls_empty" },
      { streakConfigs: [] }
    );
  });

  test("still writes unchanged configs when streakId does not match any entry", async () => {
    const configs = [
      { id: "s1", emoji: "🔥", max: 3, stickyCelebrate: false },
      { id: "s2", emoji: "⚡", max: 4, stickyCelebrate: true },
    ];
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ streakConfigs: configs }),
    });

    await setStickyCelebrateForClass({
      db: sampleDb,
      classId: "cls_nomatch",
      streakId: "does_not_exist",
      stickyCelebrate: true,
      alertFn: jest.fn(),
    });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledWith(
      { path: "classes/cls_nomatch" },
      { streakConfigs: configs }
    );
  });

  test("updates all entries when duplicate matching streak IDs exist", async () => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        streakConfigs: [
          { id: "dup", emoji: "🔥", max: 2, stickyCelebrate: false, legacy: 1 },
          { id: "other", emoji: "⭐", max: 3, stickyCelebrate: false },
          { id: "dup", emoji: "🚀", max: 5, stickyCelebrate: false, legacy: 2 },
        ],
      }),
    });

    await setStickyCelebrateForClass({
      db: sampleDb,
      classId: "cls_dup",
      streakId: "dup",
      stickyCelebrate: true,
      alertFn: jest.fn(),
    });

    expect(updateDoc).toHaveBeenCalledTimes(1);
    expect(updateDoc).toHaveBeenCalledWith(
      { path: "classes/cls_dup" },
      {
        streakConfigs: [
          { id: "dup", emoji: "🔥", max: 2, stickyCelebrate: true, legacy: 1 },
          { id: "other", emoji: "⭐", max: 3, stickyCelebrate: false },
          { id: "dup", emoji: "🚀", max: 5, stickyCelebrate: true, legacy: 2 },
        ],
      }
    );
  });

  test("logs error, notifies user, skips updateDoc, and resolves when getDoc rejects", async () => {
    const err = new Error("read failed");
    const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const alertFn = jest.fn();
    getDoc.mockRejectedValue(err);

    try {
      await expect(
        setStickyCelebrateForClass({
          db: sampleDb,
          classId: "cls_err_read",
          streakId: "s1",
          stickyCelebrate: true,
          alertFn,
        })
      ).resolves.toBeUndefined();

      expect(updateDoc).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalledWith("setStickyCelebrateForClass error", err);
      expect(alertFn).toHaveBeenCalledTimes(1);
      expect(alertFn).toHaveBeenCalledWith("Could not update sticky celebration.");
    } finally {
      consoleSpy.mockRestore();
    }
  });

  test("logs error, notifies user, and resolves when updateDoc rejects", async () => {
    const err = new Error("write failed");
    const consoleSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const alertFn = jest.fn();
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        streakConfigs: [{ id: "s1", emoji: "🔥", max: 3, stickyCelebrate: false }],
      }),
    });
    updateDoc.mockRejectedValue(err);

    try {
      await expect(
        setStickyCelebrateForClass({
          db: sampleDb,
          classId: "cls_err_write",
          streakId: "s1",
          stickyCelebrate: true,
          alertFn,
        })
      ).resolves.toBeUndefined();

      expect(updateDoc).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalledWith("setStickyCelebrateForClass error", err);
      expect(alertFn).toHaveBeenCalledTimes(1);
      expect(alertFn).toHaveBeenCalledWith("Could not update sticky celebration.");
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
