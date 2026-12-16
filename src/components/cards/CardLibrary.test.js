import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { renderToStaticMarkup } from "react-dom/server";
import CardLibrary, { DEFAULT_LIBRARY_TAB, getVisibleLibraryTabs } from "./CardLibrary";
import LibraryCardRow from "./LibraryCardRow";
import CardPreviewModal from "./CardPreviewModal";
import NoticeBoardPanel from "./NoticeBoardPanel";
import StudentHistoryModal from "../profile/StudentHistoryModal";
import FeedbackDialog from "../common/FeedbackDialog";
import CardCreateForm from "./CardCreateForm";
import CardEditModal from "./CardEditModal";
import ProfileModal from "../profile/ProfileModal";
import { getNaturalPeriodKey } from "../../services/cardComboService";

describe("CardLibrary visible tabs", () => {
  test("defaults to notices (News) tab for all modes", () => {
    expect(DEFAULT_LIBRARY_TAB).toBe("notices");
    expect(getVisibleLibraryTabs("admin")).toContain(DEFAULT_LIBRARY_TAB);
    expect(getVisibleLibraryTabs("guest")).toContain(DEFAULT_LIBRARY_TAB);
  });

  test("includes extra tab for admin between experience and study", () => {
    expect(getVisibleLibraryTabs("admin")).toEqual([
      "points",
      "rewards",
      "experience",
      "extra",
      "study",
      "notices",
    ]);
  });

  test("hides extra tab for non-admin users", () => {
    expect(getVisibleLibraryTabs("guest")).toEqual([
      "points",
      "rewards",
      "experience",
      "study",
      "notices",
    ]);
    expect(getVisibleLibraryTabs(undefined)).not.toContain("extra");
  });
});

describe("Combo display in Points Library & CardPreviewModal", () => {
  const cardA = { id: "card_a", title: "Secret Card Alpha", category: "points", points: 2 };
  const cardB = { id: "card_b", title: "Secret Card Beta", category: "points", points: 3 };
  const comboCard = {
    id: "combo_1",
    title: "Weekly Trio",
    category: "points",
    points: 10,
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "per_period",
      requirements: [
        { cardId: "card_a", count: 1 },
        { cardId: "card_b", count: 3 },
      ],
    },
  };
  const cardsById = new Map([
    [cardA.id, cardA],
    [cardB.id, cardB],
    [comboCard.id, comboCard],
  ]);

  test("LibraryCardRow renders 'X cards combo' without listing required card names", () => {
    const html = renderToStaticMarkup(
      <LibraryCardRow
        c={comboCard}
        mode="guest"
        cardsById={cardsById}
        activeStudent={null}
      />
    );

    expect(html).toContain("4 cards combo");
    expect(html).not.toContain("Secret Card Alpha");
    expect(html).not.toContain("Secret Card Beta");
  });

  test("CardPreviewModal shows currentCount/requiredCount (e.g. 0/1, 3/3) instead of 'x required'", () => {
    const guestHtml = renderToStaticMarkup(
      <CardPreviewModal
        cardPreview={{ ...comboCard, isLibraryCard: true }}
        mode="guest"
        cardsById={cardsById}
        activeStudent={null}
      />
    );

    expect(guestHtml).toContain("Secret Card Alpha");
    expect(guestHtml).toContain("0/1");
    expect(guestHtml).toContain("0/3");
    expect(guestHtml).not.toContain("1 required");
    expect(guestHtml).not.toContain("3 required");

    const nowIso = new Date().toISOString();
    const studentHtml = renderToStaticMarkup(
      <CardPreviewModal
        cardPreview={{ ...comboCard, isLibraryCard: true }}
        mode="guest"
        cardsById={cardsById}
        activeStudent={{
          id: "stu_1",
          name: "Ana",
          cards: [
            { id: "o1", cardId: "card_b", grantedAt: nowIso },
            { id: "o2", cardId: "card_b", grantedAt: nowIso },
            { id: "o3", cardId: "card_b", grantedAt: nowIso },
          ],
        }}
      />
    );

    expect(studentHtml).toContain("0/1");
    expect(studentHtml).toContain("3/3");
  });
});

describe("Reward card optional message box UI and admin-only visibility", () => {
  test("CardCreateForm and CardEditModal render message box controls only for rewards cards", () => {
    const createPointsHtml = renderToStaticMarkup(
      <CardCreateForm defaultCategory="points" onCreate={() => {}} />
    );
    expect(createPointsHtml).not.toContain("Allow optional message box on redemption");

    const createRewardsHtml = renderToStaticMarkup(
      <CardCreateForm defaultCategory="rewards" onCreate={() => {}} />
    );
    expect(createRewardsHtml).toContain("Allow optional message box on redemption");

    const editRewardHtml = renderToStaticMarkup(
      <CardEditModal
        card={{
          id: "rew_1",
          title: "Seat Swap",
          category: "rewards",
          points: 10,
          allowRedeemMessage: true,
          redeemMessagePrompt: "Pick your seat",
        }}
        cards={[]}
        onClose={() => {}}
        onSave={() => {}}
      />
    );
    expect(editRewardHtml).toContain("Allow optional message box on redemption");
    expect(editRewardHtml).toContain("Pick your seat");
  });

  test("NoticeBoardPanel shows reward studentMessage only to admins", () => {
    const nowIso = new Date().toISOString();
    const students = [
      {
        id: "stu_1",
        name: "Ana",
        rewardsHistory: [
          {
            id: "r_1",
            type: "individual",
            title: "Seat Swap",
            cost: 10,
            date: nowIso,
            studentMessage: "Private window seat note",
          },
          {
            id: "r_grp",
            rewardId: "rew_song",
            type: "group",
            title: "Class Song",
            cost: 5,
            date: nowIso,
            contributors: [{ name: "Ana", cost: 5 }],
            studentMessage: "Group song choice",
          },
        ],
      },
    ];

    const adminHtml = renderToStaticMarkup(
      <NoticeBoardPanel mode="admin" students={students} cards={[]} rewards={[]} />
    );
    expect(adminHtml).toContain("Private window seat note");
    expect(adminHtml).toContain("Group song choice");

    const guestHtml = renderToStaticMarkup(
      <NoticeBoardPanel mode="guest" students={students} cards={[]} rewards={[]} />
    );
    expect(guestHtml).not.toContain("Private window seat note");
    expect(guestHtml).not.toContain("Group song choice");
  });

  test("NoticeBoardPanel renders 'New study post' with the study post title", () => {
    const html = renderToStaticMarkup(
      <NoticeBoardPanel
        mode="guest"
        students={[]}
        cards={[]}
        rewards={[]}
        studyPosts={[
          {
            id: "study_1",
            title: "Level Up: Logarithms",
            linkText: "Open",
            link: "4º ESO/logaritmosMYP5.html",
            createdAt: Date.now(),
          },
          {
            id: "study_no_ts",
            title: "Untimestamped Post",
            linkText: "Open",
            link: "https://example.com",
          },
        ]}
      />
    );
    expect(html).toContain("New study post");
    expect(html).toContain("Level Up: Logarithms");
    expect(html).not.toContain("Untimestamped Post");
  });

  test("NoticeBoardPanel shows 'Loading news...' and hides old study posts while loading is true", () => {
    const studyPosts = [
      {
        id: "study_old",
        title: "Old Study Topic",
        linkText: "Open",
        link: "https://example.com",
        createdAt: Date.now() - 86400000 * 30,
      },
    ];

    const loadingHtml = renderToStaticMarkup(
      <NoticeBoardPanel
        mode="guest"
        loading={true}
        students={[]}
        cards={[]}
        rewards={[]}
        studyPosts={studyPosts}
      />
    );
    expect(loadingHtml).toContain("Loading news...");
    expect(loadingHtml).not.toContain("New study post");
    expect(loadingHtml).not.toContain("Old Study Topic");

    const libraryLoadingHtml = renderToStaticMarkup(
      <CardLibrary
        mode="guest"
        cards={[]}
        rewards={[]}
        students={[]}
        studyPosts={studyPosts}
        loadingStudents={true}
        loadingCards={false}
        loadingRewards={false}
      />
    );
    expect(libraryLoadingHtml).toContain("Loading news...");
    expect(libraryLoadingHtml).not.toContain("Old Study Topic");
  });

  test("StudentHistoryModal shows reward studentMessage only to admins", () => {
    const nowIso = new Date().toISOString();
    const student = {
      id: "stu_1",
      name: "Ana",
      currentPoints: 20,
      xp: 10,
      cards: [],
      rewardsHistory: [
        {
          id: "r_1",
          type: "individual",
          title: "Seat Swap",
          cost: 10,
          date: nowIso,
          studentMessage: "Secret seat preference",
        },
      ],
    };

    const adminHtml = renderToStaticMarkup(
      <StudentHistoryModal mode="admin" student={student} onClose={() => {}} />
    );
    expect(adminHtml).toContain("Secret seat preference");

    const guestHtml = renderToStaticMarkup(
      <StudentHistoryModal mode="guest" student={student} onClose={() => {}} />
    );
    expect(guestHtml).not.toContain("Secret seat preference");
  });

  test("FeedbackDialog renders prompt and optional textarea when confirmation.allowMessage is true", () => {
    const htmlWithMsg = renderToStaticMarkup(
      <FeedbackDialog
        confirmation={{
          title: 'Redeem "Seat Swap"',
          message: 'Redeem "Seat Swap" for 10 points?',
          allowMessage: true,
          messagePrompt: "Which seat do you prefer?",
          messageMaxLength: 300,
        }}
        onDismissNotice={() => {}}
        onResolveConfirmation={() => {}}
        onDismissLevelUp={() => {}}
      />
    );
    expect(htmlWithMsg).toContain("Which seat do you prefer?");
    expect(htmlWithMsg).toContain("(Optional)");
    expect(htmlWithMsg).toContain("<textarea");

    const htmlPlain = renderToStaticMarkup(
      <FeedbackDialog
        confirmation={{ message: "Delete this card?" }}
        onDismissNotice={() => {}}
        onResolveConfirmation={() => {}}
        onDismissLevelUp={() => {}}
      />
    );
    expect(htmlPlain).not.toContain("<textarea");
  });
});

describe("Rewards & Extra temporal combos UI", () => {
  const baseCard = { id: "c_base", title: "Base Card", category: "points", points: 2 };
  const rewardReq = { id: "c_rew_req", title: "Shop Ticket", category: "rewards", points: 10 };
  const rewardCombo = {
    id: "c_rew_combo",
    title: "Combo Reward",
    category: "rewards",
    points: 15,
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "per_period",
      requirements: [{ cardId: "c_rew_req", count: 1 }],
    },
  };
  const extraCombo = {
    id: "c_extra_combo",
    title: "Hidden Extra",
    category: "extra",
    points: 0,
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "once",
      requirements: [{ cardId: "c_base", count: 1 }],
    },
  };

  test("CardCreateForm and CardEditModal allow temporal combos on rewards/extra and allow rewards as required cards", () => {
    const createRewardHtml = renderToStaticMarkup(
      <CardCreateForm
        defaultCategory="rewards"
        cards={[baseCard, rewardReq]}
        onCreate={() => {}}
      />
    );
    expect(createRewardHtml).toContain("Is this a temporal combo unlock?");

    const createExtraHtml = renderToStaticMarkup(
      <CardCreateForm
        defaultCategory="extra"
        cards={[baseCard, rewardReq]}
        onCreate={() => {}}
      />
    );
    expect(createExtraHtml).toContain("Is this a surprise temporal combo card?");

    const createXpHtml = renderToStaticMarkup(
      <CardCreateForm
        defaultCategory="experience"
        cards={[baseCard, rewardReq]}
        onCreate={() => {}}
      />
    );
    expect(createXpHtml).not.toContain("temporal combo");

    const editRewardComboHtml = renderToStaticMarkup(
      <CardEditModal
        card={rewardCombo}
        cards={[baseCard, rewardReq, rewardCombo]}
        onClose={() => {}}
        onSave={() => {}}
      />
    );
    expect(editRewardComboHtml).toContain("Shop Ticket (reward · 10 pts)");
    expect(editRewardComboHtml).toContain("Unlocks this reward in the shop during the period");
  });

  test("StudentHistoryModal displays ⏱️ Combo without +0 pts for zero-point extra combos", () => {
    const nowIso = new Date().toISOString();
    const student = {
      id: "stu_1",
      name: "Ana",
      currentPoints: 10,
      xp: 0,
      cards: [
        {
          id: "owned_extra",
          cardId: "c_extra_combo",
          title: "Hidden Extra",
          grantedAt: nowIso,
          pointsGranted: 0,
          autoFrom: { type: "combo", comboCardId: "c_extra_combo", period: "week", periodKey: "W:2026-12-14" },
        },
      ],
      rewardsHistory: [],
    };

    const html = renderToStaticMarkup(
      <StudentHistoryModal
        mode="guest"
        student={student}
        allCards={[extraCombo]}
        onClose={() => {}}
      />
    );

    expect(html).toContain("Hidden Extra");
    expect(html).toContain("⏱️ Combo");
    expect(html).not.toContain("+0 pts");
  });

  test("ProfileModal shows rewards combos in Cartas especiales, hides extra combos, and locks/unlocks reward in Rewards tab", async () => {
    const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const allCards = [baseCard, rewardReq, rewardCombo, extraCombo];
    const rewards = [
      { id: rewardCombo.id, title: rewardCombo.title, cost: 15, cardId: rewardCombo.id },
    ];
    const baseStudent = {
      id: "stu_1",
      name: "Ana",
      currentPoints: 30,
      xp: 0,
      cards: [],
      rewardsHistory: [],
      comboClaims: {},
    };

    try {
      await act(async () => {
        root.render(
          <ProfileModal
            mode="guest"
            student={baseStudent}
            allCards={allCards}
            rewards={rewards}
            onClose={() => {}}
            onRedeemReward={jest.fn()}
          />
        );
      });

      const specialBtn = Array.from(container.querySelectorAll("button")).find((b) =>
        b.textContent.includes("Cartas especiales")
      );
      expect(specialBtn).toBeTruthy();

      await act(async () => {
        specialBtn.click();
      });

      expect(container.textContent).toContain("Combo Reward");
      expect(container.textContent).toContain("🎁 Unlocks reward (15 pts)");
      expect(container.textContent).not.toContain("Hidden Extra");
      expect(container.textContent).not.toContain("+0 pts");

      const rewardsBtn = Array.from(container.querySelectorAll("button")).find((b) =>
        b.textContent.includes("Rewards")
      );
      await act(async () => {
        rewardsBtn.click();
      });

      expect(container.textContent).toContain("Locked · Complete weekly combo");

      const periodKey = getNaturalPeriodKey("week", new Date());
      const unlockedStudent = {
        ...baseStudent,
        comboClaims: {
          [rewardCombo.id]: { everClaimed: true, lastPeriodKey: periodKey, periodKeys: [periodKey] },
        },
      };
      const onRedeem = jest.fn();

      await act(async () => {
        root.render(
          <ProfileModal
            mode="guest"
            student={unlockedStudent}
            allCards={allCards}
            rewards={rewards}
            onClose={() => {}}
            onRedeemReward={onRedeem}
          />
        );
      });

      expect(container.textContent).toContain("Unlocked via combo");
      const redeemBtn = Array.from(container.querySelectorAll("button")).find((b) =>
        b.textContent.includes("Redeem for 15 pts")
      );
      expect(redeemBtn).toBeTruthy();
      expect(redeemBtn.disabled).toBe(false);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    }
  });
});
