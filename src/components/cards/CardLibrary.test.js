import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_LIBRARY_TAB, getVisibleLibraryTabs } from "./CardLibrary";
import LibraryCardRow from "./LibraryCardRow";
import CardPreviewModal from "./CardPreviewModal";
import NoticeBoardPanel from "./NoticeBoardPanel";
import StudentHistoryModal from "../profile/StudentHistoryModal";
import FeedbackDialog from "../common/FeedbackDialog";
import CardCreateForm from "./CardCreateForm";
import CardEditModal from "./CardEditModal";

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
