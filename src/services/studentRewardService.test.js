import { redeemIndividual, redeemGroup, calculateGroupSharesTotal } from "./studentRewardService";
import { doc, updateDoc, writeBatch, increment } from "firebase/firestore";

jest.mock("firebase/firestore", () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  updateDoc: jest.fn(),
  writeBatch: jest.fn(),
  increment: jest.fn((val) => ({ __increment: val })),
}));

describe("studentRewardService negative balance support", () => {
  const rewards = [{ id: "rew_1", title: "Extra Time", cost: 20, cardId: null, rewardScope: "both" }];
  const cards = [];

  beforeEach(() => {
    jest.clearAllMocks();
    doc.mockImplementation((_db, path) => ({ path }));
    updateDoc.mockResolvedValue(undefined);
  });

  test("redeemIndividual allows student balance to go negative without blocking or clamping", async () => {
    const students = [{ id: "stu_1", name: "Ana", currentPoints: 5, xp: 10, cards: [], rewardsHistory: [] }];
    const confirmFn = jest.fn().mockResolvedValue(true);
    const alertFn = jest.fn();

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_1",
      rewards,
      students,
      cards,
      alertFn,
      confirmFn,
    });

    expect(ok).toBe(true);
    expect(confirmFn).toHaveBeenCalledWith(
      'Redeem "Extra Time" for 20 points? Balance will become -15 pts.'
    );
    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload.currentPoints).toBe(-15);
    expect(payload.xp).toBe(30);
    expect(alertFn).not.toHaveBeenCalledWith("Not enough points!");
  });

  test("redeemIndividual supports redeeming further into negative balance", async () => {
    const students = [{ id: "stu_1", name: "Ana", currentPoints: -3.5, xp: 30, cards: [], rewardsHistory: [] }];
    const confirmFn = jest.fn().mockResolvedValue(true);

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_1",
      rewards,
      students,
      cards,
      alertFn: jest.fn(),
      confirmFn,
    });

    expect(ok).toBe(true);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload.currentPoints).toBe(-23.5);
  });

  test("redeemGroup allows participant balances to go negative without clamping", async () => {
    const batchUpdate = jest.fn();
    const batchCommit = jest.fn().mockResolvedValue(undefined);
    writeBatch.mockReturnValue({ update: batchUpdate, commit: batchCommit });

    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 12, xp: 0, cards: [], rewardsHistory: [] },
      { id: "stu_2", name: "Luis", currentPoints: 4, xp: 5, cards: [], rewardsHistory: [] },
    ];
    const confirmFn = jest.fn().mockResolvedValue(true);

    const ok = await redeemGroup({
      db: {},
      classId: "class_1",
      rewardId: "rew_1",
      participants: [
        ["stu_1", 10],
        ["stu_2", 10],
      ],
      rewards,
      students,
      cards,
      alertFn: jest.fn(),
      confirmFn,
    });

    expect(ok).toBe(true);
    expect(confirmFn).toHaveBeenCalledWith(
      'Redeem "Extra Time" for group? Negative balance after redeem: Luis (-6 pts).'
    );
    expect(batchUpdate).toHaveBeenCalledTimes(2);
    expect(batchUpdate.mock.calls[0][1].currentPoints).toBe(2);
    expect(batchUpdate.mock.calls[1][1].currentPoints).toBe(-6);
    expect(increment).toHaveBeenCalledWith(10);
    expect(batchCommit).toHaveBeenCalledTimes(1);
  });

  test("redeemIndividual blocks student self-redemption when points are insufficient", async () => {
    const students = [{ id: "stu_1", name: "Ana", currentPoints: 5, xp: 10, cards: [], rewardsHistory: [] }];
    const confirmFn = jest.fn().mockResolvedValue(true);
    const alertFn = jest.fn();

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_1",
      rewards,
      students,
      cards,
      allowNegative: false,
      alertFn,
      confirmFn,
    });

    expect(ok).toBe(false);
    expect(confirmFn).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
    expect(alertFn).toHaveBeenCalledWith(
      'Not enough points to redeem "Extra Time" (need 20 pts, current balance: 5 pts).'
    );
  });

  test("redeemIndividual blocks student self-redemption when already negative even for 0-cost rewards", async () => {
    const zeroRewards = [{ id: "rew_free", title: "Sticker", cost: 0, cardId: null }];
    const students = [{ id: "stu_1", name: "Ana", currentPoints: -2, xp: 10, cards: [], rewardsHistory: [] }];
    const confirmFn = jest.fn().mockResolvedValue(true);
    const alertFn = jest.fn();

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_free",
      rewards: zeroRewards,
      students,
      cards,
      allowNegative: false,
      alertFn,
      confirmFn,
    });

    expect(ok).toBe(false);
    expect(confirmFn).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  test("redeemIndividual allows student self-redemption when points exactly cover the cost", async () => {
    const students = [{ id: "stu_1", name: "Ana", currentPoints: 20, xp: 10, cards: [], rewardsHistory: [] }];
    const confirmFn = jest.fn().mockResolvedValue(true);
    const alertFn = jest.fn();

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_1",
      rewards,
      students,
      cards,
      allowNegative: false,
      alertFn,
      confirmFn,
    });

    expect(ok).toBe(true);
    expect(confirmFn).toHaveBeenCalledWith('Redeem "Extra Time" for 20 points?');
    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload.currentPoints).toBe(0);
    expect(payload.xp).toBe(30);
  });

  test("redeemIndividual passes message prompt to confirmFn and saves trimmed studentMessage", async () => {
    const msgRewards = [
      {
        id: "rew_msg",
        title: "Seat Swap",
        cost: 15,
        cardId: null,
        allowRedeemMessage: true,
        redeemMessagePrompt: "Which seat do you want?",
      },
    ];
    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 30, xp: 0, cards: [], rewardsHistory: [] },
    ];
    const confirmFn = jest.fn().mockResolvedValue({
      confirmed: true,
      message: "  Front row near window  ",
    });

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_msg",
      rewards: msgRewards,
      students,
      cards,
      allowNegative: false,
      alertFn: jest.fn(),
      confirmFn,
    });

    expect(ok).toBe(true);
    expect(confirmFn).toHaveBeenCalledWith(
      expect.objectContaining({
        allowMessage: true,
        messagePrompt: "Which seat do you want?",
        message: 'Redeem "Seat Swap" for 15 points?',
      })
    );
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload.rewardsHistory[0].studentMessage).toBe("Front row near window");
  });

  test("redeemIndividual allows confirming without typing a message and omits empty studentMessage", async () => {
    const msgRewards = [
      {
        id: "rew_msg",
        title: "Seat Swap",
        cost: 15,
        cardId: null,
        allowRedeemMessage: true,
        redeemMessagePrompt: "",
      },
    ];
    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 30, xp: 0, cards: [], rewardsHistory: [] },
    ];
    const confirmFn = jest.fn().mockResolvedValue({
      confirmed: true,
      message: "   ",
    });

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_msg",
      rewards: msgRewards,
      students,
      cards,
      allowNegative: false,
      alertFn: jest.fn(),
      confirmFn,
    });

    expect(ok).toBe(true);
    const [, payload] = updateDoc.mock.calls[0];
    expect("studentMessage" in payload.rewardsHistory[0]).toBe(false);
  });

  test("redeemGroup passes message prompt and persists studentMessage across all participants", async () => {
    const batchUpdate = jest.fn();
    const batchCommit = jest.fn().mockResolvedValue(undefined);
    writeBatch.mockReturnValue({ update: batchUpdate, commit: batchCommit });

    const msgRewards = [
      {
        id: "rew_grp_msg",
        title: "Class Song",
        cost: 20,
        cardId: null,
        allowRedeemMessage: true,
        redeemMessagePrompt: "Which song should we play?",
        rewardScope: "group",
      },
    ];
    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 15, xp: 0, cards: [], rewardsHistory: [] },
      { id: "stu_2", name: "Luis", currentPoints: 15, xp: 0, cards: [], rewardsHistory: [] },
    ];
    const confirmFn = jest.fn().mockResolvedValue({
      confirmed: true,
      message: "Bohemian Rhapsody",
    });

    const ok = await redeemGroup({
      db: {},
      classId: "class_1",
      rewardId: "rew_grp_msg",
      participants: [
        ["stu_1", 10],
        ["stu_2", 10],
      ],
      rewards: msgRewards,
      students,
      cards,
      alertFn: jest.fn(),
      confirmFn,
    });

    expect(ok).toBe(true);
    expect(confirmFn).toHaveBeenCalledWith(
      expect.objectContaining({
        allowMessage: true,
        messagePrompt: "Which song should we play?",
      })
    );
    expect(batchUpdate.mock.calls[0][1].rewardsHistory[0].studentMessage).toBe("Bohemian Rhapsody");
    expect(batchUpdate.mock.calls[1][1].rewardsHistory[0].studentMessage).toBe("Bohemian Rhapsody");
  });

  test("redeemIndividual stamps unlocked XP cards strictly after the reward history date in XP order", async () => {
    const xpCards = [
      { id: "rew_1", title: "Collector", category: "rewards", points: 100 },
      { id: "xp_200", title: "Math expert", category: "experience", points: 200 },
      { id: "xp_75", title: "Math knower", category: "experience", points: 75 },
    ];
    const xpRewards = [{ id: "rew_1", title: "Collector", cost: 200, cardId: null }];
    const students = [
      { id: "stu_1", name: "Víctor", currentPoints: 250, xp: 25, cards: [], rewardsHistory: [] },
    ];

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_1",
      rewards: xpRewards,
      students,
      cards: xpCards,
      alertFn: jest.fn(),
      confirmFn: jest.fn().mockResolvedValue(true),
    });

    expect(ok).toBe(true);
    const [, payload] = updateDoc.mock.calls[0];
    const rewardMs = Date.parse(payload.rewardsHistory[0].date);
    const xp75 = payload.cards.find((c) => c.cardId === "xp_75");
    const xp200 = payload.cards.find((c) => c.cardId === "xp_200");

    expect(Date.parse(xp75.grantedAt)).toBeGreaterThan(rewardMs);
    expect(Date.parse(xp200.grantedAt)).toBeGreaterThan(Date.parse(xp75.grantedAt));
  });

  test("redeemGroup stamps unlocked XP cards strictly after the group reward history date", async () => {
    const batchUpdate = jest.fn();
    const batchCommit = jest.fn().mockResolvedValue(undefined);
    writeBatch.mockReturnValue({ update: batchUpdate, commit: batchCommit });

    const xpCards = [
      { id: "xp_50", title: "Math apprentice", category: "experience", points: 50 },
    ];
    const xpRewards = [{ id: "rew_1", title: "Team Reward", cost: 100, cardId: null, rewardScope: "group" }];
    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 80, xp: 10, cards: [], rewardsHistory: [] },
    ];

    const ok = await redeemGroup({
      db: {},
      classId: "class_1",
      rewardId: "rew_1",
      participants: [["stu_1", 50]],
      rewards: xpRewards,
      students,
      cards: xpCards,
      alertFn: jest.fn(),
      confirmFn: jest.fn().mockResolvedValue(true),
    });

    expect(ok).toBe(true);
    const [, payload] = batchUpdate.mock.calls[0];
    const rewardMs = Date.parse(payload.rewardsHistory[0].date);
    const xp50 = payload.cards.find((c) => c.cardId === "xp_50");

    expect(Date.parse(xp50.grantedAt)).toBeGreaterThan(rewardMs);
  });

  test("redeemIndividual blocks combo-locked reward and allows it once unlocked in current period", async () => {
    const reqCard = { id: "card_a", title: "Card A", category: "points", points: 2 };
    const comboRewardCard = {
      id: "rew_combo",
      title: "Secret Prize",
      category: "rewards",
      points: 10,
      combo: {
        isCombo: true,
        period: "week",
        repeatMode: "per_period",
        requirements: [{ cardId: "card_a", count: 2 }],
      },
    };
    const comboRewards = [{ id: "rew_combo", title: "Secret Prize", cost: 10, cardId: "rew_combo" }];
    const alertFn = jest.fn();
    const confirmFn = jest.fn().mockResolvedValue(true);

    // Blocked when comboClaims does not contain current period unlock
    const lockedStudent = {
      id: "stu_1",
      name: "Ana",
      currentPoints: 50,
      xp: 0,
      cards: [],
      rewardsHistory: [],
      comboClaims: {},
    };
    const blockedOk = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_combo",
      rewards: comboRewards,
      students: [lockedStudent],
      cards: [reqCard, comboRewardCard],
      alertFn,
      confirmFn,
    });
    expect(blockedOk).toBe(false);
    expect(updateDoc).not.toHaveBeenCalled();
    expect(alertFn).toHaveBeenCalledWith(
      'This reward is locked until its weekly combo "Secret Prize" is completed.'
    );

    // Allowed once combo is unlocked (via applyComboCardGrants / comboClaims in current week)
    const { getNaturalPeriodKey } = await import("./cardComboService");
    const periodKey = getNaturalPeriodKey("week", new Date());
    const unlockedStudent = {
      ...lockedStudent,
      comboClaims: {
        rew_combo: {
          everClaimed: true,
          lastPeriodKey: periodKey,
          periodKeys: [periodKey],
        },
      },
    };

    const allowedOk = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_combo",
      rewards: comboRewards,
      students: [unlockedStudent],
      cards: [reqCard, comboRewardCard],
      alertFn,
      confirmFn,
    });
    expect(allowedOk).toBe(true);
    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload.currentPoints).toBe(40);
  });

  test("redeemIndividual triggers extra combo when a reward card is a combo requirement and persists comboClaims", async () => {
    const reqRewardCard = { id: "rew_req", title: "Ticket", category: "rewards", points: 10 };
    const surpriseExtra = {
      id: "extra_surprise",
      title: "Hidden Gem",
      category: "extra",
      points: 0,
      combo: {
        isCombo: true,
        period: "week",
        repeatMode: "once",
        requirements: [{ cardId: "rew_req", count: 1 }],
      },
    };
    const testRewards = [{ id: "rew_req", title: "Ticket", cost: 10, cardId: "rew_req" }];
    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 30, xp: 0, cards: [], rewardsHistory: [], comboClaims: {} },
    ];
    const alertFn = jest.fn();

    const ok = await redeemIndividual({
      db: {},
      classId: "class_1",
      studentId: "stu_1",
      rewardId: "rew_req",
      rewards: testRewards,
      students,
      cards: [reqRewardCard, surpriseExtra],
      alertFn,
      confirmFn: jest.fn().mockResolvedValue(true),
    });

    expect(ok).toBe(true);
    const [, payload] = updateDoc.mock.calls[0];
    expect(payload.currentPoints).toBe(20); // extra combo awards 0 pts
    expect(payload.cards.some((c) => c.cardId === "extra_surprise")).toBe(true);
    expect(payload.comboClaims.extra_surprise).toBeDefined();
    expect(payload.comboClaims.extra_surprise.everClaimed).toBe(true);
  });

  test("redeemGroup blocks if any participant has not unlocked the combo reward", async () => {
    const batchUpdate = jest.fn();
    const batchCommit = jest.fn().mockResolvedValue(undefined);
    writeBatch.mockReturnValue({ update: batchUpdate, commit: batchCommit });

    const reqCard = { id: "card_a", title: "Card A", category: "points", points: 2 };
    const comboRewardCard = {
      id: "rew_combo",
      title: "Secret Prize",
      category: "rewards",
      points: 10,
      combo: {
        isCombo: true,
        period: "week",
        repeatMode: "once",
        requirements: [{ cardId: "card_a", count: 1 }],
      },
    };
    const comboRewards = [{ id: "rew_combo", title: "Secret Prize", cost: 10, cardId: "rew_combo", rewardScope: "group" }];
    const { getNaturalPeriodKey } = await import("./cardComboService");
    const periodKey = getNaturalPeriodKey("week", new Date());

    const students = [
      {
        id: "stu_1",
        name: "Ana",
        currentPoints: 20,
        xp: 0,
        cards: [],
        rewardsHistory: [],
        comboClaims: { rew_combo: { everClaimed: true, lastPeriodKey: periodKey } },
      },
      {
        id: "stu_2",
        name: "Luis",
        currentPoints: 20,
        xp: 0,
        cards: [],
        rewardsHistory: [],
        comboClaims: {},
      },
    ];
    const alertFn = jest.fn();

    const ok = await redeemGroup({
      db: {},
      classId: "class_1",
      rewardId: "rew_combo",
      participants: [
        ["stu_1", 5],
        ["stu_2", 5],
      ],
      rewards: comboRewards,
      students,
      cards: [reqCard, comboRewardCard],
      alertFn,
      confirmFn: jest.fn().mockResolvedValue(true),
    });

    expect(ok).toBe(false);
    expect(batchCommit).not.toHaveBeenCalled();
    expect(alertFn).toHaveBeenCalledWith(
      'Cannot redeem: Luis has not unlocked the combo reward "Secret Prize" for this period yet.'
    );
  });

  test("calculateGroupSharesTotal eliminates floating-point drift across decimal shares", () => {
    expect(calculateGroupSharesTotal({ s1: 0.1, s2: 0.2 })).toBe(0.3);
    expect(calculateGroupSharesTotal({ s1: 12.3, s2: 12.7, s3: 0.1, s4: 0.2 })).toBe(25.3);
    expect(calculateGroupSharesTotal({ s1: 33.33, s2: 33.33, s3: 33.34 })).toBe(100);
    expect(calculateGroupSharesTotal({ s1: 8.35, s2: 8.35, s3: 8.3 })).toBe(25);
    expect(calculateGroupSharesTotal({ s1: "", s2: null, s3: "4.15" })).toBe(4.15);
    expect(calculateGroupSharesTotal(null)).toBe(0);
  });

  test("redeemGroup stores rounded decimal shares and prevents float drift in XP and balances", async () => {
    const batchUpdate = jest.fn();
    const batchCommit = jest.fn().mockResolvedValue(undefined);
    writeBatch.mockReturnValue({ update: batchUpdate, commit: batchCommit });

    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 10.3, xp: 0.1, cards: [], rewardsHistory: [] },
      { id: "stu_2", name: "Luis", currentPoints: 15.6, xp: 0.2, cards: [], rewardsHistory: [] },
    ];

    const ok = await redeemGroup({
      db: {},
      classId: "class_1",
      rewardId: "rew_1",
      participants: [
        ["stu_1", 10.1 + 0.2],
        ["stu_2", 9.4 + 0.3],
      ],
      rewards,
      students,
      cards,
      alertFn: jest.fn(),
      confirmFn: jest.fn().mockResolvedValue(true),
    });

    expect(ok).toBe(true);
    expect(batchUpdate.mock.calls[0][1].currentPoints).toBe(0);
    expect(batchUpdate.mock.calls[1][1].currentPoints).toBe(5.9);
    expect(batchUpdate.mock.calls[0][1].rewardsHistory[0].contributors).toEqual([
      { name: "Ana", cost: 10.3 },
      { name: "Luis", cost: 9.7 },
    ]);
    expect(increment).toHaveBeenCalledWith(10.3);
    expect(increment).toHaveBeenCalledWith(9.7);
  });
});
