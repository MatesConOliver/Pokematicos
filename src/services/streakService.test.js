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
