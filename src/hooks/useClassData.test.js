import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import useClassData from "./useClassData";

const mockListenersByPath = new Map();
const mockSubscribeCallsByPath = new Map();

jest.mock("firebase/firestore", () => ({
  collection: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  onSnapshot: jest.fn(),
}));

function makeSnap(docs) {
  return {
    forEach: (cb) => {
      docs.forEach((doc) =>
        cb({
          id: doc.id,
          data: () => doc.data,
        })
      );
    },
  };
}

describe("useClassData loading synchronization", () => {
  let prevActEnv;
  let container;
  let root;

  beforeEach(() => {
    mockListenersByPath.clear();
    mockSubscribeCallsByPath.clear();
    collection.mockImplementation((_db, path) => ({ path }));
    orderBy.mockImplementation((field, dir) => ({ field, dir }));
    query.mockImplementation((colRef, orderArg) => ({ path: colRef.path, orderArg }));
    onSnapshot.mockImplementation((q, onNext, onError) => {
      const path = q.path;
      mockSubscribeCallsByPath.set(path, (mockSubscribeCallsByPath.get(path) || 0) + 1);
      mockListenersByPath.set(path, { onNext, onError });
      return () => {
        if (mockListenersByPath.get(path)?.onNext === onNext) {
          mockListenersByPath.delete(path);
        }
      };
    });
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

  test("marks students, cards, and rewards loading synchronously on class selection and avoids re-subscribing on class metadata updates", async () => {
    const snapshots = [];
    const mockDb = {};

    function Harness({ activeClassId }) {
      const state = useClassData({ db: mockDb, activeClassId });
      snapshots.push({
        activeClassId,
        loadingClasses: state.loadingClasses,
        loadingStudents: state.loadingStudents,
        loadingCards: state.loadingCards,
        loadingRewards: state.loadingRewards,
        studentsCount: state.students.length,
        cardsCount: state.cards.length,
        rewardsCount: state.rewards.length,
      });
      return null;
    }

    await act(async () => {
      root.render(<Harness activeClassId={null} />);
    });

    expect(snapshots[snapshots.length - 1]).toMatchObject({
      activeClassId: null,
      loadingClasses: true,
      loadingStudents: false,
      loadingCards: false,
      loadingRewards: false,
    });

    await act(async () => {
      mockListenersByPath.get("classes").onNext(
        makeSnap([
          {
            id: "class_1",
            data: { name: "MYP 5 C", studyPosts: [{ id: "sp1", title: "Old Post", createdAt: 1000 }] },
          },
          {
            id: "class_2",
            data: { name: "MYP 4 B", studyPosts: [] },
          },
        ])
      );
    });

    expect(snapshots[snapshots.length - 1].loadingClasses).toBe(false);

    snapshots.length = 0;
    await act(async () => {
      root.render(<Harness activeClassId="class_1" />);
    });

    expect(snapshots[0]).toMatchObject({
      activeClassId: "class_1",
      loadingStudents: true,
      loadingCards: true,
      loadingRewards: true,
    });
    expect(snapshots[snapshots.length - 1]).toMatchObject({
      activeClassId: "class_1",
      loadingStudents: true,
      loadingCards: true,
      loadingRewards: true,
    });

    await act(async () => {
      mockListenersByPath.get("classes/class_1/students").onNext(
        makeSnap([{ id: "s1", data: { name: "Ana" } }])
      );
    });

    expect(snapshots[snapshots.length - 1]).toMatchObject({
      loadingStudents: false,
      loadingCards: true,
      loadingRewards: true,
      studentsCount: 1,
    });

    await act(async () => {
      mockListenersByPath.get("classes/class_1/cards").onNext(
        makeSnap([{ id: "c1", data: { title: "Card 1" } }])
      );
      mockListenersByPath.get("classes/class_1/rewards").onNext(
        makeSnap([{ id: "r1", data: { title: "Reward 1", cost: 5 } }])
      );
    });

    expect(snapshots[snapshots.length - 1]).toMatchObject({
      loadingStudents: false,
      loadingCards: false,
      loadingRewards: false,
      studentsCount: 1,
      cardsCount: 1,
      rewardsCount: 1,
    });

    const studentsSubCountBefore = mockSubscribeCallsByPath.get("classes/class_1/students");
    const cardsSubCountBefore = mockSubscribeCallsByPath.get("classes/class_1/cards");
    const rewardsSubCountBefore = mockSubscribeCallsByPath.get("classes/class_1/rewards");

    await act(async () => {
      mockListenersByPath.get("classes").onNext(
        makeSnap([
          {
            id: "class_1",
            data: {
              name: "MYP 5 C",
              studyPosts: [
                { id: "sp1", title: "Old Post", createdAt: 1000 },
                { id: "sp2", title: "New Post", createdAt: 2000 },
              ],
            },
          },
          {
            id: "class_2",
            data: { name: "MYP 4 B", studyPosts: [] },
          },
        ])
      );
    });

    expect(mockSubscribeCallsByPath.get("classes/class_1/students")).toBe(studentsSubCountBefore);
    expect(mockSubscribeCallsByPath.get("classes/class_1/cards")).toBe(cardsSubCountBefore);
    expect(mockSubscribeCallsByPath.get("classes/class_1/rewards")).toBe(rewardsSubCountBefore);
    expect(snapshots[snapshots.length - 1]).toMatchObject({
      loadingStudents: false,
      loadingCards: false,
      loadingRewards: false,
    });

    snapshots.length = 0;
    await act(async () => {
      root.render(<Harness activeClassId="class_2" />);
    });

    expect(snapshots[0]).toMatchObject({
      activeClassId: "class_2",
      loadingStudents: true,
      loadingCards: true,
      loadingRewards: true,
    });
  });
});
