import React, { act } from "react";
import { createRoot } from "react-dom/client";
import CardCreateForm from "./CardCreateForm";
import CardEditModal from "./CardEditModal";
import LibraryCardRow from "./LibraryCardRow";
import ProfileRewardsTab from "../profile/tabs/ProfileRewardsTab";
import ManageStudentModal from "../students/ManageStudentModal";
import { buildUnifiedRewards } from "../../services/rewardService";
import { redeemIndividual, redeemGroup } from "../../services/studentRewardService";

function setNativeValue(element, value) {
  const valueSetter = Object.getOwnPropertyDescriptor(element, "value")?.set;
  const prototype = Object.getPrototypeOf(element);
  const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (prototypeValueSetter && valueSetter !== prototypeValueSetter) {
    prototypeValueSetter.call(element, value);
  } else if (valueSetter) {
    valueSetter.call(element, value);
  } else {
    element.value = value;
  }
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

function render(element) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    rerender(nextElement) {
      act(() => {
        root.render(nextElement);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe("Reward scope and progress", () => {
  test("CardCreateForm defaults rewardScope to individual and lets admin pick group or both", async () => {
    const onCreate = jest.fn().mockResolvedValue(true);
    const { container, unmount } = render(
      <CardCreateForm defaultCategory="rewards" onCreate={onCreate} />
    );

    const scopeSelect = container.querySelector('select[aria-label="Reward redemption type"]');
    expect(scopeSelect).not.toBeNull();
    expect(scopeSelect.value).toBe("individual");

    const titleInput = container.querySelector('input[placeholder="Title"]');
    act(() => {
      setNativeValue(titleInput, "Pizza Party");
      setNativeValue(scopeSelect, "both");
    });

    const addBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Add card")
    );
    await act(async () => {
      addBtn.click();
    });

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Pizza Party",
        category: "rewards",
        rewardScope: "both",
      })
    );
    // Resets to individual after creating
    expect(scopeSelect.value).toBe("individual");
    unmount();
  });

  test("CardEditModal loads existing rewardScope and saves updated value", () => {
    const onSave = jest.fn();
    const { container, unmount } = render(
      <CardEditModal
        card={{ id: "r1", title: "Movie", category: "rewards", points: 100, rewardScope: "group" }}
        onClose={() => {}}
        onSave={onSave}
      />
    );

    const scopeSelect = container.querySelector('select[aria-label="Reward redemption type"]');
    expect(scopeSelect.value).toBe("group");

    act(() => {
      setNativeValue(scopeSelect, "both");
    });

    const saveBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Save changes")
    );
    act(() => {
      saveBtn.click();
    });

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "rewards",
        rewardScope: "both",
      })
    );
    unmount();
  });

  test("LibraryCardRow hides progress for locked-out guests and never prints 'Cost'", () => {
    const card = { id: "r1", title: "Homework Pass", category: "rewards", points: 25, rewardScope: "individual" };
    const { container, unmount } = render(
      <LibraryCardRow c={card} mode="guest" activeStudent={null} classTotalPoints={80} />
    );

    expect(container.textContent).toContain("Homework Pass");
    expect(container.textContent).toContain("25 pts");
    expect(container.textContent).not.toContain("Cost");
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    unmount();
  });

  test("LibraryCardRow renders green individual, orange group, and toggleable both bars", () => {
    const student = { id: "s1", currentPoints: 15 };
    const indCard = { id: "r1", title: "Seat Pick", category: "rewards", points: 20, rewardScope: "individual" };
    const grpCard = { id: "r2", title: "Class Game", category: "rewards", points: 100, rewardScope: "group" };
    const bothCard = { id: "r3", title: "No Quiz", category: "rewards", points: 50, rewardScope: "both" };

    // Individual
    const viewInd = render(
      <LibraryCardRow c={indCard} mode="guest" activeStudent={student} classTotalPoints={80} />
    );
    expect(viewInd.container.textContent).toContain("15 / 20 pts");
    expect(viewInd.container.textContent).not.toContain("Cost");
    expect(viewInd.container.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(viewInd.container.querySelector('[aria-label="Toggle reward progress view"]')).toBeNull();
    expect(viewInd.container.querySelector('[role="progressbar"]').style.background).toBe("rgb(220, 252, 231)");
    viewInd.unmount();

    // Group
    const viewGrp = render(
      <LibraryCardRow c={grpCard} mode="guest" activeStudent={student} classTotalPoints={80} />
    );
    expect(viewGrp.container.textContent).toContain("80 / 100 pts");
    expect(viewGrp.container.querySelector('[aria-label="Toggle reward progress view"]')).toBeNull();
    expect(viewGrp.container.querySelector('[role="progressbar"]').style.background).toBe("rgb(255, 237, 213)");
    viewGrp.unmount();

    // Both: starts on group, toggles to individual
    const viewBoth = render(
      <LibraryCardRow c={bothCard} mode="guest" activeStudent={student} classTotalPoints={80} />
    );
    expect(viewBoth.container.textContent).toContain("80 / 50 pts");
    expect(viewBoth.container.textContent).toContain("✓");
    expect(viewBoth.container.querySelector('[role="progressbar"]').style.background).toBe("rgb(255, 237, 213)");

    const indBtn = Array.from(viewBoth.container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Individual")
    );
    act(() => {
      indBtn.click();
    });
    expect(viewBoth.container.textContent).toContain("15 / 50 pts");
    expect(viewBoth.container.querySelector('[role="progressbar"]').style.background).toBe("rgb(220, 252, 231)");
    viewBoth.unmount();
  });

  test("LibraryCardRow handles admin no-student, negative balance, zero cost, and locked evolution reward", () => {
    const indCard = { id: "r1", title: "Ind", category: "rewards", points: 20, rewardScope: "individual" };
    const bothCard = { id: "r2", title: "Both", category: "rewards", points: 20, rewardScope: "both" };
    const zeroCard = { id: "r3", title: "Free", category: "rewards", points: 0, rewardScope: "individual" };
    const evoCard = {
      id: "r4",
      title: "Evo Reward",
      category: "rewards",
      points: 10,
      rewardScope: "individual",
      evolution: { isEvolution: true, baseCardId: "b1", requiredCopies: 1 },
    };

    // Admin with no student selected sees group progress on both, nothing on individual
    const adminInd = render(
      <LibraryCardRow c={indCard} mode="admin" activeStudentForRewards={null} classTotalPoints={40} />
    );
    expect(adminInd.container.querySelector('[role="progressbar"]')).toBeNull();
    adminInd.unmount();

    const adminBoth = render(
      <LibraryCardRow c={bothCard} mode="admin" activeStudentForRewards={null} classTotalPoints={40} />
    );
    expect(adminBoth.container.textContent).toContain("40 / 20 pts");
    expect(adminBoth.container.querySelector('[aria-label="Toggle reward progress view"]')).toBeNull();
    adminBoth.unmount();

    // Negative balance shows negative number and bar at 0%
    const negView = render(
      <LibraryCardRow
        c={indCard}
        mode="guest"
        activeStudent={{ id: "s1", currentPoints: -4 }}
        classTotalPoints={40}
      />
    );
    expect(negView.container.textContent).toContain("-4 / 20 pts");
    const negBar = negView.container.querySelector('[role="progressbar"]');
    expect(negBar.firstChild.style.width).toBe("0%");
    negView.unmount();

    // Zero cost hides bar
    const zeroView = render(
      <LibraryCardRow
        c={zeroCard}
        mode="guest"
        activeStudent={{ id: "s1", currentPoints: 10 }}
        classTotalPoints={40}
      />
    );
    expect(zeroView.container.textContent).toContain("0 pts");
    expect(zeroView.container.querySelector('[role="progressbar"]')).toBeNull();
    zeroView.unmount();

    // Locked evolution hides bar
    const evoView = render(
      <LibraryCardRow
        c={evoCard}
        mode="guest"
        activeStudent={{ id: "s1", currentPoints: 50, unlockedEvolutionIds: [] }}
        classTotalPoints={40}
      />
    );
    expect(evoView.container.querySelector('[role="progressbar"]')).toBeNull();
    expect(evoView.container.textContent).toContain("10 pts");
    evoView.unmount();
  });

  test("ProfileRewardsTab shows disabled button for group-only rewards and toggle for both", () => {
    const cards = [
      { id: "r_grp", title: "Class Movie", category: "rewards", points: 100, rewardScope: "group" },
      { id: "r_both", title: "Bonus Time", category: "rewards", points: 40, rewardScope: "both" },
    ];
    const rewards = buildUnifiedRewards(cards, []);
    const cardsMap = new Map(cards.map((c) => [c.id, c]));
    const student = { id: "s1", currentPoints: 12 };

    const { container, unmount } = render(
      <ProfileRewardsTab
        mode="guest"
        student={student}
        rewards={rewards}
        allCards={cards}
        cardsMap={cardsMap}
        currentPoints={12}
        classTotalPoints={65}
        displayFlagValue="A"
        onRedeemReward={() => {}}
      />
    );

    expect(container.textContent).toContain("65 / 100 pts");
    const groupDisabledBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Group reward (redeem as a class)")
    );
    expect(groupDisabledBtn).not.toBeNull();
    expect(groupDisabledBtn.disabled).toBe(true);

    // Both reward defaults to group
    expect(container.textContent).toContain("65 / 40 pts");
    const indBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent.includes("Individual")
    );
    act(() => {
      indBtn.click();
    });
    expect(container.textContent).toContain("12 / 40 pts");
    unmount();
  });

  test("ManageStudentModal disables disallowed radio buttons and auto-switches redeemMode", () => {
    const student = { id: "s1", name: "Alice", currentPoints: 50, cards: [], streaks: {} };
    const rewards = [
      { id: "r_ind", title: "Ind Reward", cost: 10, rewardScope: "individual" },
      { id: "r_grp", title: "Grp Reward", cost: 20, rewardScope: "group" },
      { id: "r_both", title: "Both Reward", cost: 30, rewardScope: "both" },
    ];

    const { container, unmount } = render(
      <ManageStudentModal
        student={student}
        classId="c1"
        students={[student]}
        cards={[]}
        rewards={rewards}
        streakConfigs={[]}
        onClose={() => {}}
        onDeleteStudent={() => {}}
        onQuickAddPoints={() => {}}
        onChangeStreak={() => {}}
        onAddStreak={() => {}}
        onRemoveStreak={() => {}}
        onEditStreak={() => {}}
        onResetStreak={() => {}}
        onGiveCard={() => {}}
        onRemoveOwnedCards={() => {}}
        onRedeemIndividual={() => {}}
        onRedeemGroup={() => {}}
        setCardPreview={() => {}}
      />
    );

    const radios = Array.from(container.querySelectorAll('input[type="radio"][name="redeemMode"]'));
    const [indRadio, grpRadio] = radios;
    const rewardSelect = Array.from(container.querySelectorAll("select")).find((s) =>
      s.textContent.includes("Ind Reward")
    );

    // Individual-only disables Group
    act(() => {
      setNativeValue(rewardSelect, "r_ind");
    });
    expect(indRadio.disabled).toBe(false);
    expect(grpRadio.disabled).toBe(true);
    expect(indRadio.checked).toBe(true);

    // Group-only disables Individual and auto-switches to Group
    act(() => {
      setNativeValue(rewardSelect, "r_grp");
    });
    expect(indRadio.disabled).toBe(true);
    expect(grpRadio.disabled).toBe(false);
    expect(grpRadio.checked).toBe(true);

    // Both enables both
    act(() => {
      setNativeValue(rewardSelect, "r_both");
    });
    expect(indRadio.disabled).toBe(false);
    expect(grpRadio.disabled).toBe(false);
    unmount();
  });

  test("service guards block disallowed rewardScope redemptions", async () => {
    const alertFn = jest.fn();
    const students = [{ id: "s1", name: "Alice", currentPoints: 100, cards: [] }];
    const rewards = [
      { id: "r_ind", title: "Ind Only", cost: 10, rewardScope: "individual" },
      { id: "r_grp", title: "Grp Only", cost: 10, rewardScope: "group" },
    ];

    const indRes = await redeemIndividual({
      db: {},
      classId: "c1",
      studentId: "s1",
      rewardId: "r_grp",
      rewards,
      students,
      cards: [],
      alertFn,
    });
    expect(indRes).toBe(false);
    expect(alertFn).toHaveBeenCalledWith(expect.stringContaining("group-only"));

    const grpRes = await redeemGroup({
      db: {},
      classId: "c1",
      rewardId: "r_ind",
      participants: [["s1", 10]],
      rewards,
      students,
      cards: [],
      alertFn,
    });
    expect(grpRes).toBe(false);
    expect(alertFn).toHaveBeenCalledWith(expect.stringContaining("individual-only"));
  });

  test("buildUnifiedRewards defaults missing rewardScope to individual and preserves explicit values", () => {
    const unified = buildUnifiedRewards(
      [
        { id: "c1", title: "Default", category: "rewards", points: 10 },
        { id: "c2", title: "Group", category: "rewards", points: 20, rewardScope: "group" },
        { id: "c3", title: "Both", category: "rewards", points: 30, rewardScope: "both" },
      ],
      [{ id: "leg1", title: "Legacy", cost: 15 }]
    );

    expect(unified.find((r) => r.id === "c1").rewardScope).toBe("individual");
    expect(unified.find((r) => r.id === "c2").rewardScope).toBe("group");
    expect(unified.find((r) => r.id === "c3").rewardScope).toBe("both");
    expect(unified.find((r) => r.id === "leg1").rewardScope).toBe("individual");
  });
});
