import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ProfileModal from "./ProfileModal";
import { getNaturalPeriodKey } from "../../services/cardComboService";

let lastRedeemProps = null;
let redeemMountCount = 0;
let redeemUnmountCount = 0;

jest.mock("./RewardCodeRedemption", () => {
  const ReactActual = require("react");
  return {
    RewardCodeRedemption: function MockRewardCodeRedemption(props) {
      lastRedeemProps = props;
      ReactActual.useEffect(() => {
        redeemMountCount += 1;
        return () => {
          redeemUnmountCount += 1;
        };
      }, []);
      return ReactActual.createElement(
        "div",
        { "data-testid": "mock-redeem" },
        `Redeem mock for ${props.studentId}`
      );
    },
  };
});

function setNativeValue(el, nextValue) {
  const proto =
    el.tagName === "TEXTAREA"
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(el, nextValue);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function createHarness() {
  const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  const render = async (element) => {
    await act(async () => {
      root.render(element);
    });
  };

  const cleanup = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  };

  const findButton = (textPart) =>
    Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes(textPart)
    );

  const clickButton = async (textPart) => {
    const btn = findButton(textPart);
    expect(btn).toBeTruthy();
    await act(async () => {
      btn.click();
    });
    return btn;
  };

  const type = async (el, value) => {
    expect(el).toBeTruthy();
    await act(async () => {
      setNativeValue(el, value);
    });
  };

  return { container, render, cleanup, findButton, clickButton, type };
}

const PASTEL_COLORS = [
  { name: "Mint", value: "#d1fae5" },
  { name: "Peach", value: "#ffedd5" },
];

const FLAG_CONFIG = {
  label: "Artwork",
  optionA: "Classic",
  optionB: "Cosmic",
};

const BASE_CARD = {
  id: "card_base",
  title: "Base Spark",
  category: "points",
  points: 2,
  imageURL: "https://example.com/base-a.png",
  imageURL_B: "https://example.com/base-b.png",
};

const SECOND_CARD = {
  id: "card_second",
  title: "Second Wave",
  category: "points",
  points: 4,
};

const CATALYST_CARD = {
  id: "card_cat",
  title: "Star Stone",
  category: "points",
  points: 0,
};

const EVO_CARD = {
  id: "card_evo",
  title: "Nova Form",
  category: "points",
  points: 10,
  imageURL: "https://example.com/evo-a.png",
  imageURL_B: "https://example.com/evo-b.png",
  lockedImageURL: "https://example.com/evo-locked-a.png",
  lockedImageURL_B: "https://example.com/evo-locked-b.png",
  evolution: {
    baseCardId: "card_base",
    requiredCopies: 2,
    catalystCardId: "card_cat",
  },
};

const COMBO_POINTS_CARD = {
  id: "card_combo_pts",
  title: "Weekly Duo",
  category: "points",
  points: 8,
  description: "Bonus for collecting both cards this week",
  combo: {
    isCombo: true,
    period: "week",
    repeatMode: "per_period",
    requirements: [
      { cardId: "card_base", count: 1 },
      { cardId: "card_second", count: 1 },
    ],
  },
};

function makeStudent(overrides = {}) {
  return {
    id: "stu_synth_1",
    name: "Lucia",
    nameEmojis: "⭐",
    profileColor: "#d1fae5",
    flagValue: "A",
    currentPoints: 10,
    xp: 25,
    cards: [],
    rewardsHistory: [],
    unlockedEvolutionIds: [],
    comboClaims: {},
    ...overrides,
  };
}

function makeProps(overrides = {}) {
  return {
    mode: "reader",
    student: makeStudent(),
    onClose: jest.fn(),
    onSave: jest.fn(),
    flagConfig: FLAG_CONFIG,
    onChangeFlagValue: jest.fn().mockResolvedValue(true),
    onChangePin: jest.fn().mockResolvedValue(true),
    onValidationError: jest.fn(),
    db: { mockDb: true },
    classId: "class_synth_1",
    pastelColors: PASTEL_COLORS,
    giveableCards: [BASE_CARD, SECOND_CARD, EVO_CARD],
    allCards: [BASE_CARD, SECOND_CARD, CATALYST_CARD, EVO_CARD, COMBO_POINTS_CARD],
    rewards: [
      { id: "rew_cheap", title: "Sticker Pack", cost: 5, description: "Fun stickers" },
      { id: "rew_pricey", title: "Homework Pass", cost: 15, description: "Skip one sheet" },
      { id: "rew_evo", title: "Evo Trophy", cost: 4, cardId: "card_evo" },
    ],
    defaultCatalystCardId: "card_cat",
    onEvolve: jest.fn(),
    onRedeemReward: jest.fn(),
    myPendingRequests: [],
    onCreateRequest: jest.fn().mockResolvedValue(true),
    onCancelRequest: jest.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  lastRedeemProps = null;
  redeemMountCount = 0;
  redeemUnmountCount = 0;
});

describe("ProfileModal characterization — navigation and state lifecycle", () => {
  test("starts on Requests, switches through all five tabs, hides/falls back when special cards disappear, and resets on unmount/reopen", async () => {
    const h = createHarness();
    const props = makeProps();
    try {
      await h.render(<ProfileModal {...props} />);
      expect(h.container.textContent).toContain("Request a Card, Points, or Both");
      expect(h.findButton("Cartas especiales")).toBeTruthy();

      await h.clickButton("Rewards");
      expect(h.container.textContent).toContain("Available Rewards");

      await h.clickButton("Settings & PIN");
      expect(h.container.textContent).toContain("Your Public ID");

      await h.clickButton("Cartas especiales");
      expect(h.container.textContent).toContain("Temporal Combos");
      expect(h.container.textContent).toContain("Available Evolutions");

      // Special cards disappear -> automatically falls back to Requests
      await h.render(
        <ProfileModal {...props} allCards={[BASE_CARD, SECOND_CARD]} />
      );
      expect(h.findButton("Cartas especiales")).toBeUndefined();
      expect(h.container.textContent).toContain("Request a Card, Points, or Both");

      // Switch to Redeem, then close & reopen (unmount/remount) -> resets to Requests
      await h.clickButton("Redeem Code");
      expect(h.container.querySelector('[data-testid="mock-redeem"]')).toBeTruthy();

      await h.clickButton("Close");
      expect(props.onClose).toHaveBeenCalledTimes(1);

      await h.render(null);
      await h.render(<ProfileModal {...props} />);
      expect(h.container.textContent).toContain("Request a Card, Points, or Both");
      expect(h.container.querySelector('[data-testid="mock-redeem"]')).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("preserves existing student-prop change behavior: syncs flagValue, keeps emojis/color local state", async () => {
    const h = createHarness();
    const props = makeProps();
    try {
      await h.render(<ProfileModal {...props} />);
      await h.clickButton("Settings & PIN");

      const emojiInput = h.container.querySelector('input[placeholder*="✨"]');
      expect(emojiInput.value).toBe("⭐");
      const cosmicBtn = h.findButton("Cosmic");
      expect(cosmicBtn.getAttribute("aria-pressed")).toBe("false");

      // Updating student prop updates flagValue via useEffect, but does NOT overwrite emojis/color state
      await h.render(
        <ProfileModal
          {...props}
          student={makeStudent({ nameEmojis: "🚀", profileColor: "#ffedd5", flagValue: "B" })}
        />
      );
      expect(h.findButton("Cosmic").getAttribute("aria-pressed")).toBe("true");
      expect(h.container.querySelector('input[placeholder*="✨"]').value).toBe("⭐");
      expect(h.container.querySelector("h3").textContent).toBe("Lucia ⭐");
    } finally {
      await h.cleanup();
    }
  });
});

describe("ProfileModal characterization — Requests tab", () => {
  test("renders pending requests with cancel callback and blocks form at 3 pending requests", async () => {
    const h = createHarness();
    const onCancelRequest = jest.fn();
    const twoRequests = [
      { id: "req_1", type: "points", amount: 3, note: "Extra exercise", createdAt: Date.now() },
      { id: "req_2", type: "both", cardId: "card_base", cardTitle: "Base Spark", amount: 2, createdAt: Date.now() },
    ];
    try {
      await h.render(
        <ProfileModal
          {...makeProps({ myPendingRequests: twoRequests, onCancelRequest })}
        />
      );
      expect(h.container.textContent).toContain("Your Pending Requests (2/3)");
      expect(h.container.textContent).toContain("Extra exercise");
      expect(h.container.textContent).toContain("🃏 Base Spark + ⭐ 2 pts");

      await h.clickButton("Cancel");
      expect(onCancelRequest).toHaveBeenCalledTimes(1);
      expect(onCancelRequest).toHaveBeenCalledWith(twoRequests[0]);

      const threeRequests = [
        ...twoRequests,
        { id: "req_3", type: "card", cardId: "card_second", cardTitle: "Second Wave", createdAt: Date.now() },
      ];
      await h.render(
        <ProfileModal
          {...makeProps({ myPendingRequests: threeRequests, onCancelRequest })}
        />
      );
      expect(h.container.textContent).toContain("Your Pending Requests (3/3)");
      expect(h.container.textContent).toContain("You already have 3 pending requests");
      expect(h.container.querySelector('input[type="number"]')).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("handles card selection, locked evo rejection, points quick-add, draft preservation, validation, payloads, success reset, failed submit, and disappearing selected card", async () => {
    const h = createHarness();
    const onValidationError = jest.fn();
    const onCreateRequest = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const props = makeProps({ onValidationError, onCreateRequest });
    try {
      await h.render(<ProfileModal {...props} />);

      // Empty submit validation
      await h.clickButton("Send Request to Teacher");
      expect(onValidationError).toHaveBeenCalledWith(
        "Please select a card, enter points, or both."
      );

      // Clicking locked evolution card warns and does not select
      const evoLabel = Array.from(h.container.querySelectorAll("div")).find(
        (d) => d.textContent === "Nova Form"
      );
      await act(async () => {
        evoLabel.click();
      });
      expect(onValidationError).toHaveBeenCalledWith(
        "This evolution card is locked. Evolve it first!"
      );

      // Select unlocked card, add points with +1/+5/+10, type note
      const baseLabel = Array.from(h.container.querySelectorAll("div")).find(
        (d) => d.textContent === "Base Spark"
      );
      await act(async () => {
        baseLabel.click();
      });
      expect(h.container.textContent).toContain("Selected card:");
      await h.clickButton("+1");
      await h.clickButton("+5");
      await h.clickButton("+10");
      const ptsInput = h.container.querySelector('input[type="number"]');
      expect(ptsInput.value).toBe("16");
      const noteInput = h.container.querySelector("textarea");
      await h.type(noteInput, "Helped a classmate");

      // Draft survives tab switch
      await h.clickButton("Rewards");
      await h.clickButton("Requests");
      expect(h.container.textContent).toContain("Selected card:");
      expect(h.container.querySelector('input[type="number"]').value).toBe("16");
      expect(h.container.querySelector("textarea").value).toBe("Helped a classmate");

      // Invalid non-positive points validation (after removing card)
      await h.clickButton("Remove card");
      await h.type(h.container.querySelector('input[type="number"]'), "-2");
      await h.clickButton("Send Request to Teacher");
      expect(onValidationError).toHaveBeenCalledWith(
        "Please select a card, enter points, or both."
      );

      // Re-select card + positive points -> first submit fails, keeps draft
      await act(async () => {
        Array.from(h.container.querySelectorAll("div"))
          .find((d) => d.textContent === "Base Spark")
          .click();
      });
      await h.type(h.container.querySelector('input[type="number"]'), "4");
      await h.clickButton("Send Request (🃏 Base Spark + ⭐ 4 pts)");
      expect(onCreateRequest).toHaveBeenLastCalledWith({
        type: "both",
        amount: 4,
        cardId: "card_base",
        cardTitle: "Base Spark",
        note: "Helped a classmate",
      });
      expect(h.container.querySelector('input[type="number"]').value).toBe("4");
      expect(h.container.querySelector("textarea").value).toBe("Helped a classmate");

      // Second submit succeeds -> clears draft
      await h.clickButton("Send Request (🃏 Base Spark + ⭐ 4 pts)");
      expect(h.container.querySelector('input[type="number"]').value).toBe("");
      expect(h.container.querySelector("textarea").value).toBe("");
      expect(h.container.textContent).not.toContain("Selected card:");

      // Selected card removed from giveableCards clears selection
      await act(async () => {
        Array.from(h.container.querySelectorAll("div"))
          .find((d) => d.textContent === "Second Wave")
          .click();
      });
      expect(h.container.textContent).toContain("Second Wave");
      expect(h.container.textContent).toContain("Selected card:");
      await h.render(<ProfileModal {...props} giveableCards={[BASE_CARD]} />);
      expect(h.container.textContent).not.toContain("Selected card:");
    } finally {
      await h.cleanup();
    }
  });
});

describe("ProfileModal characterization — Rewards tab", () => {
  test("shows balance, blocks insufficient points for reader, allows negative balance for admin, keeps evo reward locked, and calls onRedeemReward with reward id", async () => {
    const h = createHarness();
    const onRedeemReward = jest.fn();
    try {
      await h.render(<ProfileModal {...makeProps({ mode: "reader", onRedeemReward })} />);
      await h.clickButton("Rewards");

      expect(h.container.textContent).toContain("Balance: 10 pts");
      expect(h.container.textContent).toContain("Not enough points (need 5 more)");
      expect(h.container.textContent).toContain("Evolution locked");

      await h.clickButton("Redeem for 5 pts");
      expect(onRedeemReward).toHaveBeenCalledTimes(1);
      expect(onRedeemReward).toHaveBeenCalledWith("rew_cheap");

      // Admin can redeem into negative balance with projected balance shown
      await h.render(<ProfileModal {...makeProps({ mode: "admin", onRedeemReward })} />);
      const negBtn = h.findButton("Admin redeem for 15 pts (→ -5 pts)");
      expect(negBtn).toBeTruthy();
      expect(negBtn.disabled).toBe(false);
      await h.clickButton("Admin redeem for 15 pts (→ -5 pts)");
      expect(onRedeemReward).toHaveBeenLastCalledWith("rew_pricey");

      // Unlock evolution reward -> button becomes active
      await h.render(
        <ProfileModal
          {...makeProps({
            mode: "reader",
            student: makeStudent({ unlockedEvolutionIds: ["card_evo"] }),
            onRedeemReward,
          })}
        />
      );
      expect(h.container.textContent).not.toContain("Evolution locked");
      expect(h.findButton("Redeem for 4 pts")).toBeTruthy();
    } finally {
      await h.cleanup();
    }
  });
});

describe("ProfileModal characterization — Special cards tab", () => {
  test("shows combo progress, evolution catalyst eligibility, flag image switching, and invokes onEvolve", async () => {
    const h = createHarness();
    const onEvolve = jest.fn();
    const nowIso = new Date().toISOString();
    const periodKey = getNaturalPeriodKey("week", new Date());
    const student = makeStudent({
      flagValue: "B",
      cards: [
        { id: "o1", cardId: "card_base", grantedAt: nowIso },
        { id: "o2", cardId: "card_base", grantedAt: nowIso },
        { id: "o3", cardId: "card_cat", grantedAt: nowIso },
      ],
      comboClaims: {
        [COMBO_POINTS_CARD.id]: {
          everClaimed: false,
          lastPeriodKey: "",
          periodKeys: [],
        },
      },
    });
    try {
      await h.render(
        <ProfileModal
          {...makeProps({ student, onEvolve })}
        />
      );
      await h.clickButton("Cartas especiales");

      expect(h.container.textContent).toContain("Weekly Duo");
      expect(h.container.textContent).toContain("Base Spark: 2/1 ✓");
      expect(h.container.textContent).toContain("Second Wave: 0/1");
      expect(h.container.textContent).toContain("Nova Form");
      expect(h.container.textContent).toContain("Base Spark: 2/2");
      expect(h.container.textContent).toContain("Star Stone: 1 owned ✓");

      // Flag B image used for locked evolution card
      const evoImg = h.container.querySelector('img[alt="Nova Form"]');
      expect(evoImg.getAttribute("src")).toBe("https://example.com/evo-locked-b.png");

      await h.clickButton("Evolve now! (Uses 1 Star Stone)");
      expect(onEvolve).toHaveBeenCalledTimes(1);
      expect(onEvolve).toHaveBeenCalledWith(EVO_CARD);

      // Re-render with claimed combo confirms earned state
      await h.render(
        <ProfileModal
          {...makeProps({
            student: {
              ...student,
              comboClaims: {
                [COMBO_POINTS_CARD.id]: {
                  everClaimed: true,
                  lastPeriodKey: periodKey,
                  periodKeys: [periodKey],
                },
              },
            },
            onEvolve,
          })}
        />
      );
      expect(h.container.textContent).toContain("Earned this period");
    } finally {
      await h.cleanup();
    }
  });
});

describe("ProfileModal characterization — Settings, PIN, and Redeem integration", () => {
  test("preserves personalization and PIN drafts across tabs, saves cosmetics, handles flag update rollback, and validates/resets PIN", async () => {
    const h = createHarness();
    const onSave = jest.fn();
    const onChangeFlagValue = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const onChangePin = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const onValidationError = jest.fn();
    const props = makeProps({ onSave, onChangeFlagValue, onChangePin, onValidationError });
    try {
      await h.render(<ProfileModal {...props} />);
      await h.clickButton("Settings & PIN");

      // PublicStudentIdDisplay integration
      expect(h.container.textContent).toContain("Your Public ID");
      expect(h.container.textContent).toContain("stu_synth_1");

      // Edit emoji & color, type PIN fields
      await h.type(h.container.querySelector('input[placeholder*="✨"]'), "🔥");
      await act(async () => {
        h.container.querySelector('button[title="Peach"]').click();
      });
      await h.type(h.container.querySelector('input[name="studentPinCurrent"]'), "1111");
      await h.type(h.container.querySelector('input[name="studentPinNew"]'), "2222");
      await h.type(h.container.querySelector('input[name="studentPinNewConfirm"]'), "3333");

      // Switch tabs and return -> drafts preserved
      await h.clickButton("Rewards");
      await h.clickButton("Settings & PIN");
      expect(h.container.querySelector('input[placeholder*="✨"]').value).toBe("🔥");
      expect(h.container.querySelector('input[name="studentPinCurrent"]').value).toBe("1111");
      expect(h.container.querySelector('input[name="studentPinNew"]').value).toBe("2222");
      expect(h.container.querySelector('input[name="studentPinNewConfirm"]').value).toBe("3333");

      // Save personalization
      await h.clickButton("Save Personalization");
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith({ nameEmojis: "🔥", profileColor: "#ffedd5" });

      // Failed flag update (returns false) rolls back to student.flagValue ("A")
      await h.clickButton("Cosmic");
      expect(onChangeFlagValue).toHaveBeenCalledWith("B");
      expect(h.findButton("Classic").getAttribute("aria-pressed")).toBe("true");
      expect(h.findButton("Cosmic").getAttribute("aria-pressed")).toBe("false");

      // Successful flag update stays on B
      await h.clickButton("Cosmic");
      expect(h.findButton("Cosmic").getAttribute("aria-pressed")).toBe("true");

      // PIN mismatch validation
      await h.clickButton("Update PIN");
      expect(onValidationError).toHaveBeenCalledWith("New PIN must have 4 digits and match.");
      expect(onChangePin).not.toHaveBeenCalled();

      // Failed PIN change keeps inputs
      await h.type(h.container.querySelector('input[name="studentPinNewConfirm"]'), "2222");
      await h.clickButton("Update PIN");
      expect(onChangePin).toHaveBeenCalledWith("1111", "2222");
      expect(h.container.querySelector('input[name="studentPinCurrent"]').value).toBe("1111");

      // Successful PIN change clears inputs
      await h.clickButton("Update PIN");
      expect(onChangePin).toHaveBeenCalledTimes(2);
      expect(h.container.querySelector('input[name="studentPinCurrent"]').value).toBe("");
      expect(h.container.querySelector('input[name="studentPinNew"]').value).toBe("");
      expect(h.container.querySelector('input[name="studentPinNewConfirm"]').value).toBe("");
    } finally {
      await h.cleanup();
    }
  });

  test("mounts RewardCodeRedemption only on Redeem tab, forwards exact props, and notifies with/without combos", async () => {
    const h = createHarness();
    const onValidationError = jest.fn();
    const props = makeProps({ onValidationError });
    try {
      await h.render(<ProfileModal {...props} />);
      expect(redeemMountCount).toBe(0);

      await h.clickButton("Redeem Code");
      expect(redeemMountCount).toBe(1);
      expect(lastRedeemProps.db).toBe(props.db);
      expect(lastRedeemProps.classId).toBe(props.classId);
      expect(lastRedeemProps.studentId).toBe(props.student.id);
      expect(lastRedeemProps.allCards).toBe(props.allCards);

      lastRedeemProps.onSuccess({});
      expect(onValidationError).toHaveBeenLastCalledWith(
        "Achievement redeemed successfully! ✨"
      );

      lastRedeemProps.onSuccess({ comboCards: [{ title: "Weekly Duo" }] });
      expect(onValidationError).toHaveBeenLastCalledWith(
        'Achievement redeemed + Combo unlocked: "Weekly Duo"! ✨'
      );

      await h.clickButton("Requests");
      expect(redeemUnmountCount).toBe(1);
    } finally {
      await h.cleanup();
    }
  });
});
