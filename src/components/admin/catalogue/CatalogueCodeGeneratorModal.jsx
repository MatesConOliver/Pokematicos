import React from "react";

export function CatalogueCodeGeneratorModal({
  activity,
  students,
  selectedStudentId,
  onSelectStudent,
  generatedCode,
  copied,
  onCopy,
  onClose,
}) {
  if (!activity) return null;

  return (
    <div
      style={{
        border: "2px solid #0d9488",
        borderRadius: 14,
        padding: 18,
        background: "#f0fdfa",
        boxShadow: "0 10px 25px -5px rgba(13, 148, 136, 0.16)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#134e4a" }}>
            🔑 Issue Student Activity Code
          </h4>
          <div style={{ fontSize: 12, color: "#0f766e", marginTop: 2 }}>
            <strong>{activity.name || `${activity.sourceId}/${activity.activityId}`}</strong>{" "}
            · <code>{activity.sourceId} → {activity.activityId}</code> (+{activity.pointsAwarded || 0} pts)
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: "transparent",
            border: "none",
            fontSize: 18,
            color: "#0f766e",
            cursor: "pointer",
            fontWeight: 700,
          }}
        >
          ✕
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#134e4a", marginBottom: 4 }}>
            Select Student from Current Class
          </label>
          <select
            value={selectedStudentId}
            onChange={(e) => onSelectStudent(e.target.value)}
            style={{
              width: "100%",
              padding: "8px 12px",
              border: "1px solid #99f6e4",
              borderRadius: 6,
              fontSize: 13,
              background: "#ffffff",
            }}
          >
            <option value="">-- Choose a student --</option>
            {students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.id})
              </option>
            ))}
          </select>
        </div>

        {generatedCode && (
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #5eead4",
              borderRadius: 10,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                fontFamily: "monospace",
                fontSize: 15,
                fontWeight: 800,
                color: "#0f172a",
                letterSpacing: "0.04em",
                wordBreak: "break-all",
                textAlign: "center",
                padding: "6px 4px",
              }}
            >
              {generatedCode}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, color: "#475569" }}>
                Student can redeem this code in Pokemáticos → Redeem Achievement Code.
              </span>
              <button
                type="button"
                onClick={onCopy}
                style={{
                  padding: "7px 14px",
                  background: "#0d9488",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {copied ? "✓ Copied!" : "Copy Code"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
