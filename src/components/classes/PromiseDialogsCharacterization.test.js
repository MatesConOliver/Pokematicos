import React, { act } from "react";
import { createRoot } from "react-dom/client";
import usePromiseDialog from "../../hooks/usePromiseDialog";
import { doc, updateDoc } from "firebase/firestore";
import StreakFormModal from "./StreakFormModal";
import RewardCardPickerModal from "./RewardCardPickerModal";
import FloatScheduleModal from "./FloatScheduleModal";
import ClassTextPromptModal from "./ClassTextPromptModal";
import { setStreakRewardCardsForClass } from "../../services/streakService";

jest.mock("firebase/firestore", () => ({
  doc: jest.fn((_db, path) => ({ path })),
  updateDoc: jest.fn(() => Promise.resolve()),
}));

const SAMPLE_CARDS = [
  { id: "c_b", title: "Bravo Card", category: "points", points: 3 },
  { id: "c_a", title: "Alpha Card", category: "points", points: 2 },
  { id: "c_c", title: "Charlie Card", category: "points", points: 5 },
  { id: "c_rew", title: "Ignored Reward", category: "rewards", points: 10 },
];

function setNativeValue(el, value) {
  const proto =
    el.tagName === "SELECT"
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function createHarness() {
  const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  const apiRef = { current: null };

  function DialogHost() {
    const {
      request: streakFormRequest,
      open: openStreakForm,
      update: updateStreakForm,
      resolve: resolveStreakForm,
    } = usePromiseDialog();
    const {
      request: rewardPickerRequest,
      open: openRewardPicker,
      update: updateRewardPicker,
      resolve: resolveRewardCardSelection,
    } = usePromiseDialog();
    const {
      request: scheduleRequest,
      open: openFloatSchedule,
      resolve: resolveFloatSchedule,
    } = usePromiseDialog();
    const {
      request: classRenameRequest,
      open: openClassRename,
      resolve: resolveClassRename,
    } = usePromiseDialog();
    const {
      request: classArchiveRequest,
      open: openClassArchive,
      resolve: resolveClassArchiveUrl,
    } = usePromiseDialog();

    function requestStreakForm(initial = {}) {
      return openStreakForm({
        initial,
        rewardCardIds: Array.isArray(initial.rewardCardIds) ? initial.rewardCardIds : [],
        title: initial.id ? "Edit streak" : "Create streak",
        toggleRewardCard: (cardId) => {
          updateStreakForm((current) => {
            const rewardCardIds = current.rewardCardIds.includes(cardId)
              ? current.rewardCardIds.filter((id) => id !== cardId)
              : [...current.rewardCardIds, cardId];
            return { ...current, rewardCardIds };
          });
        },
      });
    }

    function requestRewardCardSelection(defaultIds = []) {
      return openRewardPicker({
        selectedIds: [...defaultIds],
        toggleCard: (cardId) => {
          updateRewardPicker((current) => {
            const selectedIds = current.selectedIds.includes(cardId)
              ? current.selectedIds.filter((id) => id !== cardId)
              : [...current.selectedIds, cardId];
            return { ...current, selectedIds };
          });
        },
      });
    }

    function requestFloatSchedule(initial) {
      return openFloatSchedule({ ...initial });
    }

    function requestClassRename(currentName = "") {
      return openClassRename({ currentName });
    }

    function requestClassArchiveUrl(className = "") {
      return openClassArchive({ className });
    }

    apiRef.current = {
      requestStreakForm,
      requestRewardCardSelection,
      requestFloatSchedule,
      requestClassRename,
      requestClassArchiveUrl,
    };

    return (
      <>
        <StreakFormModal
          request={streakFormRequest}
          cards={SAMPLE_CARDS}
          onClose={() => resolveStreakForm(null)}
          onSave={resolveStreakForm}
        />
        <RewardCardPickerModal
          request={rewardPickerRequest}
          cards={SAMPLE_CARDS}
          onClose={() => resolveRewardCardSelection(undefined)}
          onSave={resolveRewardCardSelection}
        />
        <FloatScheduleModal
          request={scheduleRequest}
          onClose={() => resolveFloatSchedule(null)}
          onSave={resolveFloatSchedule}
        />
        {classRenameRequest && (
          <ClassTextPromptModal
            titleId="rename-class-title"
            title="Rename class"
            initialValue={classRenameRequest.currentName ?? ""}
            confirmLabel="Save"
            onCancel={() => resolveClassRename(null)}
            onSubmit={resolveClassRename}
          />
        )}
        {classArchiveRequest && (
          <ClassTextPromptModal
            titleId="archive-class-title"
            title="End class activity"
            description={
              <p className="muted">
                Enter the complete archive URL, including <strong>https://</strong>. Leaving it empty cancels the action.
              </p>
            }
            initialValue=""
            inputType="url"
            placeholder="https://example.com/archive"
            confirmLabel="End activity"
            onCancel={() => resolveClassArchiveUrl(null)}
            onSubmit={resolveClassArchiveUrl}
          />
        )}
      </>
    );
  }

  const mount = async () => {
    await act(async () => {
      root.render(<DialogHost />);
    });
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
  };

  return { container, apiRef, mount, cleanup, clickButton };
}

describe("Promise dialog flows characterization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    doc.mockImplementation((_db, path) => ({ path }));
    updateDoc.mockResolvedValue(undefined);
  });

  test("streak form preserves create/edit titles, reward toggling, exact submitted config, and null cancel", async () => {
    const h = createHarness();
    try {
      await h.mount();

      // Create streak
      let createPromise;
      await act(async () => {
        createPromise = h.apiRef.current.requestStreakForm();
      });
      expect(h.container.querySelector("h3").textContent).toBe("Create streak");

      await act(async () => {
        setNativeValue(h.container.querySelector('input[name="emoji"]'), "🔥");
        setNativeValue(h.container.querySelector('input[name="max"]'), "5");
        h.container.querySelector('input[name="float"]').click();
        h.container.querySelector('input[name="stickyCelebrate"]').click();
      });

      const checkboxes = h.container.querySelectorAll('.reward-picker-option input[type="checkbox"]');
      await act(async () => {
        checkboxes[0].click(); // c_b
        checkboxes[2].click(); // c_c
      });

      await act(async () => {
        h.container.querySelector('form.form-modal').dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true })
        );
      });

      await expect(createPromise).resolves.toEqual({
        emoji: "🔥",
        max: 5,
        float: true,
        stickyCelebrate: true,
        rewardCardIds: ["c_b", "c_c"],
        autoReset: { mode: "none" },
      });
      expect(h.container.querySelector(".form-modal")).toBeNull();

      // Edit streak: initial rewardCardIds preserved & toggling does not mutate input
      const initialIds = ["c_a"];
      let editPromise;
      await act(async () => {
        editPromise = h.apiRef.current.requestStreakForm({
          id: "stk_1",
          emoji: "⭐",
          max: 3,
          rewardCardIds: initialIds,
          autoReset: { mode: "weekly", dayOfWeek: 5 },
        });
      });
      expect(h.container.querySelector("h3").textContent).toBe("Edit streak");
      const editCheckboxes = h.container.querySelectorAll('.reward-picker-option input[type="checkbox"]');
      expect(editCheckboxes[1].checked).toBe(true); // c_a

      await act(async () => {
        editCheckboxes[0].click(); // add c_b
      });
      expect(initialIds).toEqual(["c_a"]);

      await h.clickButton("Cancel");
      await expect(editPromise).resolves.toBeNull();
      expect(h.container.querySelector(".form-modal")).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("preserves weekly autoReset and selected weekday when toggling reward cards in StreakFormModal", async () => {
    const h = createHarness();
    try {
      await h.mount();

      let promise;
      await act(async () => {
        promise = h.apiRef.current.requestStreakForm({
          id: "stk_weekly",
          emoji: "📚",
          max: 4,
          rewardCardIds: [],
          autoReset: { mode: "none" },
        });
      });

      // User switches reset mode to weekly and chooses Wednesday (3)
      await act(async () => {
        setNativeValue(h.container.querySelector('select[name="autoResetMode"]'), "weekly");
      });
      await act(async () => {
        setNativeValue(h.container.querySelector('select[name="weeklyDay"]'), "3");
      });
      expect(h.container.querySelector('select[name="autoResetMode"]').value).toBe("weekly");
      expect(h.container.querySelector('select[name="weeklyDay"]').value).toBe("3");

      // Toggling a reward card must preserve autoReset mode and selected weekday
      const checkboxes = h.container.querySelectorAll('.reward-picker-option input[type="checkbox"]');
      await act(async () => {
        checkboxes[0].click(); // select c_b
      });

      expect(h.container.querySelector('select[name="autoResetMode"]').value).toBe("weekly");
      expect(h.container.querySelector('select[name="weeklyDay"]').value).toBe("3");

      await act(async () => {
        h.container.querySelector("form.form-modal").dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true })
        );
      });

      await expect(promise).resolves.toEqual({
        emoji: "📚",
        max: 4,
        float: false,
        stickyCelebrate: false,
        rewardCardIds: ["c_b"],
        autoReset: { mode: "weekly", dayOfWeek: 3 },
      });
    } finally {
      await h.cleanup();
    }
  });

  test("reward card picker copies initial IDs, preserves order, allows empty save, and resolves undefined on cancel", async () => {
    const h = createHarness();
    try {
      await h.mount();

      const originalIds = ["c_b", "c_a"];
      let savePromise;
      await act(async () => {
        savePromise = h.apiRef.current.requestRewardCardSelection(originalIds);
      });

      // Modal sorts cards alphabetically: Alpha (c_a), Bravo (c_b), Charlie (c_c)
      const boxes = h.container.querySelectorAll('.reward-picker-option input[type="checkbox"]');
      expect(boxes[0].checked).toBe(true); // c_a
      expect(boxes[1].checked).toBe(true); // c_b
      expect(boxes[2].checked).toBe(false); // c_c

      await act(async () => {
        boxes[2].click(); // add c_c -> ["c_b", "c_a", "c_c"]
        boxes[0].click(); // remove c_a -> ["c_b", "c_c"]
      });
      expect(originalIds).toEqual(["c_b", "c_a"]);

      await h.clickButton("Save cards");
      await expect(savePromise).resolves.toEqual(["c_b", "c_c"]);

      // Intentionally saving empty array is valid and persists via setStreakRewardCardsForClass
      const classesList = [
        { id: "cls_1", streakConfigs: [{ id: "stk_1", rewardCardIds: ["c_a"] }] },
      ];
      let servicePromise;
      await act(async () => {
        servicePromise = setStreakRewardCardsForClass({
          db: {},
          classId: "cls_1",
          classesList,
          cards: SAMPLE_CARDS,
          rewardCardPickerFn: h.apiRef.current.requestRewardCardSelection,
          alertFn: jest.fn(),
          streakId: "stk_1",
        });
      });
      const clearBoxes = h.container.querySelectorAll('.reward-picker-option input[type="checkbox"]');
      await act(async () => {
        clearBoxes[0].click(); // uncheck c_a
      });
      await h.clickButton("Save cards");
      await servicePromise;
      expect(doc).toHaveBeenCalledWith({}, "classes/cls_1");
      expect(updateDoc).toHaveBeenCalledTimes(1);
      expect(updateDoc).toHaveBeenCalledWith(
        { path: "classes/cls_1" },
        { streakConfigs: [{ id: "stk_1", rewardCardIds: [] }] }
      );

      // Cancelling resolves undefined and does NOT call updateDoc
      updateDoc.mockClear();
      let cancelPromise;
      await act(async () => {
        cancelPromise = h.apiRef.current.requestRewardCardSelection(["c_a"]);
      });
      await h.clickButton("Cancel");
      await expect(cancelPromise).resolves.toBeUndefined();

      let cancelServicePromise;
      await act(async () => {
        cancelServicePromise = setStreakRewardCardsForClass({
          db: {},
          classId: "cls_1",
          classesList,
          cards: SAMPLE_CARDS,
          rewardCardPickerFn: h.apiRef.current.requestRewardCardSelection,
          alertFn: jest.fn(),
          streakId: "stk_1",
        });
      });
      await h.clickButton("Cancel");
      await cancelServicePromise;
      expect(updateDoc).not.toHaveBeenCalled();
    } finally {
      await h.cleanup();
    }
  });

  test("float schedule preserves initial values, message, edited values, and null cancel", async () => {
    const h = createHarness();
    try {
      await h.mount();

      let promise;
      await act(async () => {
        promise = h.apiRef.current.requestFloatSchedule({
          message: "Schedule bonus window for Ana.",
          initial: { delayDays: 2, durationDays: 10, multiplierBonus: 0.25 },
        });
      });

      expect(h.container.textContent).toContain("Schedule bonus window for Ana.");
      expect(h.container.querySelector('input[name="delayDays"]').value).toBe("2");
      expect(h.container.querySelector('input[name="durationDays"]').value).toBe("10");
      expect(h.container.querySelector('input[name="multiplierBonus"]').value).toBe("0.25");

      await act(async () => {
        setNativeValue(h.container.querySelector('input[name="delayDays"]'), "0");
        setNativeValue(h.container.querySelector('input[name="durationDays"]'), "14");
        setNativeValue(h.container.querySelector('input[name="multiplierBonus"]'), "0.5");
        h.container.querySelector("form.schedule-modal").dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true })
        );
      });

      await expect(promise).resolves.toEqual({
        delayDays: 0,
        durationDays: 14,
        multiplierBonus: 0.5,
      });

      let cancelPromise;
      await act(async () => {
        cancelPromise = h.apiRef.current.requestFloatSchedule({
          message: "Cancel me",
          initial: { delayDays: 1, durationDays: 3, multiplierBonus: 0 },
        });
      });
      await h.clickButton("Cancel");
      await expect(cancelPromise).resolves.toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("class rename and archive preserve raw strings, empty strings, and null cancel", async () => {
    const h = createHarness();
    try {
      await h.mount();

      // Rename with raw spaces preserved
      let renamePromise;
      await act(async () => {
        renamePromise = h.apiRef.current.requestClassRename("4º ESO A");
      });
      expect(h.container.querySelector("#rename-class-title").textContent).toBe("Rename class");
      await act(async () => {
        setNativeValue(h.container.querySelector("input"), "  4º ESO B  ");
      });
      await h.clickButton("Save");
      await expect(renamePromise).resolves.toBe("  4º ESO B  ");

      // Rename cancel
      let renameCancelPromise;
      await act(async () => {
        renameCancelPromise = h.apiRef.current.requestClassRename("4º ESO B");
      });
      await h.clickButton("Cancel");
      await expect(renameCancelPromise).resolves.toBeNull();

      // Archive empty string submission preserved
      let archiveEmptyPromise;
      await act(async () => {
        archiveEmptyPromise = h.apiRef.current.requestClassArchiveUrl("4º ESO B");
      });
      expect(h.container.querySelector("#archive-class-title").textContent).toBe("End class activity");
      await h.clickButton("End activity");
      await expect(archiveEmptyPromise).resolves.toBe("");

      // Archive raw URL preserved (browser type="url" strips leading/trailing ASCII whitespace natively)
      let archiveUrlPromise;
      await act(async () => {
        archiveUrlPromise = h.apiRef.current.requestClassArchiveUrl("4º ESO B");
      });
      await act(async () => {
        setNativeValue(h.container.querySelector("input"), "https://archive.example/class");
      });
      await h.clickButton("End activity");
      await expect(archiveUrlPromise).resolves.toBe("https://archive.example/class");

      // Archive cancel
      let archiveCancelPromise;
      await act(async () => {
        archiveCancelPromise = h.apiRef.current.requestClassArchiveUrl("4º ESO B");
      });
      await h.clickButton("Cancel");
      await expect(archiveCancelPromise).resolves.toBeNull();
    } finally {
      await h.cleanup();
    }
  });
});
