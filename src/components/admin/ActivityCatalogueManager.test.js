import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { collection, getDocs } from "firebase/firestore";
import { getActivityCatalogue } from "../../services/rewardCodeService.js";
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

describe("ActivityCatalogueManager bulk upload presets", () => {
  let container;
  let root;

  beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    collection.mockReturnValue({});
    getDocs.mockResolvedValue({ docs: [] });
    getActivityCatalogue.mockResolvedValue([]);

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

  test("shows only Statistics MYP5 Completed preset and Paste JSON, and loads the 5 completed counters", async () => {
    await act(async () => {
      root.render(<ActivityCatalogueManager db={{}} classId="class1" alertFn={jest.fn()} />);
    });

    const bulkBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Bulk Upload")
    );
    expect(bulkBtn).toBeTruthy();

    await act(async () => {
      bulkBtn.click();
    });

    const text = container.textContent;
    expect(text).toContain("Statistics MYP5 Completed (5 · 10 pts)");
    expect(text).toContain("Paste JSON");
    expect(text).not.toContain("Probability (");
    expect(text).not.toContain("Both 4º Packs");
    expect(text).not.toContain("Rationals 3º ESO");

    const presetBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Statistics MYP5 Completed")
    );
    await act(async () => {
      presetBtn.click();
    });

    const updatedText = container.textContent;
    expect(updatedText).toContain("5/5 selected · Total: 10 pts");
    for (const id of ["cstRvC", "cstPsC", "cstRtC", "cstInC", "cstCoC"]) {
      expect(updatedText).toContain(`Estadi/${id}`);
    }
  });
});
