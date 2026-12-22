import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import StreakFormModal from "./StreakFormModal";
import BulkStreakModal from "./BulkStreakModal";
import { getMadridISODate } from "../../utils/streakResetUtils";

function setSelectValue(selectEl, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  setter.call(selectEl, value);
  selectEl.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("StreakFormModal and BulkStreakModal edit/auto-reset UI", () => {
  let container;
  let root;

  beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  test("StreakFormModal pre-fills initial streak values when editing and saves updated fields including weekly autoReset", async () => {
    const onSave = jest.fn();
    const request = {
      title: "Edit streak",
      initial: {
        id: "s1",
        emoji: "🔥",
        max: 4,
        float: true,
        stickyCelebrate: true,
        rewardCardIds: ["c1"],
        autoReset: { mode: "weekly", dayOfWeek: 5 },
      },
      rewardCardIds: ["c1"],
      toggleRewardCard: jest.fn(),
    };

    await act(async () => {
      root.render(
        <StreakFormModal
          request={request}
          cards={[{ id: "c1", title: "Bonus", category: "points", points: 10 }]}
          onClose={jest.fn()}
          onSave={onSave}
        />
      );
    });

    expect(container.textContent).toContain("Edit streak");
    const emojiInput = container.querySelector('input[name="emoji"]');
    const maxInput = container.querySelector('input[name="max"]');
    const modeSelect = container.querySelector('select[name="autoResetMode"]');
    const daySelect = container.querySelector('select[name="weeklyDay"]');

    expect(emojiInput.value).toBe("🔥");
    expect(maxInput.value).toBe("4");
    expect(modeSelect.value).toBe("weekly");
    expect(daySelect.value).toBe("5");

    // Switch weekly day from Friday (5) to Wednesday (3) and submit
    await act(async () => {
      setSelectValue(daySelect, "3");
    });

    const form = container.querySelector("form");
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(onSave).toHaveBeenCalledWith({
      emoji: "🔥",
      max: 4,
      float: true,
      stickyCelebrate: true,
      rewardCardIds: ["c1"],
      autoReset: { mode: "weekly", dayOfWeek: 3 },
    });
  });

  test("StreakFormModal allows choosing monthly and on_max auto-reset modes", async () => {
    const onSave = jest.fn();
    const request = {
      title: "Create streak",
      initial: {},
      rewardCardIds: [],
      toggleRewardCard: jest.fn(),
    };

    await act(async () => {
      root.render(
        <StreakFormModal
          request={request}
          cards={[]}
          onClose={jest.fn()}
          onSave={onSave}
        />
      );
    });

    const emojiInput = container.querySelector('input[name="emoji"]');
    const maxInput = container.querySelector('input[name="max"]');
    emojiInput.value = "⚡";
    maxInput.value = "3";

    const modeSelect = container.querySelector('select[name="autoResetMode"]');
    await act(async () => {
      setSelectValue(modeSelect, "on_max");
    });
    expect(container.textContent).toContain("Resets individually at 00:00");

    await act(async () => {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(onSave).toHaveBeenCalledWith({
      emoji: "⚡",
      max: 3,
      float: false,
      stickyCelebrate: false,
      rewardCardIds: [],
      autoReset: { mode: "on_max" },
    });
  });

  test("BulkStreakModal displays auto-reset rule, triggers onEditStreakType, and hides expired streak value", async () => {
    const today = getMadridISODate();
    const onEditStreakType = jest.fn();
    const cfg = {
      id: "s1",
      emoji: "🔥",
      max: 3,
      autoReset: { mode: "weekly", dayOfWeek: 5 },
    };

    await act(async () => {
      root.render(
        <BulkStreakModal
          className="4º ESO"
          students={[
            { id: "stu1", name: "Ana", streaks: { s1: { value: 3, lastUpdated: "2020-01-03" } } },
            { id: "stu2", name: "Leo", streaks: { s1: { value: 2, lastUpdated: today } } },
          ]}
          streakConfigs={[cfg]}
          onClose={jest.fn()}
          onBulkChange={jest.fn()}
          onBulkReset={jest.fn()}
          onCreateStreakType={jest.fn()}
          onEditStreakType={onEditStreakType}
        />
      );
    });

    expect(container.textContent).toContain("Auto-reset: Weekly after Fri (00:00)");

    // Expired student Ana should show no stale date from 2020-01-03
    expect(container.textContent).not.toContain("2020");

    const editBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === "Edit"
    );
    expect(editBtn).toBeTruthy();

    await act(async () => {
      editBtn.click();
    });

    expect(onEditStreakType).toHaveBeenCalledWith(cfg);
  });
});

describe("R1: StreakFormModal preserves auto-reset settings across reward card toggles", () => {
  const CARDS = [
    { id: "c1", title: "Card One", category: "points", points: 2 },
    { id: "c2", title: "Card Two", category: "points", points: 5 },
    { id: "c3", title: "Card Three", category: "points", points: 10 },
  ];

  let container;
  let root;

  function setInputValue(inputEl, value) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(inputEl, value);
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function makeSessionHarness(initialConfig = {}, initialCards = CARDS) {
    const onSave = jest.fn();
    const onClose = jest.fn();
    const resolveRef = { current: jest.fn() };
    let currentCards = initialCards;
    let currentRequest = null;

    const render = async () => {
      await act(async () => {
        root.render(
          <StreakFormModal
            request={currentRequest}
            cards={currentCards}
            onClose={onClose}
            onSave={onSave}
          />
        );
      });
    };

    const open = async (initial = initialConfig) => {
      resolveRef.current = jest.fn();
      currentRequest = {
        title: initial.id ? "Edit streak" : "Create streak",
        initial,
        rewardCardIds: Array.isArray(initial.rewardCardIds) ? [...initial.rewardCardIds] : [],
        resolve: resolveRef.current,
        toggleRewardCard: (cardId) => {
          const prev = currentRequest.rewardCardIds;
          const next = prev.includes(cardId)
            ? prev.filter((id) => id !== cardId)
            : [...prev, cardId];
          currentRequest = { ...currentRequest, rewardCardIds: next };
          render();
        },
      };
      await render();
    };

    const close = async () => {
      currentRequest = null;
      await render();
    };

    const rerenderUnrelated = async (nextCards = [...currentCards]) => {
      currentCards = nextCards;
      // Parent re-renders passing a new wrapper object with the same session resolve/initial
      currentRequest = { ...currentRequest };
      await render();
    };

    const toggleCardAt = async (index) => {
      const box = container.querySelectorAll('.reward-picker-option input[type="checkbox"]')[index];
      await act(async () => {
        box.click();
      });
    };

    const submit = async () => {
      await act(async () => {
        container.querySelector("form").dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true })
        );
      });
    };

    return { onSave, onClose, open, close, rerenderUnrelated, toggleCardAt, submit };
  }

  beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  test.each([
    {
      name: "weekly reset with selected weekday",
      mode: "weekly",
      weeklyDay: 3,
      expectedAutoReset: { mode: "weekly", dayOfWeek: 3 },
    },
    {
      name: "monthly reset",
      mode: "monthly",
      weeklyDay: null,
      expectedAutoReset: { mode: "monthly" },
    },
    {
      name: "individual on_max reset",
      mode: "on_max",
      weeklyDay: null,
      expectedAutoReset: { mode: "on_max" },
    },
    {
      name: "no automatic reset",
      mode: "none",
      weeklyDay: null,
      expectedAutoReset: { mode: "none" },
    },
  ])("preserves $name and unrelated fields across consecutive reward toggles", async ({ mode, weeklyDay, expectedAutoReset }) => {
    const h = makeSessionHarness();
    await h.open({ id: undefined, autoReset: { mode: "none" } });

    await act(async () => {
      setInputValue(container.querySelector('input[name="emoji"]'), "🚀");
      setInputValue(container.querySelector('input[name="max"]'), "6");
      container.querySelector('input[name="float"]').click();
      container.querySelector('input[name="stickyCelebrate"]').click();
      setSelectValue(container.querySelector('select[name="autoResetMode"]'), mode);
    });

    if (weeklyDay !== null) {
      await act(async () => {
        setSelectValue(container.querySelector('select[name="weeklyDay"]'), String(weeklyDay));
      });
    }

    // Multiple consecutive selections and deselections
    await h.toggleCardAt(0); // +c1
    await h.toggleCardAt(2); // +c3
    await h.toggleCardAt(0); // -c1
    await h.toggleCardAt(1); // +c2

    // Unrelated parent re-render must not wipe edits
    await h.rerenderUnrelated([...CARDS]);

    expect(container.querySelector('input[name="emoji"]').value).toBe("🚀");
    expect(container.querySelector('input[name="max"]').value).toBe("6");
    expect(container.querySelector('input[name="float"]').checked).toBe(true);
    expect(container.querySelector('input[name="stickyCelebrate"]').checked).toBe(true);
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe(mode);
    if (weeklyDay !== null) {
      expect(container.querySelector('select[name="weeklyDay"]').value).toBe(String(weeklyDay));
    } else {
      expect(container.querySelector('select[name="weeklyDay"]')).toBeNull();
    }

    await h.submit();
    expect(h.onSave).toHaveBeenCalledTimes(1);
    expect(h.onSave).toHaveBeenCalledWith({
      emoji: "🚀",
      max: 6,
      float: true,
      stickyCelebrate: true,
      rewardCardIds: ["c3", "c2"],
      autoReset: expectedAutoReset,
    });
  });

  test("editing an existing weekly streak preserves updated weekday and mode changes across reward toggles", async () => {
    const h = makeSessionHarness();
    await h.open({
      id: "stk_edit",
      emoji: "⭐",
      max: 5,
      float: true,
      stickyCelebrate: false,
      rewardCardIds: ["c1"],
      autoReset: { mode: "weekly", dayOfWeek: 5 },
    });

    // Change weekday Friday (5) -> Tuesday (2) before toggling reward cards
    await act(async () => {
      setSelectValue(container.querySelector('select[name="weeklyDay"]'), "2");
    });
    await h.toggleCardAt(1); // +c2
    await h.toggleCardAt(0); // -c1
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe("weekly");
    expect(container.querySelector('select[name="weeklyDay"]').value).toBe("2");

    // Now switch mode weekly -> monthly and toggle another reward card
    await act(async () => {
      setSelectValue(container.querySelector('select[name="autoResetMode"]'), "monthly");
    });
    await h.toggleCardAt(2); // +c3
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe("monthly");

    await h.submit();
    expect(h.onSave).toHaveBeenCalledWith({
      emoji: "⭐",
      max: 5,
      float: true,
      stickyCelebrate: false,
      rewardCardIds: ["c2", "c3"],
      autoReset: { mode: "monthly" },
    });
  });

  test("selecting reward cards before vs after configuring weekly reset produces identical saved payload", async () => {
    const hBefore = makeSessionHarness();
    await hBefore.open({});
    await act(async () => {
      setInputValue(container.querySelector('input[name="emoji"]'), "🎯");
      setInputValue(container.querySelector('input[name="max"]'), "4");
    });
    await hBefore.toggleCardAt(0);
    await hBefore.toggleCardAt(2);
    await act(async () => {
      setSelectValue(container.querySelector('select[name="autoResetMode"]'), "weekly");
    });
    await act(async () => {
      setSelectValue(container.querySelector('select[name="weeklyDay"]'), "4");
    });
    await hBefore.submit();

    const hAfter = makeSessionHarness();
    await hAfter.open({});
    await act(async () => {
      setInputValue(container.querySelector('input[name="emoji"]'), "🎯");
      setInputValue(container.querySelector('input[name="max"]'), "4");
      setSelectValue(container.querySelector('select[name="autoResetMode"]'), "weekly");
    });
    await act(async () => {
      setSelectValue(container.querySelector('select[name="weeklyDay"]'), "4");
    });
    await hAfter.toggleCardAt(0);
    await hAfter.toggleCardAt(2);
    await hAfter.submit();

    expect(hBefore.onSave).toHaveBeenCalledTimes(1);
    expect(hAfter.onSave).toHaveBeenCalledTimes(1);
    expect(hBefore.onSave.mock.calls[0][0]).toEqual(hAfter.onSave.mock.calls[0][0]);
    expect(hBefore.onSave.mock.calls[0][0]).toEqual({
      emoji: "🎯",
      max: 4,
      float: false,
      stickyCelebrate: false,
      rewardCardIds: ["c1", "c3"],
      autoReset: { mode: "weekly", dayOfWeek: 4 },
    });
  });

  test("cancelling and reopening discards unsaved changes, and loads updated saved config and other streaks cleanly", async () => {
    const h = makeSessionHarness();

    // Open streak A, edit unsaved values, cancel
    await h.open({
      id: "s_a",
      emoji: "🔥",
      max: 3,
      float: false,
      stickyCelebrate: false,
      rewardCardIds: ["c1"],
      autoReset: { mode: "weekly", dayOfWeek: 5 },
    });
    await act(async () => {
      setInputValue(container.querySelector('input[name="emoji"]'), "💥");
      setSelectValue(container.querySelector('select[name="autoResetMode"]'), "monthly");
    });
    await h.close();

    // Reopen same streak A -> unsaved edits discarded, saved values restored
    await h.open({
      id: "s_a",
      emoji: "🔥",
      max: 3,
      float: false,
      stickyCelebrate: false,
      rewardCardIds: ["c1"],
      autoReset: { mode: "weekly", dayOfWeek: 5 },
    });
    expect(container.querySelector('input[name="emoji"]').value).toBe("🔥");
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe("weekly");
    expect(container.querySelector('select[name="weeklyDay"]').value).toBe("5");

    // Reopen same streak A with newly saved configuration
    await h.close();
    await h.open({
      id: "s_a",
      emoji: "🔥",
      max: 3,
      float: false,
      stickyCelebrate: true,
      rewardCardIds: ["c2"],
      autoReset: { mode: "on_max" },
    });
    expect(container.querySelector('input[name="stickyCelebrate"]').checked).toBe(true);
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe("on_max");

    // Switch directly to a different streak B
    await h.open({
      id: "s_b",
      emoji: "🌟",
      max: 8,
      float: true,
      stickyCelebrate: false,
      rewardCardIds: [],
      autoReset: { mode: "weekly", dayOfWeek: 1 },
    });
    expect(container.querySelector('input[name="emoji"]').value).toBe("🌟");
    expect(container.querySelector('input[name="max"]').value).toBe("8");
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe("weekly");
    expect(container.querySelector('select[name="weeklyDay"]').value).toBe("1");

    // Switch to creating a new streak after editing an existing one
    await h.open({});
    expect(container.querySelector("h3").textContent).toBe("Create streak");
    expect(container.querySelector('input[name="emoji"]').value).toBe("");
    expect(container.querySelector('input[name="max"]').value).toBe("");
    expect(container.querySelector('select[name="autoResetMode"]').value).toBe("none");
    expect(container.querySelector('select[name="weeklyDay"]')).toBeNull();
  });
});

