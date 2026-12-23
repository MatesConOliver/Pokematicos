import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { collection, getDocs } from "firebase/firestore";
import {
  getActivityCatalogue,
  addActivityToCatalogue,
  bulkAddActivitiesToCatalogue,
  updateActivityInCatalogue,
  deleteActivityFromCatalogue,
} from "../../services/rewardCodeService.js";
import { generateRewardCode } from "../../utils/rewardCodeUtils.js";
import { ActivityCatalogueManager } from "./ActivityCatalogueManager";

jest.mock("firebase/firestore", () => ({
  collection: jest.fn(),
  getDocs: jest.fn(),
}));

jest.mock("../../services/rewardCodeService.js", () => ({
  getActivityCatalogue: jest.fn(),
  addActivityToCatalogue: jest.fn(),
  bulkAddActivitiesToCatalogue: jest.fn(),
  updateActivityInCatalogue: jest.fn(),
  deleteActivityFromCatalogue: jest.fn(),
}));

function setNativeValue(el, nextValue) {
  const proto =
    el.tagName === "TEXTAREA"
      ? window.HTMLTextAreaElement.prototype
      : el.tagName === "SELECT"
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(el, nextValue);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
}

function createHarness() {
  const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  const render = async (el) => {
    await act(async () => {
      root.render(el);
    });
  };

  const cleanup = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  };

  const findButton = (textPart, exact = false) =>
    Array.from(container.querySelectorAll("button")).find((b) =>
      exact ? b.textContent.trim() === textPart : b.textContent.includes(textPart)
    );

  const clickButton = async (textPart, exact = false) => {
    const btn = findButton(textPart, exact);
    expect(btn).toBeTruthy();
    await act(async () => {
      btn.click();
    });
    return btn;
  };

  const setField = async (el, value) => {
    expect(el).toBeTruthy();
    await act(async () => {
      setNativeValue(el, value);
    });
  };

  const submitForm = async (form) => {
    expect(form).toBeTruthy();
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
  };

  return { container, render, cleanup, findButton, clickButton, setField, submitForm };
}

const SAMPLE_ACTIVITIES = [
  {
    id: "Estadi_A01",
    sourceId: "Estadi",
    activityId: "A01",
    name: "Muestreo Inicial",
    description: "First stats task",
    pointsAwarded: 5,
    rewardType: "points",
    cardId: null,
    isActive: true,
  },
  {
    id: "Estadi_A02",
    sourceId: "Estadi",
    activityId: "A02",
    name: "Dispersión",
    description: "Variance task",
    pointsAwarded: 8,
    rewardType: "both",
    cardId: "card_1",
    isActive: false,
  },
  {
    id: "Dinero_H01",
    sourceId: "Dinero",
    activityId: "H01",
    name: "Ahorro Base",
    description: "Money task",
    pointsAwarded: 3,
    rewardType: "card",
    cardId: "card_2",
    isActive: true,
  },
];

const SAMPLE_CARDS = [
  { id: "card_1", data: () => ({ title: "Nova Star", imageURL: "https://example.com/1.png" }) },
  { id: "card_2", data: () => ({ name: "Coin Badge", imageURL: "" }) },
];

const SAMPLE_STUDENTS = [
  { id: "stu_b", data: () => ({ name: "Mateo" }) },
  { id: "stu_a", data: () => ({ name: "Alba" }) },
];

function setupMocks(activities = SAMPLE_ACTIVITIES) {
  collection.mockImplementation((_db, path) => ({ path }));
  getDocs.mockImplementation(async (ref) => {
    if (ref.path.endsWith("/cards")) return { docs: SAMPLE_CARDS };
    if (ref.path.endsWith("/students")) return { docs: SAMPLE_STUDENTS };
    return { docs: [] };
  });
  getActivityCatalogue.mockResolvedValue(activities);
  addActivityToCatalogue.mockResolvedValue();
  bulkAddActivitiesToCatalogue.mockResolvedValue({ count: 2 });
  updateActivityInCatalogue.mockResolvedValue();
  deleteActivityFromCatalogue.mockResolvedValue();
}

describe("ActivityCatalogueManager characterization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupMocks();
  });

  test("filters by source, displays counts and point totals, and resets when source disappears", async () => {
    const h = createHarness();
    try {
      await h.render(<ActivityCatalogueManager db={{ id: "db1" }} classId="cls1" alertFn={jest.fn()} />);

      expect(h.container.textContent).toContain("Showing 3 of 3 activities · 16 pts");
      expect(h.container.textContent).toContain("Estadi (2 · 13 pts)");
      expect(h.container.textContent).toContain("Dinero (1 · 3 pts)");
      expect(h.container.textContent).toContain("Nova Star");
      expect(h.container.textContent).toContain("Coin Badge");

      const filterSelect = h.container.querySelector("#activitySourceFilter");
      await h.setField(filterSelect, "Estadi");
      expect(h.container.textContent).toContain("Showing 2 of 3 activities · 13 pts");
      expect(h.container.textContent).toContain("Muestreo Inicial");
      expect(h.container.textContent).not.toContain("Ahorro Base");

      await h.setField(filterSelect, "Dinero");
      expect(h.container.textContent).toContain("Showing 1 of 3 activities · 3 pts");
      expect(h.container.textContent).toContain("Ahorro Base");
    } finally {
      await h.cleanup();
    }
  });

  test("validates and creates an activity with exact service payload, and preserves draft when switching to bulk", async () => {
    const h = createHarness();
    try {
      await h.render(<ActivityCatalogueManager db={{ id: "db1" }} classId="cls1" alertFn={jest.fn()} />);
      await h.clickButton("+ Add Activity");

      const form = h.container.querySelector("form");
      // Missing IDs validation
      await h.submitForm(form);
      expect(h.container.textContent).toContain("Source ID and Activity ID are required.");
      expect(addActivityToCatalogue).not.toHaveBeenCalled();

      // Fill fields, choose "both" without card -> validation error
      await h.setField(h.container.querySelector('input[placeholder="e.g., mathquest"]'), "Estad2");
      await h.setField(h.container.querySelector('input[placeholder="e.g., algebra_01"]'), "T09");
      await h.setField(h.container.querySelector('input[placeholder="e.g., Algebra Challenge 1"]'), "Box Plot");
      await h.setField(h.container.querySelector("textarea"), "Quartiles task");
      await h.setField(h.container.querySelector('input[type="number"]'), "7");
      await h.setField(form.querySelector("select"), "both");
      await h.submitForm(form);
      expect(h.container.textContent).toContain("Please select a card for card rewards.");
      expect(addActivityToCatalogue).not.toHaveBeenCalled();

      // Switch to Bulk and back -> create draft preserved
      await h.clickButton("Bulk Upload / Presets");
      expect(h.container.textContent).toContain("Bulk Upload Activities to Selected Class");
      await h.clickButton("+ Add Activity");
      expect(h.container.querySelector('input[placeholder="e.g., mathquest"]').value).toBe("Estad2");
      expect(h.container.querySelector('input[placeholder="e.g., algebra_01"]').value).toBe("T09");

      // Select card and submit -> exact payload
      const cardSelect = h.container.querySelector("form").querySelectorAll("select")[1];
      await h.setField(cardSelect, "card_1");
      await h.submitForm(h.container.querySelector("form"));

      expect(addActivityToCatalogue).toHaveBeenCalledTimes(1);
      expect(addActivityToCatalogue).toHaveBeenCalledWith({
        db: { id: "db1" },
        classId: "cls1",
        activity: {
          sourceId: "Estad2",
          activityId: "T09",
          name: "Box Plot",
          description: "Quartiles task",
          pointsAwarded: 7,
          rewardType: "both",
          cardId: "card_1",
          isActive: true,
        },
      });
      expect(h.container.textContent).toContain("Activity added successfully!");
    } finally {
      await h.cleanup();
    }
  });

  test("edits an activity with validation, clears cardId when switching to points, and sends exact update payload", async () => {
    const h = createHarness();
    try {
      await h.render(<ActivityCatalogueManager db={{ id: "db1" }} classId="cls1" alertFn={jest.fn()} />);

      // Open Edit on second activity ("Dispersión", rewardType: "both", cardId: "card_1", isActive: false)
      const editBtns = Array.from(h.container.querySelectorAll("button")).filter((b) =>
        b.textContent.includes("Edit")
      );
      await act(async () => {
        editBtns[1].click();
      });

      expect(h.container.textContent).toContain("Editing Activity");
      expect(h.container.textContent).toContain("Estadi → A02");
      const editForm = h.container.querySelector("form");
      const cardSelect = editForm.querySelectorAll("select")[1];
      expect(cardSelect.value).toBe("card_1");

      // Clear cardId while "both" -> validation error
      await h.setField(cardSelect, "");
      await h.submitForm(editForm);
      expect(h.container.textContent).toContain("Please select a card for card rewards.");
      expect(updateActivityInCatalogue).not.toHaveBeenCalled();

      // Switch to points, blank name falls back to sourceId/activityId, toggle active
      await h.setField(editForm.querySelectorAll("select")[0], "points");
      await h.setField(editForm.querySelector('input[type="text"]'), "   ");
      await h.setField(editForm.querySelector("textarea"), "  Updated desc  ");
      await h.setField(editForm.querySelector('input[type="number"]'), "12");
      await act(async () => {
        editForm.querySelector("#editIsActive").click();
      });
      await h.submitForm(editForm);

      expect(updateActivityInCatalogue).toHaveBeenCalledTimes(1);
      expect(updateActivityInCatalogue).toHaveBeenCalledWith({
        db: { id: "db1" },
        classId: "cls1",
        sourceId: "Estadi",
        activityId: "A02",
        updates: {
          name: "Estadi/A02",
          description: "Updated desc",
          pointsAwarded: 12,
          rewardType: "points",
          cardId: null,
          isActive: true,
        },
      });
      expect(h.container.textContent).not.toContain("Editing Activity");
    } finally {
      await h.cleanup();
    }
  });

  test("toggles active state and respects window.confirm for permanent deletion", async () => {
    const h = createHarness();
    const confirmSpy = jest.spyOn(window, "confirm");
    try {
      await h.render(<ActivityCatalogueManager db={{ id: "db1" }} classId="cls1" alertFn={jest.fn()} />);

      // Disable first activity ("Muestreo Inicial")
      await h.clickButton("Disable");
      expect(updateActivityInCatalogue).toHaveBeenCalledWith({
        db: { id: "db1" },
        classId: "cls1",
        sourceId: "Estadi",
        activityId: "A01",
        updates: { isActive: false },
      });

      // Cancel delete -> does not call service
      confirmSpy.mockReturnValueOnce(false);
      await h.clickButton("Delete");
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(deleteActivityFromCatalogue).not.toHaveBeenCalled();

      // Confirm delete -> calls service with exact identifiers
      confirmSpy.mockReturnValueOnce(true);
      await h.clickButton("Delete");
      expect(deleteActivityFromCatalogue).toHaveBeenCalledWith({
        db: { id: "db1" },
        classId: "cls1",
        sourceId: "Estadi",
        activityId: "A01",
      });
      expect(h.container.textContent).toContain('Activity "Muestreo Inicial" deleted successfully!');
    } finally {
      confirmSpy.mockRestore();
      await h.cleanup();
    }
  });

  test("imports JSON in bulk panel, detects existing activity, adjusts selection/totals, and uploads selected rows", async () => {
    const h = createHarness();
    try {
      await h.render(<ActivityCatalogueManager db={{ id: "db1" }} classId="cls1" alertFn={jest.fn()} />);
      await h.clickButton("Bulk Upload / Presets");
      await h.clickButton("Paste JSON");

      const textarea = h.container.querySelector("textarea");
      // Invalid JSON error
      await h.setField(textarea, "{bad json");
      await h.clickButton("Parse JSON into Preview");
      expect(h.container.textContent).toContain("Invalid JSON:");

      // Valid JSON with 1 existing (Estadi/A01) and 1 new (NewSrc/N01)
      const json = JSON.stringify([
        { sourceId: "Estadi", activityId: "A01", name: "Existing Mod", pointsAwarded: 4, rewardType: "points" },
        { sourceId: "NewSrcExtra", activityId: "N01Long", name: "", pointsAwarded: 6, rewardType: "points" },
      ]);
      await h.setField(textarea, json);
      await h.clickButton("Parse JSON into Preview");

      expect(h.container.textContent).toContain("2/2 selected · Total: 10 pts");
      expect(h.container.textContent).toContain("update");
      expect(h.container.textContent).toContain("NewSrc/N01Lon");

      // Uncheck first row -> only 1 selected, total 6 pts
      const checkboxes = h.container.querySelectorAll('table tbody input[type="checkbox"]');
      await act(async () => {
        checkboxes[0].click();
      });
      expect(h.container.textContent).toContain("1/2 selected · Total: 6 pts");

      await h.clickButton("Select all");
      expect(h.container.textContent).toContain("2/2 selected · Total: 10 pts");

      await h.clickButton("Select none");
      expect(h.container.textContent).toContain("0/2 selected · Total: 0 pts");
      expect(h.findButton("Upload 0 Activities to Class").disabled).toBe(true);

      await h.clickButton("Select all");
      await h.clickButton("Upload 2 Activities to Class");

      expect(bulkAddActivitiesToCatalogue).toHaveBeenCalledTimes(1);
      expect(bulkAddActivitiesToCatalogue).toHaveBeenCalledWith({
        db: { id: "db1" },
        classId: "cls1",
        activities: [
          expect.objectContaining({
            sourceId: "Estadi",
            activityId: "A01",
            name: "Existing Mod",
            pointsAwarded: 4,
            existsInClass: true,
            selected: true,
          }),
          expect.objectContaining({
            sourceId: "NewSrc",
            activityId: "N01Lon",
            name: "NewSrc/N01Lon",
            pointsAwarded: 6,
            existsInClass: false,
            selected: true,
          }),
        ],
      });
      expect(h.container.textContent).toContain("Uploaded 2 activities to this class successfully!");
    } finally {
      await h.cleanup();
    }
  });

  test("generates student reward code via generateRewardCode, preserves sorted students, and copies to clipboard", async () => {
    const h = createHarness();
    const writeText = jest.fn().mockResolvedValue();
    const prevClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    try {
      await h.render(<ActivityCatalogueManager db={{ id: "db1" }} classId="cls1" alertFn={jest.fn()} />);
      await h.clickButton("Code");

      expect(h.container.textContent).toContain("Issue Student Activity Code");
      expect(h.container.textContent).toContain("Estadi → A01");

      const select = Array.from(h.container.querySelectorAll("select")).find((s) =>
        s.textContent.includes("-- Choose a student --")
      );
      const optionLabels = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
      expect(optionLabels).toEqual([
        "-- Choose a student --",
        "Alba (stu_a)",
        "Mateo (stu_b)",
      ]);

      const expectedCode = generateRewardCode("stu_a", "Estadi", "A01");
      await h.setField(select, "stu_a");
      expect(h.container.textContent).toContain(expectedCode);

      await h.clickButton("Copy Code");
      expect(writeText).toHaveBeenCalledWith(expectedCode);
      expect(h.container.textContent).toContain("✓ Copied!");

      // Closing modal keeps selectedStudentId if reopened for another activity, resetting copied indicator
      await act(async () => {
        h.container.querySelector("h4").closest("div").parentElement.querySelector("button").click();
      });
      expect(h.container.textContent).not.toContain("Issue Student Activity Code");

      const codeBtns = Array.from(h.container.querySelectorAll("button")).filter((b) =>
        b.textContent.includes("Code")
      );
      await act(async () => {
        codeBtns[2].click();
      });
      expect(h.container.textContent).toContain(generateRewardCode("stu_a", "Dinero", "H01"));
      expect(h.container.textContent).toContain("Copy Code");
    } finally {
      Object.defineProperty(navigator, "clipboard", {
        value: prevClipboard,
        configurable: true,
      });
      await h.cleanup();
    }
  });
});
