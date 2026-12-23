import React from "react";
import { PublicStudentIdDisplay } from "../PublicStudentIdDisplay";

export default function ProfileSettingsTab({
  student,
  flagConfig,
  flagValue,
  setFlagValue,
  savingFlagValue,
  setSavingFlagValue,
  onChangeFlagValue,
  pastelColors = [],
  emojis,
  setEmojis,
  color,
  setColor,
  onSave,
  onChangePin,
  currentPin,
  setCurrentPin,
  newPin,
  setNewPin,
  newPinConfirm,
  setNewPinConfirm,
  onValidationError,
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <PublicStudentIdDisplay studentId={student.id} />
      {flagConfig && (
        <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14, background: "#ffffff" }}>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              color: "#6b7280",
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            {flagConfig.label} preference
          </div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
            Choose which card artwork and class background you see.
          </div>
          <div role="group" aria-label={`${flagConfig.label} preference`} style={{ display: "flex", gap: 8 }}>
            {[["A", flagConfig.optionA], ["B", flagConfig.optionB]].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="btn"
                aria-pressed={flagValue === value}
                disabled={savingFlagValue || !onChangeFlagValue}
                onClick={async () => {
                  if (value === flagValue) return;
                  setFlagValue(value);
                  setSavingFlagValue(true);
                  try {
                    const result = await onChangeFlagValue(value);
                    if (result === false) setFlagValue(student.flagValue === "B" ? "B" : "A");
                  } catch (error) {
                    setFlagValue(student.flagValue === "B" ? "B" : "A");
                    throw error;
                  } finally {
                    setSavingFlagValue(false);
                  }
                }}
                style={{
                  flex: 1,
                  background: flagValue === value ? "#def" : "white",
                  borderColor: flagValue === value ? "#93c5fd" : undefined,
                }}
              >
                {label}{value === "A" ? " (Default)" : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Profile Customization */}
      <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14, background: "#ffffff" }}>
        <div
          style={{
            fontSize: 12,
            textTransform: "uppercase",
            letterSpacing: "0.5px",
            color: "#6b7280",
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          Personalization
        </div>

        <div style={{ marginBottom: 12 }}>
          <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
            Emojis for your name (does not change your real name)
          </div>
          <input
            value={emojis}
            onChange={(e) => setEmojis(e.target.value)}
            placeholder="e.g. ✨😺🔥"
            style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
          />
        </div>

        <div style={{ marginBottom: 14 }}>
          <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
            Background pastel color
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {pastelColors.map((c) => (
              <button
                key={c.value}
                type="button"
                className="btn"
                onClick={() => setColor(c.value)}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: c.value,
                  border: color === c.value ? "2px solid #111" : "1px solid #ddd",
                }}
                title={c.name}
              />
            ))}
            <button type="button" className="btn" onClick={() => setColor("")}>
              Clear
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn primary"
          onClick={() => onSave({ nameEmojis: emojis, profileColor: color })}
        >
          Save Personalization
        </button>
      </div>

      {/* Change PIN */}
      {onChangePin && (
        <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14, background: "#ffffff" }}>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              color: "#6b7280",
              fontWeight: 700,
              marginBottom: 12,
            }}
          >
            Change 4-Digit PIN
          </div>

          <div style={{ display: "grid", gap: 10, maxWidth: 300 }}>
            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                Current PIN
              </div>
              <input
                type="text"
                name="studentPinCurrent"
                autoComplete="off"
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                style={{
                  width: "100%",
                  padding: 10,
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  WebkitTextSecurity: "disc",
                  letterSpacing: 4,
                }}
              />
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                New PIN (4 digits)
              </div>
              <input
                type="text"
                name="studentPinNew"
                autoComplete="off"
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                style={{
                  width: "100%",
                  padding: 10,
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  WebkitTextSecurity: "disc",
                  letterSpacing: 4,
                }}
              />
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                Confirm New PIN
              </div>
              <input
                type="text"
                name="studentPinNewConfirm"
                autoComplete="off"
                inputMode="numeric"
                maxLength={4}
                placeholder="••••"
                value={newPinConfirm}
                onChange={(e) => setNewPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 4))}
                style={{
                  width: "100%",
                  padding: 10,
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  WebkitTextSecurity: "disc",
                  letterSpacing: 4,
                }}
              />
            </div>

            <button
              type="button"
              className="btn"
              onClick={async () => {
                if (newPin.length !== 4 || newPin !== newPinConfirm) {
                  if (onValidationError) onValidationError("New PIN must have 4 digits and match.");
                  return;
                }
                const ok = await onChangePin(currentPin, newPin);
                if (ok) {
                  setCurrentPin("");
                  setNewPin("");
                  setNewPinConfirm("");
                }
              }}
            >
              Update PIN
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
