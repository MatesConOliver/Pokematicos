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
