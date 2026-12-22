import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ClassTextPromptModal from "./ClassTextPromptModal";

function setNativeInputValue(input, nextValue) {
  const valueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value"
  ).set;
  valueSetter.call(input, nextValue);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function createHarness() {
  const prevActEnv = global.IS_REACT_ACT_ENVIRONMENT;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  const render = async (element) => {
    await act(async () => {
      root.render(element);
    });
  };

  const cleanup = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    global.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  };

  const type = async (input, nextValue) => {
    await act(async () => {
      setNativeInputValue(input, nextValue);
    });
  };

  const pressKey = async (element, key) => {
    await act(async () => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  };

  const clickButton = async (label) => {
    const btn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent.trim() === label
    );
    expect(btn).toBeTruthy();
    await act(async () => {
      btn.click();
    });
    return btn;
  };

  return { container, render, cleanup, type, pressKey, clickButton };
}

const ARCHIVE_DESCRIPTION = (
  <p className="muted">
    Enter the complete archive URL, including <strong>https://</strong>. Leaving it empty cancels the action.
  </p>
);

describe("ClassTextPromptModal", () => {
  test("rename variant renders expected semantics, initial value, autofocus, and submits edited value via Save button", async () => {
    const h = createHarness();
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    try {
      await h.render(
        <ClassTextPromptModal
          titleId="rename-class-title"
          title="Rename class"
          initialValue="4º ESO A"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );

      const backdrop = h.container.querySelector(".modal-backdrop");
      const dialog = h.container.querySelector(".feedback-dialog");
      const heading = h.container.querySelector("#rename-class-title");
      const input = h.container.querySelector("input");

      expect(backdrop.getAttribute("role")).toBe("presentation");
      expect(dialog.getAttribute("role")).toBe("dialog");
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      expect(dialog.getAttribute("aria-labelledby")).toBe("rename-class-title");
      expect(heading.textContent).toBe("Rename class");
      expect(h.container.querySelector("form")).toBeNull();
      expect(input.getAttribute("type")).toBeNull();
      expect(input.getAttribute("placeholder")).toBeNull();
      expect(input.value).toBe("4º ESO A");
      expect(document.activeElement).toBe(input);

      await h.type(input, "  4º ESO B  ");
      await h.clickButton("Save");

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith("  4º ESO B  ");
      expect(onCancel).not.toHaveBeenCalled();
    } finally {
      await h.cleanup();
    }
  });

  test("rename variant submits via Enter and cancels via Cancel button exactly once", async () => {
    const h = createHarness();
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    try {
      await h.render(
        <ClassTextPromptModal
          titleId="rename-class-title"
          title="Rename class"
          initialValue="Math 1"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );

      const input = h.container.querySelector("input");
      await h.type(input, "Math 2");
      await h.pressKey(input, "Enter");

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith("Math 2");
      expect(onCancel).not.toHaveBeenCalled();

      await h.pressKey(input, "Escape");
      expect(onCancel).not.toHaveBeenCalled();

      await h.clickButton("Cancel");
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledTimes(1);
    } finally {
      await h.cleanup();
    }
  });

  test("archive variant renders url input, placeholder, explanatory text, empty initial value, and submits without native form validation", async () => {
    const h = createHarness();
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    try {
      await h.render(
        <ClassTextPromptModal
          titleId="archive-class-title"
          title="End class activity"
          description={ARCHIVE_DESCRIPTION}
          initialValue=""
          inputType="url"
          placeholder="https://example.com/archive"
          confirmLabel="End activity"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );

      const dialog = h.container.querySelector(".feedback-dialog");
      const heading = h.container.querySelector("#archive-class-title");
      const description = h.container.querySelector("p.muted");
      const input = h.container.querySelector("input");

      expect(dialog.getAttribute("role")).toBe("dialog");
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      expect(dialog.getAttribute("aria-labelledby")).toBe("archive-class-title");
      expect(heading.textContent).toBe("End class activity");
      expect(description.textContent).toBe(
        "Enter the complete archive URL, including https://. Leaving it empty cancels the action."
      );
      expect(description.querySelector("strong").textContent).toBe("https://");
      expect(h.container.querySelector("form")).toBeNull();
      expect(input.getAttribute("type")).toBe("url");
      expect(input.getAttribute("placeholder")).toBe("https://example.com/archive");
      expect(input.value).toBe("");
      expect(document.activeElement).toBe(input);

      await h.type(input, "not-a-valid-url");
      await h.clickButton("End activity");
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith("not-a-valid-url");

      await h.type(input, "https://archive.example/2026");
      await h.pressKey(input, "Enter");
      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(onSubmit).toHaveBeenLastCalledWith("https://archive.example/2026");
      expect(onCancel).not.toHaveBeenCalled();
    } finally {
      await h.cleanup();
    }
  });

  test("preserves empty string submission for both button click and Enter", async () => {
    const h = createHarness();
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    try {
      await h.render(
        <ClassTextPromptModal
          titleId="archive-class-title"
          title="End class activity"
          initialValue=""
          inputType="url"
          placeholder="https://example.com/archive"
          confirmLabel="End activity"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );

      const input = h.container.querySelector("input");
      await h.clickButton("End activity");
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenLastCalledWith("");

      await h.pressKey(input, "Enter");
      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(onSubmit).toHaveBeenLastCalledWith("");
      expect(onCancel).not.toHaveBeenCalled();
    } finally {
      await h.cleanup();
    }
  });

  test("resets input state when reopened after cancellation or submission", async () => {
    const h = createHarness();
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    try {
      // Open, edit, cancel
      await h.render(
        <ClassTextPromptModal
          isOpen={true}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="Original Name"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
      await h.type(h.container.querySelector("input"), "Unsaved Draft");
      await h.clickButton("Cancel");
      expect(onCancel).toHaveBeenCalledTimes(1);

      // Close
      await h.render(
        <ClassTextPromptModal
          isOpen={false}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="Original Name"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
      expect(h.container.querySelector(".feedback-dialog")).toBeNull();

      // Reopen with same initial value -> draft discarded
      await h.render(
        <ClassTextPromptModal
          isOpen={true}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="Original Name"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
      expect(h.container.querySelector("input").value).toBe("Original Name");

      // Edit, submit, close, reopen -> draft discarded
      await h.type(h.container.querySelector("input"), "Submitted Draft");
      await h.clickButton("Save");
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith("Submitted Draft");

      await h.render(
        <ClassTextPromptModal
          isOpen={false}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="Original Name"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
      await h.render(
        <ClassTextPromptModal
          isOpen={true}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="Original Name"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
      expect(h.container.querySelector("input").value).toBe("Original Name");
    } finally {
      await h.cleanup();
    }
  });

  test("switches directly between rename and archive variants without stale input data", async () => {
    const h = createHarness();
    const onRenameSubmit = jest.fn();
    const onArchiveSubmit = jest.fn();
    try {
      await h.render(
        <ClassTextPromptModal
          isOpen={true}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="3º ESO A"
          confirmLabel="Save"
          onSubmit={onRenameSubmit}
          onCancel={jest.fn()}
        />
      );
      await h.type(h.container.querySelector("input"), "Edited Rename");
      expect(h.container.querySelector("input").value).toBe("Edited Rename");

      // Switch directly to archive variant without unmounting
      await h.render(
        <ClassTextPromptModal
          isOpen={true}
          titleId="archive-class-title"
          title="End class activity"
          description={ARCHIVE_DESCRIPTION}
          initialValue=""
          inputType="url"
          placeholder="https://example.com/archive"
          confirmLabel="End activity"
          onSubmit={onArchiveSubmit}
          onCancel={jest.fn()}
        />
      );
      const archiveInput = h.container.querySelector("input");
      expect(archiveInput.value).toBe("");
      expect(archiveInput.getAttribute("type")).toBe("url");
      expect(h.container.querySelector("#archive-class-title").textContent).toBe(
        "End class activity"
      );

      await h.type(archiveInput, "https://archive.example/3eso");
      await h.render(
        <ClassTextPromptModal
          isOpen={true}
          titleId="rename-class-title"
          title="Rename class"
          initialValue="3º ESO B"
          confirmLabel="Save"
          onSubmit={onRenameSubmit}
          onCancel={jest.fn()}
        />
      );
      const renameInput = h.container.querySelector("input");
      expect(renameInput.value).toBe("3º ESO B");
      expect(renameInput.getAttribute("type")).toBeNull();
      expect(h.container.querySelector("p.muted")).toBeNull();
    } finally {
      await h.cleanup();
    }
  });

  test("does not close or invoke callbacks when clicking modal backdrop", async () => {
    const h = createHarness();
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    try {
      await h.render(
        <ClassTextPromptModal
          titleId="rename-class-title"
          title="Rename class"
          initialValue="History"
          confirmLabel="Save"
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );

      await act(async () => {
        h.container.querySelector(".modal-backdrop").click();
      });

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
      expect(h.container.querySelector(".feedback-dialog")).toBeTruthy();
    } finally {
      await h.cleanup();
    }
  });
});
