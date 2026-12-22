import React, { act } from "react";
import { createRoot } from "react-dom/client";
import CardLibrary from "./CardLibrary";

const CURRENT_PERIOD_KEY = (() => {
  const now = new Date();
  const daysSinceMonday = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMonday);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, "0");
  const d = String(monday.getDate()).padStart(2, "0");
  return `W:${y}-${m}-${d}`;
})();

const FLAG_CONFIG = {
  optionA: "Pokemon",
  optionB: "Sports",
};

const BASE_CARDS = [
  {
    id: "pt_normal",
    title: "Quick Spark",
    description: "Earn 2 bonus points",
    points: 2,
    imageURL: "https://cdn.example/pt-a-open.png",
    lockedImageURL: "https://cdn.example/pt-a-lock.png",
    imageURL_B: "https://cdn.example/pt-b-open.png",
    lockedImageURL_B: "https://cdn.example/pt-b-lock.png",
    customMeta: { pack: "core" },
  },
  {
    id: "pt_ordered_2",
    title: "Second Spark",
    category: "points",
    description: "Comes after Quick Spark",
    points: 4,
    imageURL: "https://cdn.example/pt2-a-open.png",
    lockedImageURL: "https://cdn.example/pt2-a-lock.png",
  },
  {
    id: "rew_normal",
    title: "Seat Swap",
    category: "rewards",
    description: "Pick another desk",
    points: 10,
    imageURL: "https://cdn.example/rew-a-open.png",
    lockedImageURL: "https://cdn.example/rew-a-lock.png",
    imageURL_B: "https://cdn.example/rew-b-open.png",
    lockedImageURL_B: "https://cdn.example/rew-b-lock.png",
  },
  {
    id: "xp_normal",
    title: "Lab Explorer",
    category: "experience",
    description: "Completed bonus lab",
    points: 25,
    multiplierBonus: 0.5,
    imageURL: "https://cdn.example/xp-a-open.png",
    lockedImageURL: "https://cdn.example/xp-a-lock.png",
    imageURL_B: "https://cdn.example/xp-b-open.png",
    lockedImageURL_B: "https://cdn.example/xp-b-lock.png",
  },
  {
    id: "extra_normal",
    title: "Catalyst Gem",
    category: "extra",
    description: "Evolves eligible cards",
    points: 0,
    imageURL: "https://cdn.example/extra-a-open.png",
    lockedImageURL: "https://cdn.example/extra-a-lock.png",
    imageURL_B: "https://cdn.example/extra-b-open.png",
    lockedImageURL_B: "https://cdn.example/extra-b-lock.png",
  },
  {
    id: "evo_card",
    title: "Mega Spark",
    category: "points",
    description: "Unlocked evolution form",
    points: 8,
    imageURL: "https://cdn.example/evo-a-open.png",
    lockedImageURL: "https://cdn.example/evo-a-lock.png",
    imageURL_B: "https://cdn.example/evo-b-open.png",
    lockedImageURL_B: "https://cdn.example/evo-b-lock.png",
    evolution: {
      isEvolution: true,
      baseCardId: "pt_normal",
      requiredCopies: 2,
      catalystCardId: "extra_normal",
    },
  },
  {
    id: "combo_pt",
    title: "Weekly Pair",
    category: "points",
    description: "Complete pair in one week",
    points: 12,
    imageURL: "https://cdn.example/combo-pt-a-open.png",
    lockedImageURL: "https://cdn.example/combo-pt-a-lock.png",
    imageURL_B: "https://cdn.example/combo-pt-b-open.png",
    lockedImageURL_B: "https://cdn.example/combo-pt-b-lock.png",
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "per_period",
      requirements: [{ cardId: "pt_normal", count: 1 }],
    },
  },
  {
    id: "combo_rew",
    title: "VIP Pass",
    category: "rewards",
    description: "Unlocked by weekly combo",
    points: 15,
    imageURL: "https://cdn.example/combo-rew-a-open.png",
    lockedImageURL: "https://cdn.example/combo-rew-a-lock.png",
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "per_period",
      requirements: [{ cardId: "pt_normal", count: 1 }],
    },
  },
  {
    id: "combo_extra",
    title: "Secret Sticker",
    category: "extra",
    description: "Surprise extra combo",
    points: 0,
    imageURL: "https://cdn.example/combo-extra-a-open.png",
    lockedImageURL: "https://cdn.example/combo-extra-a-lock.png",
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "once",
      requirements: [{ cardId: "pt_normal", count: 1 }],
    },
  },
  {
    id: "evo_combo_both",
    title: "Mythic Combo",
    category: "points",
    description: "Both evolution and combo",
    points: 20,
    imageURL: "https://cdn.example/both-a-open.png",
    lockedImageURL: "https://cdn.example/both-a-lock.png",
    evolution: {
      isEvolution: true,
      baseCardId: "pt_normal",
      requiredCopies: 1,
    },
    combo: {
      isCombo: true,
      period: "week",
      repeatMode: "once",
      requirements: [{ cardId: "pt_normal", count: 1 }],
    },
  },
  {
    id: "fallback_locked_only_a",
    title: "No B Locked",
    category: "points",
    description: "Missing lockedImageURL_B",
    points: 1,
    imageURL: "https://cdn.example/f1-a-open.png",
    lockedImageURL: "https://cdn.example/f1-a-lock.png",
  },
  {
    id: "fallback_open_only_a",
    title: "No Locked Or B",
    category: "points",
    description: "Only imageURL present",
    points: 1,
    imageURL: "https://cdn.example/f2-a-open.png",
  },
  {
    id: "fallback_extra_no_b",
    title: "Extra No B",
    category: "extra",
    description: "Missing imageURL_B",
    points: 0,
    imageURL: "https://cdn.example/f3-a-open.png",
  },
  {
    id: "fallback_no_images",
    title: "Blank Card",
    category: "points",
    description: "No image URLs at all",
    points: 3,
  },
];

const BASE_REWARDS = [
  { id: "rew_matched", title: "Matched Reward", cost: 10, cardId: "rew_normal" },
  { id: "rew_orphan", title: "Old Pizza Coupon", cost: 30, cardId: "deleted_card_id" },
  { id: "rew_no_card", title: "No Link Reward", cost: 5 },
  { id: "rew_linked_points", title: "Points-Linked Legacy", cost: 8, cardId: "pt_normal" },
];

function makeCallbacks() {
  return {
    onChangeViewFlag: jest.fn(),
    onCreateCard: jest.fn(),
    onPreviewCard: jest.fn(),
    onOpenBulkGive: jest.fn(),
    onEditCard: jest.fn(),
    onDeleteCard: jest.fn(),
    onDeleteReward: jest.fn(),
    onValidationError: jest.fn(),
    onSetDefaultCatalyst: jest.fn(),
    onDropCatalyst: jest.fn(),
    onEvolve: jest.fn(),
    onSaveNewsMessages: jest.fn(),
    onSaveStudyPosts: jest.fn(),
    confirmFn: jest.fn(),
  };
}

function createHarness() {
  const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  const render = async (props, wrapperKey = "class_a") => {
    const callbacks = props.callbacks || makeCallbacks();
    await act(async () => {
      root.render(
        <CardLibrary
          key={wrapperKey}
          mode={props.mode ?? "admin"}
          cards={props.cards ?? BASE_CARDS}
          students={props.students ?? []}
          rewards={props.rewards ?? BASE_REWARDS}
          newsMessages={props.newsMessages ?? []}
          studyPosts={props.studyPosts ?? []}
          loadingStudents={props.loadingStudents ?? false}
          loadingCards={props.loadingCards ?? false}
          loadingRewards={props.loadingRewards ?? false}
          streakConfigs={props.streakConfigs ?? []}
          flagConfig={props.flagConfig}
          viewFlag={props.viewFlag}
          activeStudent={props.activeStudent}
          defaultCatalystCardId={props.defaultCatalystCardId ?? ""}
          onChangeViewFlag={callbacks.onChangeViewFlag}
          onCreateCard={callbacks.onCreateCard}
          onPreviewCard={callbacks.onPreviewCard}
          onOpenBulkGive={callbacks.onOpenBulkGive}
          onEditCard={callbacks.onEditCard}
          onDeleteCard={callbacks.onDeleteCard}
          onDeleteReward={callbacks.onDeleteReward}
          onValidationError={callbacks.onValidationError}
          onSetDefaultCatalyst={callbacks.onSetDefaultCatalyst}
          onDropCatalyst={callbacks.onDropCatalyst}
          onEvolve={callbacks.onEvolve}
          onSaveNewsMessages={callbacks.onSaveNewsMessages}
          onSaveStudyPosts={callbacks.onSaveStudyPosts}
          confirmFn={callbacks.confirmFn}
        />
      );
    });
    return callbacks;
  };

  const cleanup = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  };

  const clickButton = async (label) => {
    const btn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === label
    );
    expect(btn).toBeTruthy();
    await act(async () => {
      btn.click();
    });
    return btn;
  };

  const getTabLabels = () => {
    const allButtons = Array.from(container.querySelectorAll("button")).map((b) =>
      b.textContent.trim()
    );
    return allButtons.filter((label) =>
      ["Points", "Rewards", "Experience", "Extra", "Study", "News"].includes(label)
    );
  };

  const clickCardThumbnail = async (cardTitle) => {
    const img = container.querySelector(`img[alt="${cardTitle}"]`);
    const target = img
      ? img.parentElement
      : Array.from(container.querySelectorAll('div[title="Click to preview card"]')).find((el) =>
          el.textContent.includes(cardTitle)
        );
    expect(target).toBeTruthy();
    await act(async () => {
      target.click();
    });
    return img;
  };

  const getCardRowByTitle = (cardTitle) => {
    const thumb = Array.from(
      container.querySelectorAll('div[title="Click to preview card"]')
    ).find((el) => {
      const img = el.querySelector("img");
      return img ? img.getAttribute("alt") === cardTitle : el.textContent.includes(cardTitle);
    });
    expect(thumb).toBeTruthy();
    return thumb.parentElement;
  };

  return { container, render, cleanup, clickButton, getTabLabels, clickCardThumbnail, getCardRowByTitle };
}

describe("CardLibrary / LibrarySection characterization", () => {
  test("renders normal points (including omitted category default), rewards, and experience cards with locked preview payloads preserving all card data and order", async () => {
    const h = createHarness();
    try {
      const originalPointsCard = { ...BASE_CARDS[0], customMeta: { pack: "core" } };
      const callbacks = await h.render({ mode: "admin", activeStudent: null });

      // Points tab: omitted category defaults to points and preserves order
      await h.clickButton("Points");
      const pointTitles = Array.from(
        h.container.querySelectorAll('div[title="Click to preview card"] img')
      ).map((img) => img.getAttribute("alt"));
      expect(pointTitles.slice(0, 2)).toEqual(["Quick Spark", "Second Spark"]);

      const ptImg = await h.clickCardThumbnail("Quick Spark");
      expect(ptImg.getAttribute("src")).toBe("https://cdn.example/pt-a-lock.png");
      expect(callbacks.onPreviewCard).toHaveBeenCalledTimes(1);
      expect(callbacks.onPreviewCard).toHaveBeenCalledWith({
        ...originalPointsCard,
        imageURL: "https://cdn.example/pt-a-lock.png",
        isLibraryCard: true,
      });
      // Original card object must not be mutated
      expect(BASE_CARDS[0].imageURL).toBe("https://cdn.example/pt-a-open.png");
      expect(BASE_CARDS[0].isLibraryCard).toBeUndefined();

      // Rewards tab
      callbacks.onPreviewCard.mockClear();
      await h.clickButton("Rewards");
      const rewImg = await h.clickCardThumbnail("Seat Swap");
      expect(rewImg.getAttribute("src")).toBe("https://cdn.example/rew-a-lock.png");
      expect(callbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[2],
        imageURL: "https://cdn.example/rew-a-lock.png",
        isLibraryCard: true,
      });

      // Experience tab
      callbacks.onPreviewCard.mockClear();
      await h.clickButton("Experience");
      const xpImg = await h.clickCardThumbnail("Lab Explorer");
      expect(xpImg.getAttribute("src")).toBe("https://cdn.example/xp-a-lock.png");
      expect(h.container.textContent).toContain("25 XP");
      expect(h.container.textContent).toContain("+0.5x points");
      expect(callbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[3],
        imageURL: "https://cdn.example/xp-a-lock.png",
        isLibraryCard: true,
      });
    } finally {
      await h.cleanup();
    }
  });

  test("renders extra cards unlocked (including surprise extra combo) and hides Extra tab from guests", async () => {
    const h = createHarness();
    try {
      const callbacks = await h.render({ mode: "admin", activeStudent: null });
      await h.clickButton("Extra");

      const extraImg = await h.clickCardThumbnail("Catalyst Gem");
      expect(extraImg.getAttribute("src")).toBe("https://cdn.example/extra-a-open.png");
      expect(callbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[4],
        imageURL: "https://cdn.example/extra-a-open.png",
        isLibraryCard: true,
      });

      callbacks.onPreviewCard.mockClear();
      const extraComboImg = await h.clickCardThumbnail("Secret Sticker");
      expect(extraComboImg.getAttribute("src")).toBe("https://cdn.example/combo-extra-a-open.png");
      expect(callbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[8],
        imageURL: "https://cdn.example/combo-extra-a-open.png",
        isLibraryCard: true,
      });
    } finally {
      await h.cleanup();
    }
  });

  test("handles locked and unlocked evolution cards with missing and present activeStudent, plus evolve callback", async () => {
    const h = createHarness();
    try {
      // Missing activeStudent in guest mode -> locked with lock overlay and grayscale
      const guestMissing = await h.render({ mode: "guest", activeStudent: null });
      await h.clickButton("Points");
      const lockedGuestRow = h.getCardRowByTitle("Mega Spark");
      expect(lockedGuestRow.textContent).toContain("🔒");
      expect(lockedGuestRow.querySelector("img").style.filter).toBe("grayscale(0.6)");
      expect(lockedGuestRow.textContent).toContain("Owned: 0/2");
      await h.clickCardThumbnail("Mega Spark");
      expect(guestMissing.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[5],
        imageURL: "https://cdn.example/evo-a-lock.png",
        isLibraryCard: true,
      });

      // Eligible but not yet unlocked student in admin mode -> locked image without overlay, Evolve! button active
      const eligibleStudent = {
        id: "stu_1",
        name: "Ana",
        cards: [
          { id: "o1", cardId: "pt_normal" },
          { id: "o2", cardId: "pt_normal" },
          { id: "cat1", cardId: "extra_normal" },
        ],
        unlockedEvolutionIds: [],
      };
      const eligibleCallbacks = await h.render({ mode: "admin", activeStudent: eligibleStudent });
      const adminLockedRow = h.getCardRowByTitle("Mega Spark");
      expect(adminLockedRow.textContent).not.toContain("🔒");
      expect(adminLockedRow.querySelector("img").style.filter).toBe("none");
      expect(adminLockedRow.textContent).toContain("Owned: 2/2");

      const evolveBtn = Array.from(adminLockedRow.querySelectorAll("button")).find((b) =>
        b.textContent.includes("Evolve!")
      );
      expect(evolveBtn).toBeTruthy();
      await act(async () => {
        evolveBtn.click();
      });
      expect(eligibleCallbacks.onEvolve).toHaveBeenCalledTimes(1);
      expect(eligibleCallbacks.onEvolve).toHaveBeenCalledWith(BASE_CARDS[5]);

      await h.clickCardThumbnail("Mega Spark");
      expect(eligibleCallbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[5],
        imageURL: "https://cdn.example/evo-a-lock.png",
        isLibraryCard: true,
      });

      // Unlocked student in guest mode -> unlocked image, no lock overlay
      const unlockedStudent = {
        ...eligibleStudent,
        unlockedEvolutionIds: ["evo_card"],
      };
      const unlockedCallbacks = await h.render({ mode: "guest", activeStudent: unlockedStudent });
      const unlockedRow = h.getCardRowByTitle("Mega Spark");
      expect(unlockedRow.textContent).toContain("Evolution unlocked");
      expect(unlockedRow.textContent).not.toContain("🔒");
      const unlockedImg = await h.clickCardThumbnail("Mega Spark");
      expect(unlockedImg.getAttribute("src")).toBe("https://cdn.example/evo-a-open.png");
      expect(unlockedCallbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[5],
        imageURL: "https://cdn.example/evo-a-open.png",
        isLibraryCard: true,
      });
    } finally {
      await h.cleanup();
    }
  });

  test("handles unclaimed and claimed combos (points and rewards), missing activeStudent, and evo+combo precedence", async () => {
    const h = createHarness();
    try {
      // Missing activeStudent -> unclaimed (locked)
      const missingCallbacks = await h.render({ mode: "guest", activeStudent: null });
      await h.clickButton("Points");
      const lockedComboImg = await h.clickCardThumbnail("Weekly Pair");
      expect(lockedComboImg.getAttribute("src")).toBe("https://cdn.example/combo-pt-a-lock.png");
      expect(missingCallbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[6],
        imageURL: "https://cdn.example/combo-pt-a-lock.png",
        isLibraryCard: true,
      });

      // Student with claimed combos, but evo_combo_both is NOT evolution-unlocked -> evolution lock wins
      const studentWithClaims = {
        id: "stu_2",
        name: "Leo",
        cards: [],
        unlockedEvolutionIds: [],
        comboClaims: {
          combo_pt: { everClaimed: true, lastPeriodKey: CURRENT_PERIOD_KEY, periodKeys: [CURRENT_PERIOD_KEY] },
          combo_rew: { everClaimed: true, lastPeriodKey: CURRENT_PERIOD_KEY, periodKeys: [CURRENT_PERIOD_KEY] },
          evo_combo_both: { everClaimed: true, lastPeriodKey: CURRENT_PERIOD_KEY, periodKeys: [CURRENT_PERIOD_KEY] },
        },
      };
      const claimedCallbacks = await h.render({ mode: "guest", activeStudent: studentWithClaims });
      const openComboImg = await h.clickCardThumbnail("Weekly Pair");
      expect(openComboImg.getAttribute("src")).toBe("https://cdn.example/combo-pt-a-open.png");
      expect(claimedCallbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[6],
        imageURL: "https://cdn.example/combo-pt-a-open.png",
        isLibraryCard: true,
      });

      claimedCallbacks.onPreviewCard.mockClear();
      const bothLockedImg = await h.clickCardThumbnail("Mythic Combo");
      expect(bothLockedImg.getAttribute("src")).toBe("https://cdn.example/both-a-lock.png");
      expect(claimedCallbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[9],
        imageURL: "https://cdn.example/both-a-lock.png",
        isLibraryCard: true,
      });

      // Claimed reward combo in Rewards tab -> unlocked image
      claimedCallbacks.onPreviewCard.mockClear();
      await h.clickButton("Rewards");
      const openRewComboImg = await h.clickCardThumbnail("VIP Pass");
      expect(openRewComboImg.getAttribute("src")).toBe("https://cdn.example/combo-rew-a-open.png");
      expect(claimedCallbacks.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[7],
        imageURL: "https://cdn.example/combo-rew-a-open.png",
        isLibraryCard: true,
      });
    } finally {
      await h.cleanup();
    }
  });

  test("applies A/B flags when flagConfig is present and forces A when flagConfig is absent", async () => {
    const h = createHarness();
    try {
      // flagConfig present + viewFlag A
      const callbacksA = await h.render({
        mode: "admin",
        flagConfig: FLAG_CONFIG,
        viewFlag: "A",
      });
      expect(h.container.querySelector('[aria-label="Library and background option"]')).toBeTruthy();
      const btnA = await h.clickButton("Pokemon");
      expect(btnA.getAttribute("aria-pressed")).toBe("true");
      await h.clickButton("Sports");
      expect(callbacksA.onChangeViewFlag).toHaveBeenCalledWith("B");

      await h.clickButton("Points");
      await h.clickCardThumbnail("Quick Spark");
      expect(callbacksA.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[0],
        imageURL: "https://cdn.example/pt-a-lock.png",
        isLibraryCard: true,
      });

      // flagConfig present + viewFlag B
      const callbacksB = await h.render({
        mode: "admin",
        flagConfig: FLAG_CONFIG,
        viewFlag: "B",
      });
      const ptImgB = await h.clickCardThumbnail("Quick Spark");
      expect(ptImgB.getAttribute("src")).toBe("https://cdn.example/pt-b-lock.png");
      expect(callbacksB.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[0],
        imageURL: "https://cdn.example/pt-b-lock.png",
        isLibraryCard: true,
      });

      callbacksB.onPreviewCard.mockClear();
      await h.clickButton("Extra");
      const extraImgB = await h.clickCardThumbnail("Catalyst Gem");
      expect(extraImgB.getAttribute("src")).toBe("https://cdn.example/extra-b-open.png");
      expect(callbacksB.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[4],
        imageURL: "https://cdn.example/extra-b-open.png",
        isLibraryCard: true,
      });

      // flagConfig absent even if viewFlag === "B" -> toggle hidden and image falls back to A
      const callbacksNoFlag = await h.render({
        mode: "admin",
        flagConfig: undefined,
        viewFlag: "B",
      });
      expect(h.container.querySelector('[aria-label="Library and background option"]')).toBeNull();
      await h.clickButton("Points");
      const ptImgForcedA = await h.clickCardThumbnail("Quick Spark");
      expect(ptImgForcedA.getAttribute("src")).toBe("https://cdn.example/pt-a-lock.png");
      expect(callbacksNoFlag.onPreviewCard).toHaveBeenCalledWith({
        ...BASE_CARDS[0],
        imageURL: "https://cdn.example/pt-a-lock.png",
        isLibraryCard: true,
      });
    } finally {
      await h.cleanup();
    }
  });

  test("falls back cleanly when B images, locked images, or all images are missing", async () => {
    const h = createHarness();
    try {
      const callbacks = await h.render({
        mode: "admin",
        flagConfig: FLAG_CONFIG,
        viewFlag: "B",
      });
      await h.clickButton("Points");

      // Missing lockedImageURL_B -> lockedImageURL
      const f1Img = await h.clickCardThumbnail("No B Locked");
      expect(f1Img.getAttribute("src")).toBe("https://cdn.example/f1-a-lock.png");
      expect(callbacks.onPreviewCard).toHaveBeenLastCalledWith({
        ...BASE_CARDS[10],
        imageURL: "https://cdn.example/f1-a-lock.png",
        isLibraryCard: true,
      });

      // Missing lockedImageURL_B and lockedImageURL -> imageURL
      const f2Img = await h.clickCardThumbnail("No Locked Or B");
      expect(f2Img.getAttribute("src")).toBe("https://cdn.example/f2-a-open.png");
      expect(callbacks.onPreviewCard).toHaveBeenLastCalledWith({
        ...BASE_CARDS[11],
        imageURL: "https://cdn.example/f2-a-open.png",
        isLibraryCard: true,
      });

      // Missing all images -> text fallback and empty imageURL in preview payload
      const blankImg = await h.clickCardThumbnail("Blank Card");
      expect(blankImg).toBeNull();
      expect(callbacks.onPreviewCard).toHaveBeenLastCalledWith({
        ...BASE_CARDS[13],
        imageURL: "",
        isLibraryCard: true,
      });

      // Extra card missing imageURL_B -> imageURL
      await h.clickButton("Extra");
      const f3Img = await h.clickCardThumbnail("Extra No B");
      expect(f3Img.getAttribute("src")).toBe("https://cdn.example/f3-a-open.png");
      expect(callbacks.onPreviewCard).toHaveBeenLastCalledWith({
        ...BASE_CARDS[12],
        imageURL: "https://cdn.example/f3-a-open.png",
        isLibraryCard: true,
      });
    } finally {
      await h.cleanup();
    }
  });

  test("shows unmatched legacy rewards with correct visibility, linked metadata, loading state, and admin delete action", async () => {
    const h = createHarness();
    try {
      // Loading state hides legacy rewards and shows loading text
      await h.render({ mode: "admin", loadingCards: true, loadingRewards: true });
      await h.clickButton("Rewards");
      expect(h.container.textContent).toContain("Loading cards...");
      expect(h.container.textContent).not.toContain("Legacy shop rewards");

      // Admin sees unmatched legacy rewards (orphan, no cardId, non-rewards cardId), not matched reward
      const adminCallbacks = await h.render({ mode: "admin", loadingCards: false, loadingRewards: false });
      expect(h.container.textContent).toContain("Legacy shop rewards");
      expect(h.container.textContent).toContain("Old Pizza Coupon");
      expect(h.container.textContent).toContain("No Link Reward");
      expect(h.container.textContent).toContain("Points-Linked Legacy");
      expect(h.container.textContent).toContain("Linked card: Quick Spark");
      expect(h.container.textContent).not.toContain("Matched Reward");

      const deleteButtons = Array.from(h.container.querySelectorAll("button")).filter(
        (b) => b.textContent.trim() === "Delete reward"
      );
      expect(deleteButtons).toHaveLength(3);
      await act(async () => {
        deleteButtons[0].click();
      });
      expect(adminCallbacks.onDeleteReward).toHaveBeenCalledWith("rew_orphan");

      // Guest sees legacy rewards info but no Delete reward button
      await h.render({ mode: "guest", loadingCards: false, loadingRewards: false });
      expect(h.container.textContent).toContain("Legacy shop rewards");
      expect(h.container.textContent).toContain("Old Pizza Coupon");
      expect(
        Array.from(h.container.querySelectorAll("button")).filter(
          (b) => b.textContent.trim() === "Delete reward"
        )
      ).toHaveLength(0);
    } finally {
      await h.cleanup();
    }
  });

  test("enforces admin vs guest tabs and row actions, and resets extra tab when mode switches to guest", async () => {
    const h = createHarness();
    try {
      const adminCallbacks = await h.render({ mode: "admin" });
      expect(h.getTabLabels()).toEqual(["Points", "Rewards", "Experience", "Extra", "Study", "News"]);
      expect(h.container.textContent).toContain("+ Create");
      expect(h.container.textContent).toContain("Universal catalyst:");

      await h.clickButton("Points");
      const ptRow = h.getCardRowByTitle("Quick Spark");
      const rowButtons = Array.from(ptRow.querySelectorAll("button"));
      expect(rowButtons.map((b) => b.textContent.trim())).toEqual(["Give card", "Edit", "Delete"]);

      await act(async () => {
        rowButtons[0].click();
        rowButtons[1].click();
        rowButtons[2].click();
      });
      expect(adminCallbacks.onOpenBulkGive).toHaveBeenCalledWith(BASE_CARDS[0]);
      expect(adminCallbacks.onEditCard).toHaveBeenCalledWith(BASE_CARDS[0]);
      expect(adminCallbacks.onDeleteCard).toHaveBeenCalledWith("pt_normal");

      // Rewards tab hides Give card
      await h.clickButton("Rewards");
      const rewRow = h.getCardRowByTitle("Seat Swap");
      expect(Array.from(rewRow.querySelectorAll("button")).map((b) => b.textContent.trim())).toEqual([
        "Edit",
        "Delete",
      ]);

      // Switch to Extra as admin, then downgrade to guest -> resets to News
      await h.clickButton("Extra");
      expect(h.container.textContent).toContain("Catalyst Gem");

      await h.render({
        mode: "guest",
        newsMessages: [{ id: "n1", text: "Welcome guests!", createdAt: Date.now() }],
      });
      expect(h.getTabLabels()).toEqual(["Points", "Rewards", "Experience", "Study", "News"]);
      expect(h.container.textContent).not.toContain("+ Create");
      expect(h.container.textContent).not.toContain("Universal catalyst:");
      expect(h.container.textContent).toContain("Welcome guests!");

      await h.clickButton("Points");
      const guestPtRow = h.getCardRowByTitle("Quick Spark");
      expect(guestPtRow.querySelectorAll("button")).toHaveLength(0);
    } finally {
      await h.cleanup();
    }
  });

  test("preserves active tab when same class receives updated data, and resets to News when key (activeClassId) changes", async () => {
    const h = createHarness();
    try {
      const classACards = [
        { id: "a1", title: "Class A Point", category: "points", points: 1, imageURL: "https://cdn.example/a.png" },
      ];
      const classBCards = [
        { id: "b1", title: "Class B Point", category: "points", points: 2, imageURL: "https://cdn.example/b.png" },
      ];
      const classANews = [{ id: "na", text: "News from Class A", createdAt: Date.now() }];
      const classBNews = [{ id: "nb", text: "News from Class B", createdAt: Date.now() }];

      await h.render(
        { mode: "guest", cards: classACards, rewards: [], newsMessages: classANews },
        "class_a"
      );
      expect(h.container.textContent).toContain("News from Class A");

      // User navigates to Points tab in Class A
      await h.clickButton("Points");
      expect(h.container.textContent).toContain("Class A Point");
      expect(h.container.textContent).not.toContain("News from Class A");

      // Same class receives updated cards -> stays on Points tab
      const updatedClassACards = [
        ...classACards,
        { id: "a2", title: "Class A New Point", category: "points", points: 5, imageURL: "https://cdn.example/a2.png" },
      ];
      await h.render(
        { mode: "guest", cards: updatedClassACards, rewards: [], newsMessages: classANews },
        "class_a"
      );
      expect(h.container.textContent).toContain("Class A Point");
      expect(h.container.textContent).toContain("Class A New Point");
      expect(h.container.textContent).not.toContain("News from Class A");

      // Switching class changes key -> resets to News tab
      await h.render(
        { mode: "guest", cards: classBCards, rewards: [], newsMessages: classBNews },
        "class_b"
      );
      expect(h.container.textContent).toContain("News from Class B");
      expect(h.container.textContent).not.toContain("Class A Point");
      expect(h.container.textContent).not.toContain("Class B Point");
    } finally {
      await h.cleanup();
    }
  });
});
