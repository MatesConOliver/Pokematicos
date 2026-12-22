import React, { useEffect, useState } from "react";

export default function ClassTextPromptModal({
  isOpen = true,
  titleId,
  title,
  description = null,
  initialValue = "",
  inputType,
  placeholder,
  confirmLabel = "Save",
  cancelLabel = "Cancel",
  onSubmit,
  onCancel,
}) {
  const [value, setValue] = useState(initialValue ?? "");

  useEffect(() => {
    if (isOpen) {
      setValue(initialValue ?? "");
    }
  }, [isOpen, titleId, initialValue]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="feedback-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h3 id={titleId} style={{ marginTop: 0 }}>
          {title}
        </h3>
        {description}
        <input
          className="input"
          type={inputType}
          placeholder={placeholder}
          value={value}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onSubmit?.(value);
            }
          }}
        />
        <div className="feedback-dialog-actions" style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => onCancel?.()}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => onSubmit?.(value)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
