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

  test("shows no predefined pack buttons and keeps Paste JSON in Bulk Upload", async () => {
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
    expect(text).toContain("Paste JSON");
    expect(text).not.toContain("Statistics MYP5 Completed");
    expect(text).not.toContain("Probability (");
    expect(text).not.toContain("Both 4º Packs");
    expect(text).not.toContain("Rationals 3º ESO");
  });
});
