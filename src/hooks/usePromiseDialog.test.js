import React, { act } from "react";
import { createRoot } from "react-dom/client";
import usePromiseDialog from "./usePromiseDialog";

function mountHook(hookFn) {
  const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const result = { current: null };

  function Harness() {
    result.current = hookFn();
    return null;
  }

  const mount = async () => {
    await act(async () => {
      root.render(<Harness />);
    });
  };

  const cleanup = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  };

  return { result, mount, cleanup };
}

describe("usePromiseDialog", () => {
  test("starts closed, opens with payload + resolve, and keeps action references stable", async () => {
    const h = mountHook(() => usePromiseDialog());
    try {
      await h.mount();
      expect(h.result.current.request).toBeNull();

      const { open: open1, update: update1, resolve: resolve1 } = h.result.current;

      let promise;
      await act(async () => {
        promise = h.result.current.open({ title: "Rename", value: "A" });
      });

      expect(h.result.current.request.title).toBe("Rename");
      expect(h.result.current.request.value).toBe("A");
      expect(typeof h.result.current.request.resolve).toBe("function");
      expect(h.result.current.open).toBe(open1);
      expect(h.result.current.update).toBe(update1);
      expect(h.result.current.resolve).toBe(resolve1);

      await act(async () => {
        resolve1("B");
      });

      await expect(promise).resolves.toBe("B");
      expect(h.result.current.request).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("functional updates accumulate without resolving promise and ignore updates when closed", async () => {
    const h = mountHook(() => usePromiseDialog());
    try {
      await h.mount();

      // Update while closed is a no-op
      await act(async () => {
        h.result.current.update((cur) => ({ ...cur, selectedIds: ["x"] }));
      });
      expect(h.result.current.request).toBeNull();

      let settled = false;
      let promise;
      await act(async () => {
        promise = h.result.current.open({ selectedIds: ["a"] });
        promise.then(() => {
          settled = true;
        });
      });

      const originalResolve = h.result.current.request.resolve;

      // Two back-to-back functional updates in the same act batch must both apply
      await act(async () => {
        h.result.current.update((cur) => ({
          ...cur,
          selectedIds: [...cur.selectedIds, "b"],
        }));
        h.result.current.update((cur) => ({
          ...cur,
          selectedIds: [...cur.selectedIds, "c"],
        }));
      });

      expect(settled).toBe(false);
      expect(h.result.current.request.selectedIds).toEqual(["a", "b", "c"]);
      expect(h.result.current.request.resolve).toBe(originalResolve);

      await act(async () => {
        h.result.current.resolve(h.result.current.request.selectedIds);
      });

      await expect(promise).resolves.toEqual(["a", "b", "c"]);
      expect(h.result.current.request).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("preserves exact resolution values for undefined, null, empty array, and empty string, settling only once", async () => {
    const h = mountHook(() => usePromiseDialog());
    try {
      await h.mount();

      // Safe resolve when idle
      await act(async () => {
        h.result.current.resolve("ignored");
      });
      expect(h.result.current.request).toBeNull();

      const cases = [
        { first: undefined, second: [] },
        { first: [], second: undefined },
        { first: null, second: "later" },
        { first: "", second: "non-empty" },
      ];

      for (const testCase of cases) {
        let p;
        await act(async () => {
          p = h.result.current.open({ marker: "fresh" });
        });
        await act(async () => {
          h.result.current.resolve(testCase.first);
          h.result.current.resolve(testCase.second);
        });
        const resolved = await p;
        expect(resolved).toEqual(testCase.first);
        expect(h.result.current.request).toBeNull();
      }
    } finally {
      await h.cleanup();
    }
  });

  test("reopening starts with fresh state and sequential requests resolve in order", async () => {
    const h = mountHook(() => usePromiseDialog());
    try {
      await h.mount();

      let p1;
      await act(async () => {
        p1 = h.result.current.open({ step: 1, extra: "stale" });
      });
      await act(async () => {
        h.result.current.resolve("done-1");
      });
      await expect(p1).resolves.toBe("done-1");

      let p2;
      await act(async () => {
        p2 = h.result.current.open({ step: 2 });
      });
      expect(h.result.current.request.step).toBe(2);
      expect("extra" in h.result.current.request).toBe(false);

      await act(async () => {
        h.result.current.resolve("done-2");
      });
      await expect(p2).resolves.toBe("done-2");

      // Sequential async loop (bulk workflow)
      const results = [];
      let loopPromise;
      await act(async () => {
        loopPromise = (async () => {
          for (const item of ["Ana", "Leo", "Mia"]) {
            results.push(await h.result.current.open({ student: item }));
          }
        })();
      });

      for (const item of ["Ana", "Leo", "Mia"]) {
        await act(async () => {
          await Promise.resolve();
        });
        expect(h.result.current.request.student).toBe(item);
        await act(async () => {
          h.result.current.resolve(`scheduled-${item}`);
        });
      }

      await loopPromise;
      expect(results).toEqual(["scheduled-Ana", "scheduled-Leo", "scheduled-Mia"]);
      expect(h.result.current.request).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("independent hook instances do not interfere with each other", async () => {
    const h = mountHook(() => ({
      first: usePromiseDialog(),
      second: usePromiseDialog(),
    }));
    try {
      await h.mount();

      let p1;
      let p2;
      await act(async () => {
        p1 = h.result.current.first.open({ name: "first" });
        p2 = h.result.current.second.open({ name: "second" });
      });

      expect(h.result.current.first.request.name).toBe("first");
      expect(h.result.current.second.request.name).toBe("second");

      await act(async () => {
        h.result.current.first.resolve(null);
      });

      await expect(p1).resolves.toBeNull();
      expect(h.result.current.first.request).toBeNull();
      expect(h.result.current.second.request.name).toBe("second");

      await act(async () => {
        h.result.current.second.resolve(["c_1"]);
      });

      await expect(p2).resolves.toEqual(["c_1"]);
      expect(h.result.current.second.request).toBeNull();
    } finally {
      await h.cleanup();
    }
  });
});
