import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ManageStudentModal from "./ManageStudentModal";

function setReactInputValue(input, value) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  ).set;
  nativeSetter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function setReactSelectValue(select, value) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    "value"
  ).set;
  nativeSetter.call(select, value);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("ManageStudentModal group reward decimal total", () => {
  let prevActEnv;
  let container;
  let root;

  beforeEach(() => {
    prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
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
    global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  });

  test("sums decimal group shares without floating-point drift and highlights exact match green", async () => {
    const students = [
      { id: "stu_1", name: "Ana", currentPoints: 20, xp: 10.300000000000002, cards: [] },
      { id: "stu_2", name: "Luis", currentPoints: 20, xp: 0, cards: [] },
      { id: "stu_3", name: "Mia", currentPoints: 20, xp: 0, cards: [] },
    ];
    const rewards = [{ id: "rew_1", title: "Group Prize", cost: 25.3, rewardScope: "both" }];

    await act(async () => {
      root.render(
        <ManageStudentModal
          student={students[0]}
          classId="class_1"
          students={students}
          cards={[]}
          rewards={rewards}
          streakConfigs={[]}
          mode="admin"
          onEditStudent={jest.fn()}
          onClose={jest.fn()}
          onDeleteStudent={jest.fn()}
          onGiveCard={jest.fn()}
          onRemoveOne={jest.fn()}
          onRemoveAll={jest.fn()}
          onRedeemIndividual={jest.fn()}
          onRedeemGroup={jest.fn()}
          setCardPreview={jest.fn()}
        />
      );
    });

    // Header XP should also format cleanly without float drift
    expect(container.textContent).toContain("10.3");
    expect(container.textContent).not.toContain("10.300000000000002");

    const rewardSelect = container.querySelector("select");
    await act(async () => {
      setReactSelectValue(rewardSelect, "rew_1");
    });

    const groupRadio = Array.from(container.querySelectorAll('input[type="radio"]'))[1];
    await act(async () => {
      groupRadio.click();
    });

    const shareInputs = Array.from(
      container.querySelectorAll('input[type="number"][placeholder="0"]')
    );
    expect(shareInputs).toHaveLength(3);

    await act(async () => {
      setReactInputValue(shareInputs[0], "12.3");
      setReactInputValue(shareInputs[1], "12.7");
      setReactInputValue(shareInputs[2], "0.3");
    });

    // 12.3 + 12.7 + 0.3 in raw JS float is 25.299999999999997; must render 25.3 and match requiredCost
    expect(container.textContent).toContain("Current total: 25.3");
    expect(container.textContent).not.toContain("25.299999999");

    const pills = Array.from(container.querySelectorAll(".pill"));
    const totalPill = pills.find((p) => p.textContent === "25.3");
    expect(totalPill).toBeTruthy();
    expect(totalPill.style.background).toBe("rgb(220, 252, 231)");
  });
});
